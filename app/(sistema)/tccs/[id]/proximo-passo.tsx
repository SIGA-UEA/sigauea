"use client";

// IHC-22 (H6 Reconhecimento em vez de memorização): faixa no topo da página do TCC que responde "em que etapa o
// trabalho está, qual é o próximo passo e de quem", com um botão que leva à aba (ou à tela) onde o passo se faz.
// Quando o passo é de quem está olhando, a faixa diz "É com você".
//
// A faixa só junta o que a página e as seções já mostram (situação do TCC, orientação, banca e defesa, resultado e
// correções); não decide nada nem libera ações: cada aba continua conferindo quem pode fazer o quê (RN07, RN14,
// RN24). A pessoa externa não vê a faixa, porque o TCC dela se resume à própria avaliação.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icone } from "@/components/icone";
import { api } from "@/lib/api";
import { useSessao } from "@/lib/sessao";
import { dataCurta, dataHora, type Banca, type Correcoes, type Defesa, type Perfil, type Tcc } from "@/lib/tipos";

export type AbaTcc = "resumo" | "orientacao" | "banca" | "avaliacao" | "documentos" | "historico";

type Tom = "andamento" | "concluido" | "encerrado";

export type Passo = {
  etapa: string;
  // Texto do próximo passo; null quando o TCC terminou (concluído, reprovado ou desistência).
  proximo: string | null;
  responsavel: string | null;
  // Ids de quem faz o passo e perfis que o fazem, para o "É com você".
  ids: number[];
  perfis: Perfil[];
  detalhe?: string;
  tom: Tom;
  destino?: { rotulo: string; aba?: AbaTcc; href?: string };
};

// RN14: em Sistemas de Informação quem compõe a banca e agenda é o professor da disciplina; nos demais, o orientador.
const CURSO_PROFESSOR_AGENDA = "SI";

// "14:00:00" → "14h00", o formato das datas por extenso do IHC-21.
const hora = (h: string) => h.slice(0, 5).replace(":", "h");

// A mesma regra do backend (SCRUM-77, D6/D21): defesa realizada pela situação ou com o término já passado em Manaus.
function defesaRealizada(d: Defesa) {
  if (d.situacao === "REALIZADA") return true;
  if (d.situacao === "CANCELADA") return false;
  return new Date(`${d.data}T${d.fim.slice(0, 5)}:00-04:00`).getTime() <= Date.now();
}

// Quem avalia e registra correções, como em services/avaliacao.py::membros_que_avaliam (RN13, RN20, RBN10.05): o
// orientador e os avaliadores titulares, com o suplente convocado no lugar de quem ele substitui. Coorientador e
// suplente não convocado ficam de fora.
function membrosQueAvaliam(d: Defesa) {
  const substituidos = new Set(
    d.membros.filter((m) => m.papel === "SUPLENTE" && m.convocado_em).map((m) => m.substitui_membro_id),
  );
  return d.membros.filter(
    (m) =>
      (m.papel === "SUPLENTE" && m.convocado_em) ||
      ((m.papel === "AVALIADOR" || m.papel === "ORIENTADOR") && !substituidos.has(m.id)),
  );
}

/** Etapa, próximo passo e responsável a partir do que a página já carregou. Função pura, para ficar fácil de ler.
 *  A ordem das etapas de correções e versão final repete a de services/correcoes.py::pendencias (DS-FL07-C): se uma
 *  regra mudar lá, esta função precisa acompanhar. */
export function calcularPasso(tcc: Tcc, banca: Banca | null, correcoes: Correcoes | null): Passo {
  const aluno = { nome: `${tcc.aluno.nome} (aluno)`, ids: [tcc.aluno.id] };
  const orientador = tcc.orientador;
  const professor = tcc.turma.professor;
  const base = { ids: [] as number[], perfis: [] as Perfil[], tom: "andamento" as Tom };

  switch (tcc.situacao) {
    case "RASCUNHO":
      return { ...base, etapa: "Cadastro", proximo: "Concluir o cadastro e enviar para análise", responsavel: aluno.nome,
        ids: aluno.ids, destino: { rotulo: "Continuar cadastro", href: "/tccs/cadastro" } };
    case "EM_ANALISE":
      return { ...base, etapa: "Análise do cadastro", proximo: "Analisar o cadastro e registrar o parecer",
        responsavel: "Coordenação", perfis: ["coordenador"], destino: { rotulo: "Abrir a análise", href: "/analise" } };
    case "DEVOLVIDO":
      return { ...base, etapa: "Cadastro devolvido", proximo: "Corrigir o cadastro conforme o parecer e reenviar",
        responsavel: aluno.nome, ids: aluno.ids, destino: { rotulo: "Corrigir cadastro", href: "/tccs/cadastro" } };
    case "REPROVADO":
      return { ...base, tom: "encerrado", etapa: "Cadastro reprovado", proximo: null, responsavel: null,
        detalhe: "Procure a coordenação para saber como proceder.", destino: { rotulo: "Ver o parecer", aba: "resumo" } };
    case "DESISTENCIA":
      return { ...base, tom: "encerrado", etapa: "Desistência registrada", proximo: null, responsavel: null,
        detalhe: tcc.desistencia_motivo ?? undefined, destino: { rotulo: "Ver o histórico", aba: "historico" } };
    case "CONCLUIDO":
      return { ...base, tom: "concluido", etapa: "TCC concluído", proximo: null, responsavel: null,
        detalhe: correcoes?.concluido_em ? `Concluído em ${dataHora(correcoes.concluido_em)}.` : undefined,
        destino: { rotulo: "Ver documentos", aba: "documentos" } };
  }

  // APROVADO: orientação, banca, defesa, avaliação, correções e versão final.
  if (!orientador || orientador.status !== "ACEITA") {
    return orientador?.status === "PENDENTE"
      ? { ...base, etapa: "Orientação", proximo: "Responder ao pedido de orientação",
          responsavel: `${orientador.professor.nome} (orientador)`, ids: [orientador.professor.id],
          destino: { rotulo: "Ver orientação", aba: "orientacao" } }
      : { ...base, etapa: "Orientação", proximo: "Indicar um orientador para o TCC", responsavel: "Coordenação",
          perfis: ["coordenador"], destino: { rotulo: "Ver orientação", aba: "orientacao" } };
  }

  const defesa = banca?.defesa ?? null;
  if (!defesa) {
    const si = tcc.curso.sigla === CURSO_PROFESSOR_AGENDA;
    const quem = si ? professor : orientador.professor;
    return { ...base, etapa: "Banca e defesa", proximo: "Compor a banca e agendar a defesa",
      responsavel: `${quem.nome} (${si ? "professor da disciplina" : "orientador"})`, ids: [quem.id],
      detalhe: banca?.cancelada ? "A defesa anterior foi cancelada." : undefined,
      destino: { rotulo: "Ir para Banca e defesa", aba: "banca" } };
  }

  if (!defesaRealizada(defesa)) {
    return { ...base, etapa: "Defesa agendada",
      proximo: `Apresentar a defesa em ${dataCurta(defesa.data)}, das ${hora(defesa.inicio)} às ${hora(defesa.fim)}`,
      responsavel: `${tcc.aluno.nome} (aluno) e a banca`, ids: [tcc.aluno.id, ...membrosQueAvaliam(defesa).map((m) => m.pessoa.id)],
      destino: { rotulo: "Ver data e local", aba: "banca" } };
  }

  const resultado = correcoes?.resultado ?? null;
  if (!resultado) {
    const avaliadores = membrosQueAvaliam(defesa);
    return { ...base, etapa: "Avaliação da defesa", proximo: "Enviar as avaliações e confirmar o resultado",
      responsavel: `Banca e ${orientador.professor.nome} (orientador)`,
      ids: [orientador.professor.id, ...avaliadores.map((m) => m.pessoa.id)],
      destino: { rotulo: "Ir para Avaliação", aba: "avaliacao" } };
  }
  if (resultado === "REPROVADO") {
    return { ...base, tom: "encerrado", etapa: "Defesa reprovada", proximo: null, responsavel: null,
      detalhe: "O resultado da defesa é reprovado: o TCC não é concluído como aprovado.",
      destino: { rotulo: "Ver o resultado", aba: "avaliacao" } };
  }

  // Resultado confirmado: correções e versão final (RN17). Segue a ordem do DS-FL07-C.
  const c = correcoes!;
  const prazo = c.prazo ? `Prazo da versão final: ${dataCurta(c.prazo)}.` : undefined;
  const responsavelTurma = { nome: `${c.professor_responsavel.nome} (professor responsável)`, ids: [c.professor_responsavel.id] };
  const irCorrecoes = { rotulo: "Ir para Correções", aba: "documentos" as AbaTcc };
  if (resultado === "APROVADO_COM_CORRECOES") {
    if (c.correcoes.length === 0)
      return { ...base, etapa: "Correções", proximo: "Registrar as correções exigidas pela banca", responsavel: "Banca",
        ids: membrosQueAvaliam(defesa).map((m) => m.pessoa.id), detalhe: prazo, destino: irCorrecoes };
    const aCorrigir = c.correcoes.filter((x) => x.situacao === "PENDENTE" || x.situacao === "DEVOLVIDA").length;
    const aDecidir = c.correcoes.filter((x) => x.situacao === "ATENDIDA").length;
    if (aCorrigir > 0)
      return { ...base, etapa: "Correções",
        proximo: `Atender ${aCorrigir === 1 ? "1 correção" : `${aCorrigir} correções`} e marcar como atendida${aCorrigir === 1 ? "" : "s"}`,
        responsavel: aluno.nome, ids: aluno.ids, detalhe: prazo, destino: irCorrecoes };
    if (aDecidir > 0)
      return { ...base, etapa: "Correções",
        proximo: `Aprovar ou devolver ${aDecidir === 1 ? "1 correção atendida" : `${aDecidir} correções atendidas`}`,
        responsavel: responsavelTurma.nome, ids: responsavelTurma.ids, detalhe: prazo, destino: irCorrecoes };
  }
  const v = c.versao_final;
  if (!v)
    return { ...base, etapa: "Versão final", proximo: "Enviar a versão final do TCC", responsavel: aluno.nome,
      ids: aluno.ids, detalhe: prazo, destino: irCorrecoes };
  if (v.entregue_com_atraso && v.atraso_aceito === null)
    return { ...base, etapa: "Versão final", proximo: "Aceitar ou recusar a entrega com atraso",
      responsavel: responsavelTurma.nome, ids: responsavelTurma.ids, destino: irCorrecoes };
  if (v.entregue_com_atraso && v.atraso_aceito === false)
    return { ...base, etapa: "Versão final", proximo: "Enviar nova versão final (a entrega com atraso foi recusada)",
      responsavel: aluno.nome, ids: aluno.ids, destino: irCorrecoes };
  // Todas as condições satisfeitas: a conclusão é automática (RBN11.04) e a página recarrega como CONCLUIDO.
  return { ...base, etapa: "Conclusão", proximo: "Concluir o TCC (automático)", responsavel: "Sistema",
    destino: irCorrecoes };
}

const ESTILO: Record<Tom, string> = {
  andamento: "border-azul/30 bg-azul-claro",
  concluido: "border-verde/30 bg-verde-claro",
  encerrado: "border-borda bg-fundo",
};

/** Faixa do próximo passo. `banca` vem da página (já buscada); as correções são buscadas aqui depois da defesa. */
export function FaixaProximoPasso({
  tcc,
  banca,
  recarga = 0,
  irPara,
}: {
  tcc: Tcc;
  banca: Banca | null;
  recarga?: number;
  irPara: (aba: AbaTcc) => void;
}) {
  const { usuario, tem } = useSessao();
  const [correcoes, setCorrecoes] = useState<Correcoes | null>(null);
  const defesaId = banca?.defesa?.id ?? null;

  useEffect(() => {
    if (defesaId === null) return;
    api<Correcoes>(`/tccs/${tcc.id}/correcoes`)
      .then(setCorrecoes)
      .catch(() => setCorrecoes(null)); // sem as correções, a faixa fica no passo da avaliação
  }, [tcc.id, defesaId, recarga, tcc.atualizado_em]);

  const passo = calcularPasso(tcc, banca, defesaId === null ? null : correcoes);
  const comVoce = passo.ids.includes(usuario.id) || passo.perfis.some((p) => tem(p));

  return (
    <section
      aria-labelledby="titulo-passo"
      className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:gap-5 ${ESTILO[passo.tom]}`}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-suave">Etapa:</span>
          <b id="titulo-passo" className="font-semibold">
            {passo.etapa}
          </b>
          {comVoce && passo.proximo && (
            <span className="rounded-full bg-ambar-claro px-2.5 py-0.5 text-sm font-semibold text-ambar ring-1 ring-ambar/30">
              É com você
            </span>
          )}
        </p>
        {passo.proximo && (
          <p className="text-[15px]">
            <span className="text-suave">Próximo passo: </span>
            <span className="font-medium">{passo.proximo}</span>
          </p>
        )}
        {passo.responsavel && (
          <p className="text-sm">
            <span className="text-suave">Responsável: </span>
            {passo.responsavel}
          </p>
        )}
        {passo.detalhe && <p className="text-sm text-suave">{passo.detalhe}</p>}
      </div>
      {passo.destino &&
        (passo.destino.href ? (
          (passo.destino.href !== "/analise" || tem("coordenador")) &&
          (passo.destino.href !== "/tccs/cadastro" || tem("aluno")) && (
            <Link
              href={passo.destino.href}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-azul px-5 text-sm font-medium text-white shadow-sm hover:bg-azul-forte sm:h-10 sm:self-center"
            >
              {passo.destino.rotulo}
              <Icone nome="seta" className="size-4" />
            </Link>
          )
        ) : (
          <button
            type="button"
            onClick={() => irPara(passo.destino!.aba!)}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full border border-borda bg-superficie px-5 text-sm font-medium text-azul-forte hover:bg-azul-claro sm:h-10 sm:self-center"
          >
            {passo.destino.rotulo}
            <Icone nome="seta" className="size-4" />
          </button>
        ))}
    </section>
  );
}
