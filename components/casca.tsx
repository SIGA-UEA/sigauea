"use client";

// Moldura das telas internas: barra superior fixa + menu lateral.
// No celular o menu vira uma gaveta aberta pelo botão ☰.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useSessao } from "@/lib/sessao";
import { NOME_PERFIL, urlFoto, type Perfil } from "@/lib/tipos";
import { Avatar } from "./avatar";
import { Icone, type NomeIcone } from "./icone";
import { FocoNoPrimeiroErro } from "./foco-no-erro";
import { Marca } from "./marca";

type Grupo = "acompanhamento" | "gestao" | "conta";
type Item = {
  href: string;
  rotulo: string;
  icone: NomeIcone;
  grupo?: Grupo; // sem grupo: fica no topo, sem rótulo (só o Início)
  perfis?: Perfil[];
  exceto?: Perfil[];
  externo?: boolean;
};

// IHC-20: o menu é separado em grupos com rótulo, na ordem abaixo. Grupo sem nenhum item para o perfil não aparece.
const GRUPOS: { id: Grupo; rotulo: string }[] = [
  { id: "acompanhamento", rotulo: "Acompanhamento" },
  { id: "gestao", rotulo: "Gestão" },
  { id: "conta", rotulo: "Conta" },
];

// Cada tela nova entra aqui. "perfis" limita quem vê o item no menu e "exceto"
// esconde de quem já tem outro item para a mesma tela. A API confere a permissão
// de novo em cada rota. A pessoa externa (RBN01.12 e RBN01.13) vê só os itens com "externo".
const MENU: Item[] = [
  { href: "/inicio", rotulo: "Início", icone: "inicio", externo: true },
  // IHC-05: para o aluno, o item tem o mesmo nome da página ("Meu TCC"), como já acontece em Turmas
  { href: "/tccs", rotulo: "TCCs", icone: "documento", grupo: "acompanhamento", externo: true, exceto: ["aluno"] },
  { href: "/tccs", rotulo: "Meu TCC", icone: "documento", grupo: "acompanhamento", perfis: ["aluno"] },
  {
    href: "/orientacoes",
    rotulo: "Orientações",
    icone: "certo",
    grupo: "acompanhamento",
    perfis: ["orientador", "professor_disciplina"] },
  { href: "/agenda", rotulo: "Agenda", icone: "relogio", grupo: "acompanhamento" },
  {
    href: "/indicadores",
    rotulo: "Indicadores",
    icone: "grafico",
    grupo: "acompanhamento",
    perfis: ["coordenador", "professor_disciplina", "orientador"],
  },
  {
    href: "/ideias",
    rotulo: "Ideias de TCC",
    icone: "enviar",
    grupo: "acompanhamento",
    perfis: ["aluno", "orientador", "professor_disciplina"],
  },
  { href: "/analise", rotulo: "Análise de cadastros", icone: "busca", grupo: "gestao", perfis: ["coordenador"] },
  {
    href: "/instrumento-avaliacao",
    rotulo: "Instrumento de avaliação",
    icone: "lapis",
    grupo: "gestao",
    perfis: ["coordenador"],
  },
  { href: "/turmas", rotulo: "Turmas", icone: "turma", grupo: "gestao", perfis: ["coordenador"] },
  {
    href: "/turmas",
    rotulo: "Minhas turmas",
    icone: "turma",
    grupo: "gestao",
    perfis: ["professor_disciplina", "orientador"],
    exceto: ["coordenador"],
  },
  { href: "/turmas", rotulo: "Minha turma", icone: "turma", grupo: "acompanhamento", perfis: ["aluno"] },
  { href: "/usuarios", rotulo: "Usuários e perfis", icone: "pessoas", grupo: "gestao", perfis: ["coordenador"] },
  { href: "/perfil", rotulo: "Meu perfil", icone: "perfil", grupo: "conta", externo: true },
  // IHC-12: a página de ajuda fica fora da moldura do sistema, porque também abre sem login (link na tela de entrada)
  { href: "/ajuda", rotulo: "Ajuda", icone: "info", grupo: "conta", externo: true },
];

export function Casca({ children }: { children: React.ReactNode }) {
  const { usuario, sair } = useSessao();
  const caminho = usePathname();
  const [menuAberto, setMenuAberto] = useState(false);
  const externo = usuario.tipo === "externo";
  const itens = MENU.filter((i) =>
    externo
      ? i.externo
      : (!i.perfis || i.perfis.some((p) => usuario.perfis.includes(p))) &&
        !i.exceto?.some((p) => usuario.perfis.includes(p)),
  );

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-borda bg-superficie px-3 sm:px-5">
        <button
          type="button"
          onClick={() => setMenuAberto(!menuAberto)}
          aria-label="Abrir menu"
          aria-expanded={menuAberto}
          className="flex size-10 items-center justify-center rounded-full text-suave hover:bg-fundo lg:hidden"
        >
          <Icone nome="menu" />
        </button>
        <Link href="/inicio" className="rounded-lg">
          <Marca />
        </Link>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <div className="hidden text-right leading-tight sm:block">
            <p className="text-sm font-medium">{usuario.nome}</p>
            <p className="text-xs text-suave">
              {externo ? "Acesso limitado" : usuario.perfis.map((p) => NOME_PERFIL[p]).join(" · ")}
            </p>
          </div>
          <Link href="/perfil" aria-label="Meu perfil" className="rounded-full">
            <Avatar nome={usuario.nome} foto={urlFoto(usuario)} />
          </Link>
          <button
            type="button"
            onClick={sair}
            className="flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-suave hover:bg-fundo hover:text-texto"
          >
            <Icone nome="sair" />
            <span className="hidden sm:inline">Sair</span>
            <span className="sr-only sm:hidden">Sair</span>
          </button>
        </div>
      </header>

      {menuAberto && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMenuAberto(false)}
          className="fixed inset-0 top-16 z-10 bg-texto/40 lg:hidden"
        />
      )}

      <nav
        aria-label="Menu do sistema"
        className={`fixed top-16 bottom-0 left-0 z-20 w-64 overflow-y-auto border-r border-borda bg-superficie py-3 pr-3 transition-transform lg:translate-x-0 ${
          menuAberto ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <ListaMenu itens={itens.filter((i) => !i.grupo)} caminho={caminho} aoNavegar={() => setMenuAberto(false)} />
        {GRUPOS.map((g) => {
          const doGrupo = itens.filter((i) => i.grupo === g.id);
          if (doGrupo.length === 0) return null;
          return (
            <div key={g.id} className="mt-4">
              <p id={`menu-${g.id}`} className="mb-1 pl-6 text-sm font-medium text-suave">
                {g.rotulo}
              </p>
              <ListaMenu
                itens={doGrupo}
                caminho={caminho}
                aoNavegar={() => setMenuAberto(false)}
                rotuloId={`menu-${g.id}`}
              />
            </div>
          );
        })}
      </nav>

      <main className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
        <FocoNoPrimeiroErro />
      </main>
    </div>
  );
}

// Lista de links de um grupo do menu. "rotuloId" liga a lista ao rótulo do grupo, para o leitor de tela
// anunciar o nome do grupo.
function ListaMenu({
  itens,
  caminho,
  aoNavegar,
  rotuloId,
}: {
  itens: Item[];
  caminho: string;
  aoNavegar: () => void;
  rotuloId?: string;
}) {
  return (
    <ul className="flex flex-col gap-1" aria-labelledby={rotuloId}>
      {itens.map((item) => {
        const atual = caminho === item.href || caminho.startsWith(item.href + "/");
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={aoNavegar}
              aria-current={atual ? "page" : undefined}
              className={`flex h-11 items-center gap-4 rounded-r-full pr-4 pl-6 text-sm font-medium ${
                atual ? "bg-azul-claro text-azul-escuro" : "text-texto hover:bg-fundo"
              }`}
            >
              <Icone nome={item.icone} className={`size-5 ${atual ? "text-azul" : "text-suave"}`} />
              {item.rotulo}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}