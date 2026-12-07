"use client";

// Painel inicial: é para cá que o login leva. Mostra só o que o perfil pode usar.
// A pessoa externa (RBN01.12 e RBN01.13) vê um cartão por acesso: a banca de uma defesa ou a coorientação de um TCC.

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icone } from "@/components/icone";
import { useSessao } from "@/lib/sessao";
import { api } from "@/lib/api";
import { NOME_PERFIL, type Perfil, type Tcc } from "@/lib/tipos";

type Cartao = {
  titulo: string;
  descricao: string;
  cor: string;
  perfis: Perfil[];
  exceto?: Perfil[]; // esconde de quem já tem outro cartão para a mesma tela, como no menu lateral
  href: string;
};

const TODOS: Perfil[] = ["aluno", "orientador", "professor_disciplina", "coordenador", "membro_banca"];
const DOCENTES: Perfil[] = ["orientador", "professor_disciplina"];

// Um cartão por tela do menu lateral, com os mesmos perfis.
const CARTOES: Cartao[] = [
  {
    titulo: "TCCs",
    descricao: "Cadastro, acompanhamento, banca e defesa, avaliação, ata e correções dos trabalhos.",
    cor: "bg-[#0b8043]",
    perfis: TODOS,
    href: "/tccs",
  },
  {
    titulo: "Orientações",
    descricao: "Aceitar ou recusar os pedidos de orientação e coorientação.",
    cor: "bg-[#8430ce]",
    perfis: DOCENTES,
    href: "/orientacoes",
  },
  {
    titulo: "Agenda de apresentações",
    descricao: "Programação das defesas divulgadas.",
    cor: "bg-[#0e7490]",
    perfis: TODOS,
    href: "/agenda",
  },
  {
    titulo: "Indicadores",
    descricao: "Situação dos TCCs, produção científica, desistências e participações em banca.",
    cor: "bg-[#b45309]",
    perfis: ["coordenador", ...DOCENTES],
    href: "/indicadores",
  },
  {
    titulo: "Ideias de TCC",
    descricao: "Propor ideias de trabalho e comentar as propostas.",
    cor: "bg-[#be185d]",
    perfis: ["aluno", ...DOCENTES],
    href: "/ideias",
  },
  {
    titulo: "Análise de cadastros",
    descricao: "Aprovar, devolver ou reprovar os cadastros de TCC enviados.",
    cor: "bg-[#4338ca]",
    perfis: ["coordenador"],
    href: "/analise",
  },
  {
    titulo: "Instrumento de avaliação",
    descricao: "Critérios, pesos e faixas de nota usados pela banca.",
    cor: "bg-[#0f766e]",
    perfis: ["coordenador"],
    href: "/instrumento-avaliacao",
  },
  {
    titulo: "Turmas",
    descricao: "Cadastrar turmas, incluir alunos e acompanhar as matrículas.",
    cor: "bg-[#475569]",
    perfis: ["coordenador"],
    href: "/turmas",
  },
  {
    titulo: "Minhas turmas",
    descricao: "Alunos das suas turmas de TCC e encerramento da turma.",
    cor: "bg-[#475569]",
    perfis: DOCENTES,
    exceto: ["coordenador"],
    href: "/turmas",
  },
  {
    titulo: "Minha turma",
    descricao: "A turma de TCC em que você está matriculado(a).",
    cor: "bg-[#475569]",
    perfis: ["aluno"],
    href: "/turmas",
  },
  {
    titulo: "Usuários e perfis",
    descricao: "Cadastrar docentes e alunos, atribuir perfis, editar e inativar cadastros.",
    cor: "bg-azul",
    perfis: ["coordenador"],
    href: "/usuarios",
  },
];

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

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {cartoes.map((cartao) => (
          <li key={cartao.titulo}>
            <Link
              href={cartao.href}
              className="flex h-full flex-col overflow-hidden rounded-xl border border-borda bg-superficie transition-shadow hover:shadow-md"
            >
              <div className={`${cartao.cor} px-5 py-4 text-white`}>
                <h2 className="text-lg font-medium">{cartao.titulo}</h2>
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
                  <div className={`${banca ? "bg-[#8430ce]" : "bg-[#0b8043]"} px-5 py-4 text-white`}>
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
