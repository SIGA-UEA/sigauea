"use client";

// Painel inicial: é para cá que o login leva. Mostra só o que o perfil pode usar.
// A pessoa externa (RBN01.12 e RBN01.13) vê um cartão por acesso: a banca de uma defesa ou a coorientação de um TCC.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icone, type NomeIcone } from "@/components/icone";
import { useSessao } from "@/lib/sessao";
import { api } from "@/lib/api";
import { NOME_PERFIL, type Apresentacao, type Perfil, type Tcc } from "@/lib/tipos";

type Cartao = {
  titulo: string;
  descricao: string;
  perfis: Perfil[];
  exceto?: Perfil[]; // esconde de quem já tem outro cartão para a mesma tela, como no menu lateral
  href: string;
};

const TODOS: Perfil[] = ["aluno", "orientador", "professor_disciplina", "coordenador", "membro_banca"];
const DOCENTES: Perfil[] = ["orientador", "professor_disciplina"];

// Um cartão por tela do menu lateral, com os mesmos perfis. Todos são de navegação, então todos usam a mesma cor do
// tema (azul-claro); outras cores ficam para outras funções, como o âmbar para pendência (IHC-14).
const CARTOES: Cartao[] = [
  {
    titulo: "TCCs",
    descricao: "Cadastro, acompanhamento, banca e defesa, avaliação, ata e correções dos trabalhos.",
    perfis: TODOS,
    href: "/tccs",
  },
  {
    titulo: "Orientações",
    descricao: "Aceitar ou recusar os pedidos de orientação e coorientação.",
    perfis: DOCENTES,
    href: "/orientacoes",
  },
  {
    titulo: "Agenda de apresentações",
    descricao: "Programação das defesas divulgadas.",
    perfis: TODOS,
    href: "/agenda",
  },
  {
    titulo: "Indicadores",
    descricao: "Situação dos TCCs, produção científica, desistências e participações em banca.",
    perfis: ["coordenador", ...DOCENTES],
    href: "/indicadores",
  },
  {
    titulo: "Ideias de TCC",
    descricao: "Propor ideias de trabalho e comentar as propostas.",
    perfis: ["aluno", ...DOCENTES],
    href: "/ideias",
  },
  {
    titulo: "Análise de cadastros",
    descricao: "Aprovar, devolver ou reprovar os cadastros de TCC enviados.",
    perfis: ["coordenador"],
    href: "/analise",
  },
  {
    titulo: "Instrumento de avaliação",
    descricao: "Critérios, pesos e faixas de nota usados pela banca.",
    perfis: ["coordenador"],
    href: "/instrumento-avaliacao",
  },
  {
    titulo: "Turmas",
    descricao: "Cadastrar turmas, incluir alunos e acompanhar as matrículas.",
    perfis: ["coordenador"],
    href: "/turmas",
  },
  {
    titulo: "Minhas turmas",
    descricao: "Alunos das suas turmas de TCC e encerramento da turma.",
    perfis: DOCENTES,
    exceto: ["coordenador"],
    href: "/turmas",
  },
  {
    titulo: "Minha turma",
    descricao: "A turma de TCC em que você está matriculado(a).",
    perfis: ["aluno"],
    href: "/turmas",
  },
  {
    titulo: "Usuários e perfis",
    descricao: "Cadastrar docentes e alunos, atribuir perfis, editar e inativar cadastros.",
    perfis: ["coordenador"],
    href: "/usuarios",
  },
];

type Pendencia = { chave: string; icone: NomeIcone; titulo: string; detalhe: string; acao: string; href: string };

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// IHC-13: o que precisa de ação agora, por perfil. Cada fonte que falha some em silêncio; se todas falharem, avisa.
function usePendencias(perfis: Perfil[]) {
  const [estado, setEstado] = useState<{ itens: Pendencia[]; falhou: boolean } | null>(null);
  const chave = perfis.join(",");

  useEffect(() => {
    const tem = (p: Perfil) => perfis.includes(p);
    const fontes: Promise<Pendencia[]>[] = [];

    if (tem("aluno")) {
      fontes.push(
        api<Tcc[]>("/tccs").then(([t]) => {
          if (!t) return [{ chave: "cadastrar", icone: "mais", titulo: "Cadastre o seu TCC", detalhe: "Três passos: dados, orientação e PDF.", acao: "Cadastrar", href: "/tccs/cadastro" }];
          if (t.situacao === "RASCUNHO")
            return [{ chave: "rascunho", icone: "lapis", titulo: "Termine o cadastro do seu TCC", detalhe: "O envio para a coordenação ainda não foi feito.", acao: "Continuar", href: "/tccs/cadastro" }];
          if (t.situacao === "DEVOLVIDO")
            return [{ chave: "devolvido", icone: "alerta", titulo: "A coordenação devolveu o seu cadastro", detalhe: "Leia o parecer, corrija e envie de novo.", acao: "Ver parecer", href: `/tccs/${t.id}` }];
          return [];
        }),
      );
    }
    if (tem("orientador") || tem("professor_disciplina")) {
      fontes.push(
        api<unknown[]>("/orientacoes?status=PENDENTE").then((l) =>
          l.length ? [{ chave: "orientacoes", icone: "certo", titulo: `${plural(l.length, "pedido de orientação aguarda", "pedidos de orientação aguardam")} a sua resposta`, detalhe: "O aluno só segue depois da sua decisão.", acao: "Responder", href: "/orientacoes" }] : [],
        ),
      );
    }
    if (tem("coordenador")) {
      fontes.push(
        api<unknown[]>("/cadastros?situacao=EM_ANALISE").then((l) =>
          l.length ? [{ chave: "analise", icone: "busca", titulo: `${plural(l.length, "cadastro aguarda", "cadastros aguardam")} análise`, detalhe: "Aprove, devolva com parecer ou reprove.", acao: "Analisar", href: "/analise" }] : [],
        ),
      );
    }
    fontes.push(
      api<Apresentacao[]>("/agenda?periodo=semana").then((l) =>
        l.length ? [{ chave: "defesas", icone: "relogio", titulo: `${plural(l.length, "defesa nos", "defesas nos")} próximos 7 dias`, detalhe: "Confira data, horário e local.", acao: "Ver agenda", href: "/agenda" }] : [],
      ),
    );

    let ativo = true;
    Promise.allSettled(fontes).then((r) => {
      if (!ativo) return;
      setEstado({
        itens: r.flatMap((x) => (x.status === "fulfilled" ? x.value : [])),
        falhou: r.every((x) => x.status === "rejected"),
      });
    });
    return () => {
      ativo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  return estado;
}

function Pendencias({ perfis }: { perfis: Perfil[] }) {
  const estado = usePendencias(perfis);
  return (
    <section aria-labelledby="titulo-pendencias" className="flex flex-col gap-3">
      <h2 id="titulo-pendencias" className="text-lg font-semibold">
        O que precisa da sua atenção
      </h2>
      {!estado ? (
        <p role="status" className="text-sm text-suave">
          Verificando pendências…
        </p>
      ) : estado.falhou ? (
        <p role="status" className="text-sm text-suave">
          Não foi possível verificar as pendências agora. Os atalhos abaixo continuam funcionando.
        </p>
      ) : estado.itens.length === 0 ? (
        <p role="status" className="flex items-center gap-2 text-sm text-verde">
          <Icone nome="certo" className="size-4" /> Você não tem pendências agora.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {estado.itens.map((i) => (
            <li
              key={i.chave}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-ambar/25 bg-ambar-claro px-4 py-3 text-ambar"
            >
              <Icone nome={i.icone} className="size-5 shrink-0" />
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-medium">{i.titulo}</p>
                <p className="text-sm">{i.detalhe}</p>
              </div>
              <Link
                href={i.href}
                className="inline-flex h-11 items-center gap-1 rounded-full bg-azul px-5 text-sm font-medium text-white hover:bg-azul-forte"
              >
                {i.acao} <Icone nome="seta" className="size-4" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function PaginaInicio() {
  const { usuario } = useSessao();
  if (usuario.tipo === "externo") return <InicioExterno />;
  return <InicioInterno />;
}

function InicioInterno() {
  const { usuario } = useSessao();
  const cartoes = CARTOES.filter(
    (c) =>
      c.perfis.some((p) => usuario.perfis.includes(p)) && !c.exceto?.some((p) => usuario.perfis.includes(p)),
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-2xl bg-azul-forte px-6 py-8 text-white sm:px-8 sm:py-10">
        <span aria-hidden="true" className="absolute -top-20 -right-10 size-64 rounded-full bg-white/10" />
        <span aria-hidden="true" className="absolute right-40 -bottom-16 size-40 rounded-full bg-white/10" />
        <div className="relative">
          <h1 className="text-2xl font-semibold sm:text-3xl">Olá, {usuario.nome.split(" ")[0]}</h1>
          <p className="mt-1.5 text-white">
            {usuario.perfis.map((p) => NOME_PERFIL[p]).join(" · ")}
            {usuario.curso && ` · ${usuario.curso.nome}`}
          </p>
        </div>
      </section>

      <Pendencias perfis={usuario.perfis} />

      <h2 className="-mb-2 text-lg font-semibold">Atalhos</h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cartoes.map((cartao) => (
          <li key={cartao.titulo}>
            <Link
              href={cartao.href}
              className="flex h-full flex-col overflow-hidden rounded-xl border border-borda bg-superficie transition-shadow hover:shadow-md"
            >
              <div className="border-b border-azul-borda bg-azul-claro px-5 py-4 text-azul-escuro">
                <h3 className="text-lg font-medium">{cartao.titulo}</h3>
              </div>
              <div className="flex flex-1 flex-col gap-4 px-5 py-4">
                <p className="text-sm text-suave">{cartao.descricao}</p>
                <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-azul-forte">
                  Abrir <Icone nome="seta" className="size-4" />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function InicioExterno() {
  const { usuario } = useSessao();
  const [titulos, setTitulos] = useState<Record<number, string>>({});

  useEffect(() => {
    api<Tcc[]>("/tccs")
      .then((lista) => setTitulos(Object.fromEntries(lista.map((t) => [t.id, t.titulo]))))
      .catch(() => setTitulos({}));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <section className="relative overflow-hidden rounded-2xl bg-azul-forte px-6 py-8 text-white sm:px-8 sm:py-10">
        <span aria-hidden="true" className="absolute -top-20 -right-10 size-64 rounded-full bg-white/10" />
        <span aria-hidden="true" className="absolute right-40 -bottom-16 size-40 rounded-full bg-white/10" />
        <div className="relative">
          <h1 className="text-2xl font-semibold sm:text-3xl">Olá, {usuario.nome.split(" ")[0]}</h1>
          <p className="mt-1.5 text-white">Acesso limitado aos trabalhos para os quais você foi convidado(a).</p>
        </div>
      </section>

      {usuario.acessos.length === 0 ? (
        <p className="text-sm text-suave">Esta conta não tem nenhum acesso válido no momento.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {usuario.acessos.map((a) => {
            const banca = a.escopo === "BANCA";
            return (
              <li key={`${a.escopo}-${a.defesa_id ?? a.tcc_id}`}>
                <Link
                  href={`/tccs/${a.tcc_id}`}
                  className="flex h-full flex-col overflow-hidden rounded-xl border border-borda bg-superficie transition-shadow hover:shadow-md"
                >
                  <div className="border-b border-azul-borda bg-azul-claro px-5 py-4 text-azul-escuro">
                    <h2 className="text-lg font-medium">{banca ? "Banca de defesa" : "Coorientação"}</h2>
                  </div>
                  <div className="flex flex-1 flex-col gap-4 px-5 py-4">
                    <p className="text-sm">{titulos[a.tcc_id] ?? "Trabalho de conclusão de curso"}</p>
                    <p className="text-sm text-suave">
                      {banca ? "Ler o trabalho e lançar a sua avaliação." : "Acompanhar o trabalho que você coorienta."}
                    </p>
                    <span className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-azul-forte">
                      Abrir <Icone nome="seta" className="size-4" />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
