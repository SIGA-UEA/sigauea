// IHC-08 (H1; percepção de desempenho): enquanto os dados chegam, a tela mostra a forma do que vai aparecer, com
// a altura aproximada de uma linha de lista, de um cartão ou de uma seção. Assim a página não dá saltos quando os
// dados chegam. Cada esqueleto é um role="status" com o texto "Carregando…" para o leitor de tela; as barras são
// decorativas. Quem prefere menos movimento (prefers-reduced-motion) vê as barras paradas.

import type { ReactNode } from "react";

/** Uma barra cinza. A largura e a altura vêm da classe (ex.: "h-4 w-2/3"). */
export function Barra({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block rounded-md bg-borda motion-safe:animate-pulse ${className}`} />;
}

function Status({ children, className = "", rotulo }: { children: ReactNode; className?: string; rotulo?: string }) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{rotulo ?? "Carregando…"}</span>
      {children}
    </div>
  );
}

// Larguras diferentes por linha, para o esqueleto não parecer uma grade.
const LARGURAS = ["w-3/4", "w-1/2", "w-2/3", "w-3/5", "w-4/5"];

/** Linhas de uma lista que já está dentro de um quadro (TCCs, Usuários, Áreas): título, linha de apoio e selo. */
export function EsqueletoLista({ linhas = 4, rotulo }: { linhas?: number; rotulo?: string }) {
  return (
    <Status rotulo={rotulo} className="divide-y divide-borda">
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Barra className={`h-4 ${LARGURAS[i % LARGURAS.length]}`} />
            <Barra className="h-3.5 w-2/5" />
          </div>
          <Barra className="hidden h-6 w-24 rounded-full sm:block" />
        </div>
      ))}
    </Status>
  );
}

/** Cartões soltos na página (Orientações, Ideias, Turmas, fila da Análise, Agenda). */
export function EsqueletoCartoes({ quantos = 3, rotulo }: { quantos?: number; rotulo?: string }) {
  return (
    <Status rotulo={rotulo} className="flex flex-col gap-3">
      {Array.from({ length: quantos }, (_, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-xl border border-borda bg-superficie p-5">
          <div className="flex items-start justify-between gap-4">
            <Barra className={`h-5 ${LARGURAS[i % LARGURAS.length]}`} />
            <Barra className="h-6 w-20 shrink-0 rounded-full" />
          </div>
          <Barra className="h-3.5 w-1/3" />
          <Barra className="h-3.5 w-5/6" />
        </div>
      ))}
    </Status>
  );
}

/** Conteúdo de uma seção que já tem título e moldura (seções da página do TCC). */
export function EsqueletoBloco({ linhas = 3, rotulo }: { linhas?: number; rotulo?: string }) {
  return (
    <Status rotulo={rotulo} className="flex flex-col gap-3 py-1">
      {Array.from({ length: linhas }, (_, i) => (
        <Barra key={i} className={`h-4 ${LARGURAS[i % LARGURAS.length]}`} />
      ))}
    </Status>
  );
}

/** Página inteira: título, linha de abas ou filtros e um quadro com linhas (TCC, turma, cadastro, instrumento). */
export function EsqueletoPagina({ rotulo, abas = true }: { rotulo?: string; abas?: boolean }) {
  return (
    <Status rotulo={rotulo} className="flex max-w-4xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Barra className="h-3.5 w-32" />
        <Barra className="h-7 w-3/4" />
      </div>
      {abas && (
        <div className="flex gap-3 overflow-hidden border-b border-borda pb-3">
          {["w-20", "w-24", "w-28", "w-32", "w-24"].map((w, i) => (
            <Barra key={i} className={`h-5 shrink-0 ${w}`} />
          ))}
        </div>
      )}
      <div className="flex flex-col gap-4 rounded-xl border border-borda bg-superficie p-5">
        <Barra className="h-5 w-40" />
        {LARGURAS.map((w) => (
          <Barra key={w} className={`h-4 ${w}`} />
        ))}
      </div>
    </Status>
  );
}

/** A moldura do sistema (cabeçalho, menu e página) enquanto a API confere quem está logado. Mesmas medidas da
 * Casca: cabeçalho de 64 px e menu de 256 px a partir de 1024 px. */
export function EsqueletoCasca() {
  return (
    <div className="min-h-dvh">
      <div className="flex h-16 items-center gap-3 border-b border-borda bg-superficie px-3 sm:px-5">
        <Barra className="size-9 rounded-lg" />
        <Barra className="h-5 w-28" />
        <Barra className="ml-auto size-9 rounded-full" />
      </div>
      <div className="fixed top-16 bottom-0 left-0 hidden w-64 flex-col gap-4 border-r border-borda bg-superficie py-6 pr-6 pl-6 lg:flex">
        {["w-24", "w-32", "w-28", "w-36", "w-24", "w-32"].map((w, i) => (
          <Barra key={i} className={`h-5 ${w}`} />
        ))}
      </div>
      <div className="lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <EsqueletoPagina abas={false} />
        </div>
      </div>
    </div>
  );
}
