"use client";

// Turma aberta: faixa com o curso e o professor responsável e a lista de alunos com o
// TCC de cada um. Só a coordenação e o professor que conduz a turma abrem (RN07, RN24);
// para os demais a API responde 404. O professor responsável encerra a turma quando nenhum
// aluno estiver Matriculado (RBN08.05, DS-FL11-D). A coordenação, aqui mesmo, inclui alunos
// (RBN08.02, DS-FL11-B: busca e marca vários de uma vez) e muda a situação da matrícula (RBN08.03, DS-FL11-C); Reprovado e
// Desistente pedem confirmação antes de gravar.

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { Aviso, Selo, type TipoAviso } from "@/components/aviso";
import { Botao } from "@/components/botao";
import { Entrada, Selecao } from "@/components/campo";
import { Icone } from "@/components/icone";
import { Modal } from "@/components/modal";
import { SeloOrientacao, SeloSituacao } from "@/components/situacao-tcc";
import { corDoCurso, Etiqueta, tipoDaTurma } from "@/components/turma";
import { api, ErroApi } from "@/lib/api";
import { useSessao } from "@/lib/sessao";
import {
  NOME_SITUACAO_MATRICULA,
  type PendenteEncerramento,
  type SituacaoMatricula,
  type Turma,
  type Usuario,
} from "@/lib/tipos";
import { EsqueletoPagina } from "@/components/esqueleto";

const COR_MATRICULA: Record<SituacaoMatricula, "verde" | "cinza" | "vermelho"> = {
  MATRICULADO: "verde",
  DESISTENTE: "cinza",
  APROVADO: "verde",
  REPROVADO: "vermelho",
};

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Manaus" });

/** DS-FL11-D: pede confirmação (mensagens 1 e 2) e mostra quem ainda está Matriculado (E3). */
function EncerrarTurma({ turma, aoEncerrar }: { turma: Turma; aoEncerrar: (t: Turma) => void }) {
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [pendentes, setPendentes] = useState<PendenteEncerramento[]>([]);
  const matriculados = turma.alunos.filter((m) => m.situacao === "MATRICULADO").length;

  function fechar() {
    setAberto(false);
    setErro("");
    setPendentes([]);
  }

  async function confirmar() {
    setEnviando(true);
    setErro("");
    try {
      const encerrada = await api<Turma>(`/turmas/${turma.id}/encerramento`, { metodo: "POST" });
      setAberto(false);
      aoEncerrar(encerrada);
    } catch (e) {
      const falha = e as ErroApi;
      setErro(falha.message);
      setPendentes(falha.pendentes ?? []);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <Botao variante="contorno" pequeno onClick={() => setAberto(true)} className="bg-superficie/90">
        <Icone nome="cadeado" className="size-4" />
        Encerrar turma
      </Botao>
      {aberto && (
        <Modal titulo="Encerrar turma" aoFechar={fechar}>
          <div className="flex flex-col gap-4 text-sm">
            <p>
              Encerrar a turma <span className="font-mono">{turma.codigo}</span> consolida os resultados: depois disso
              ela não aceita novos alunos nem mudança de situação. Os TCCs não são concluídos por aqui.
            </p>
            {matriculados > 0 && !erro && (
              <Aviso tipo="alerta">
                {matriculados === 1 ? "1 aluno ainda está" : `${matriculados} alunos ainda estão`} como Matriculado. A
                turma só pode ser encerrada quando todos estiverem Aprovado, Reprovado ou Desistente.
              </Aviso>
            )}
            {erro && (
              <Aviso tipo="erro">
                <p>{erro}</p>
                {pendentes.length > 0 && (
                  <ul className="mt-2 list-disc pl-5">
                    {pendentes.map((p) => (
                      <li key={p.matricula_id}>
                        {p.aluno} <span className="font-mono text-[13px]">({p.matricula})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Aviso>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Botao variante="texto" onClick={fechar}>
                Voltar
              </Botao>
              <Botao variante="destrutivo" onClick={confirmar} carregando={enviando} disabled={pendentes.length > 0}>
                Confirmar encerramento
              </Botao>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Sem acento e em minúsculas, para a busca achar "joao" em "João". */
const semAcento = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

type Resultado = { turma: Turma | null; incluidos: number; falhas: { id: number; nome: string; motivo: string }[] };

/**
 * RBN08.02 / DS-FL11-B: a coordenação busca os alunos por nome ou matrícula, marca quantos quiser e inclui de
 * uma vez. A lista não repete quem já está na turma. A API recebe um aluno por chamada; as chamadas vão em
 * sequência e, se alguma falhar, as outras seguem e a janela mostra quem não entrou e por quê.
 */
function IncluirAlunos({
  turma,
  alunos,
  aoIncluir,
}: {
  turma: Turma;
  alunos: Usuario[];
  aoIncluir: (r: Resultado) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [falhas, setFalhas] = useState<Resultado["falhas"]>([]);
  const naTurma = new Set(turma.alunos.map((m) => m.aluno.id));
  const disponiveis = alunos
    .filter((a) => a.situacao !== "inativo" && !naTurma.has(a.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const termo = semAcento(busca.trim());
  const listados = termo
    ? disponiveis.filter((a) => semAcento(`${a.nome} ${a.matricula ?? ""} ${a.email}`).includes(termo))
    : disponiveis;
  const todosListadosMarcados = listados.length > 0 && listados.every((a) => marcados.has(a.id));

  function fechar() {
    setAberto(false);
    setBusca("");
    setMarcados(new Set());
    setFalhas([]);
  }

  function alternar(id: number) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  function alternarListados() {
    setMarcados((atual) => {
      const novo = new Set(atual);
      for (const a of listados) {
        if (todosListadosMarcados) novo.delete(a.id);
        else novo.add(a.id);
      }
      return novo;
    });
  }

  async function incluir() {
    setOcupado(true);
    setFalhas([]);
    let ultima: Turma | null = null;
    let incluidos = 0;
    const erros: Resultado["falhas"] = [];
    for (const a of disponiveis.filter((x) => marcados.has(x.id))) {
      try {
        ultima = await api<Turma>(`/turmas/${turma.id}/alunos`, { metodo: "POST", corpo: { aluno_id: a.id } });
        incluidos++;
      } catch (e) {
        const x = e as ErroApi;
        erros.push({ id: a.id, nome: a.nome, motivo: x.campos?.aluno_id ?? x.message });
      }
    }
    setOcupado(false);
    aoIncluir({ turma: ultima, incluidos, falhas: erros });
    if (erros.length) {
      // fica aberta só com quem não entrou marcado, para tentar de novo ou desmarcar
      setFalhas(erros);
      setMarcados(new Set(erros.map((f) => f.id)));
    } else fechar();
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-borda px-4 py-4">
      <Botao variante="contorno" onClick={() => setAberto(true)} disabled={!disponiveis.length}>
        <Icone nome="mais" className="size-4" />
        Incluir alunos
      </Botao>
      {!disponiveis.length && <span className="text-sm text-suave">Todos os alunos ativos já estão nesta turma.</span>}
      {aberto && (
        <Modal titulo="Incluir alunos na turma" aoFechar={fechar} largo>
          <div className="flex flex-col gap-3 text-sm">
            <label className="relative">
              <span className="sr-only">Buscar aluno</span>
              <Icone nome="busca" className="pointer-events-none absolute top-3 left-3 size-5 text-suave" />
              <Entrada
                type="search"
                autoFocus
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar por nome, matrícula ou e-mail"
                className="pl-10"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={todosListadosMarcados}
                  disabled={!listados.length}
                  onChange={alternarListados}
                  className="size-4 accent-azul"
                />
                {termo ? `Marcar os ${listados.length} encontrados` : `Marcar todos (${listados.length})`}
              </label>
              <span className="text-suave" aria-live="polite">
                {marcados.size === 1 ? "1 selecionado" : `${marcados.size} selecionados`}
              </span>
            </div>
            {listados.length === 0 ? (
              <p className="rounded-lg border border-borda p-4 text-suave">Nenhum aluno encontrado para “{busca}”.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-borda overflow-y-auto rounded-lg border border-borda">
                {listados.map((a) => (
                  <li key={a.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-fundo has-checked:bg-azul-claro">
                      <input
                        type="checkbox"
                        checked={marcados.has(a.id)}
                        onChange={() => alternar(a.id)}
                        className="size-4 shrink-0 accent-azul"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{a.nome}</span>
                        <span className="block text-[13px] text-suave">
                          <span className="font-mono">{a.matricula ?? "sem matrícula"}</span>
                          {a.curso && ` · ${a.curso.sigla}`}
                          {a.situacao === "aguardando_ativacao" && " · aguardando ativação"}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {falhas.length > 0 && (
              <Aviso tipo="erro">
                <p>{falhas.length === 1 ? "1 aluno não foi incluído:" : `${falhas.length} alunos não foram incluídos:`}</p>
                <ul className="mt-1 list-disc pl-5">
                  {falhas.map((f) => (
                    <li key={f.id}>
                      {f.nome}: {f.motivo}
                    </li>
                  ))}
                </ul>
              </Aviso>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Botao variante="texto" onClick={fechar}>
                Cancelar
              </Botao>
              <Botao carregando={ocupado} disabled={!marcados.size} onClick={incluir}>
                {marcados.size > 1 ? `Incluir ${marcados.size} alunos` : "Incluir aluno"}
              </Botao>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Situações que tiram o aluno do curso normal da disciplina: pedem confirmação antes de gravar. */
const PEDE_CONFIRMACAO: SituacaoMatricula[] = ["REPROVADO", "DESISTENTE"];

export default function PaginaTurma() {
  const { id } = useParams<{ id: string }>();
  const { tem } = useSessao();
  const [turma, setTurma] = useState<Turma | null>(null);
  const [erro, setErro] = useState("");
  const [alunos, setAlunos] = useState<Usuario[]>([]);
  const [aviso, setAviso] = useState<{ tipo: TipoAviso; texto: string } | null>(null);
  const [confirmar, setConfirmar] = useState<{ matriculaId: number; aluno: string; situacao: SituacaoMatricula } | null>(
    null,
  );
  const [gravando, setGravando] = useState(false);
  const coordena = tem("coordenador");

  useEffect(() => {
    api<Turma>(`/turmas/${id}`).then(setTurma).catch((e: ErroApi) => setErro(e.message));
  }, [id]);

  useEffect(() => {
    if (coordena) api<Usuario[]>("/alunos").then(setAlunos).catch(() => setAlunos([]));
  }, [coordena]);

  async function gravarSituacao(matriculaId: number, situacao: SituacaoMatricula) {
    if (!turma) return;
    setGravando(true);
    try {
      const t = await api<Turma>(`/turmas/${turma.id}/alunos/${matriculaId}`, { metodo: "PATCH", corpo: { situacao } });
      setTurma(t);
      setAviso({ tipo: "sucesso", texto: "Situação do aluno atualizada." });
    } catch (e) {
      setAviso({ tipo: "erro", texto: (e as ErroApi).message });
    }
    setGravando(false);
    setConfirmar(null);
  }

  function escolherSituacao(matriculaId: number, aluno: string, situacao: SituacaoMatricula) {
    if (PEDE_CONFIRMACAO.includes(situacao)) setConfirmar({ matriculaId, aluno, situacao });
    else gravarSituacao(matriculaId, situacao);
  }

  const voltar = (
    <Link href="/turmas" className="inline-flex items-center gap-1 text-sm font-medium text-azul-forte hover:underline">
      <Icone nome="voltar" className="size-4" />
      {tem("coordenador") ? "Turmas" : "Minhas turmas"}
    </Link>
  );

  if (erro)
    return (
      <div className="flex flex-col gap-4">
        {voltar}
        <Aviso tipo="erro">{erro}</Aviso>
      </div>
    );
  if (!turma)
    return (
      <EsqueletoPagina abas={false} />
    );

  const comTcc = turma.alunos.filter((m) => m.tcc).length;
  const editavel = coordena && !turma.encerrada;

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      {voltar}
      <section
        className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl px-6 py-5 ${corDoCurso(turma.curso.sigla)}`}
      >
        <div>
          <Etiqueta>{turma.disciplina}</Etiqueta>
          <h1 className="mt-2 text-2xl font-semibold">{turma.curso.nome}</h1>
          <p className="text-[13px] opacity-85">
            {turma.periodo.codigo} · {tipoDaTurma(turma.disciplina)} · <span className="font-mono">{turma.codigo}</span>
            {turma.encerrada && " · encerrada"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2.5">
            <Avatar nome={turma.professor.nome} />
            <span>
              <span className="block text-xs opacity-80">Professor responsável</span>
              <b className="font-semibold">{turma.professor.nome}</b>
            </span>
          </div>
          {turma.pode_encerrar && <EncerrarTurma turma={turma} aoEncerrar={setTurma} />}
        </div>
      </section>

      {turma.encerrada && (
        <Aviso tipo="info">
          Turma encerrada{turma.encerrada_em && ` em ${dataHora(turma.encerrada_em)}`}. Não aceita novos alunos nem
          mudança de situação.
        </Aviso>
      )}

      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}

      <section className="overflow-hidden rounded-xl border border-borda bg-superficie">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-borda px-4 py-3">
          <h2 className="font-semibold">Alunos ({turma.alunos.length})</h2>
          <span className="text-sm text-suave">{comTcc} com TCC cadastrado</span>
        </header>
        {turma.alunos.length === 0 ? (
          <p className="p-6 text-sm text-suave">
            Nenhum aluno nesta turma ainda.{editavel && " Escolha os alunos em \u201cIncluir alunos\u201d, logo abaixo."}
          </p>
        ) : (
          <ul className="divide-y divide-borda">
            {turma.alunos.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5">
                <div className="flex min-w-0 basis-60 items-center gap-3">
                  <Avatar nome={m.aluno.nome} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.aluno.nome}</p>
                    <p className="text-[13px] text-suave">
                      <span className="font-mono">{m.matricula}</span>
                      {m.curso.sigla !== turma.curso.sigla && ` · aluno de ${m.curso.sigla}`}
                    </p>
                  </div>
                </div>

                <div className="min-w-0 flex-1 basis-72 text-sm">
                  {m.tcc ? (
                    <>
                      <Link href={`/tccs/${m.tcc.id}`} className="line-clamp-2 font-medium hover:underline">
                        {m.tcc.titulo}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <SeloSituacao situacao={m.tcc.situacao} />
                        {m.tcc.orientador && m.tcc.orientacao && (
                          <span className="inline-flex items-center gap-1.5 text-[13px] text-suave">
                            Orientação: {m.tcc.orientador.nome} <SeloOrientacao status={m.tcc.orientacao} />
                          </span>
                        )}
                      </div>
                    </>
                  ) : (
                    <span className="text-suave">Ainda sem cadastro de TCC</span>
                  )}
                </div>

                {editavel ? (
                  <div className="w-full shrink-0 sm:w-44">
                    <Selecao
                      value={m.situacao}
                      disabled={gravando}
                      onChange={(e) => escolherSituacao(m.id, m.aluno.nome, e.target.value as SituacaoMatricula)}
                      aria-label={`Situação de ${m.aluno.nome}`}
                    >
                      {Object.entries(NOME_SITUACAO_MATRICULA).map(([v, r]) => (
                        <option key={v} value={v}>
                          {r}
                        </option>
                      ))}
                    </Selecao>
                  </div>
                ) : (
                  <Selo cor={COR_MATRICULA[m.situacao]}>{NOME_SITUACAO_MATRICULA[m.situacao]}</Selo>
                )}
              </li>
            ))}
          </ul>
        )}
        {editavel && (
          <IncluirAlunos
            turma={turma}
            alunos={alunos}
            aoIncluir={({ turma: t, incluidos, falhas }) => {
              if (t) setTurma(t);
              if (incluidos)
                setAviso({
                  tipo: falhas.length ? "alerta" : "sucesso",
                  texto:
                    (incluidos === 1 ? "1 aluno incluído na turma." : `${incluidos} alunos incluídos na turma.`) +
                    (falhas.length ? ` ${falhas.length} não ${falhas.length === 1 ? "entrou" : "entraram"}.` : ""),
                });
            }}
          />
        )}
      </section>

      {confirmar && (
        <Modal titulo={`Marcar como ${NOME_SITUACAO_MATRICULA[confirmar.situacao]}`} aoFechar={() => setConfirmar(null)}>
          <div className="flex flex-col gap-4 text-sm">
            <p>
              <b className="font-semibold">{confirmar.aluno}</b> passa a constar como{" "}
              <b className="font-semibold">{NOME_SITUACAO_MATRICULA[confirmar.situacao]}</b> nesta turma, com data e
              hora registradas. Enquanto a turma não for encerrada, dá para voltar a situação.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Botao variante="texto" onClick={() => setConfirmar(null)}>
                Voltar
              </Botao>
              <Botao
                variante="destrutivo"
                carregando={gravando}
                onClick={() => gravarSituacao(confirmar.matriculaId, confirmar.situacao)}
              >
                Confirmar
              </Botao>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
