"use client";

import { useState } from "react";
import { Botao } from "./botao";

export const POR_PAGINA = 25;

/** Mostra a lista em partes de 25; volta para a primeira parte quando `reinicia` muda (filtro, ordem). */
export function usePaginacao<T>(lista: T[] | null | undefined, reinicia: string) {
  const [qtd, setQtd] = useState(POR_PAGINA);
  const [anterior, setAnterior] = useState(reinicia);
  if (anterior !== reinicia) {
    setAnterior(reinicia);
    setQtd(POR_PAGINA);
  }
  return {
    itens: lista?.slice(0, qtd),
    total: lista?.length ?? 0,
    mostrados: Math.min(qtd, lista?.length ?? 0),
    maisUm: () => setQtd((q) => q + POR_PAGINA),
  };
}

export function RodapeLista({ mostrados, total, aoMostrarMais }: { mostrados: number; total: number; aoMostrarMais: () => void }) {
  if (total === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda px-4 py-3 text-sm text-suave">
      <span role="status">
        Mostrando {mostrados} de {total}
      </span>
      {mostrados < total && (
        <Botao variante="contorno" onClick={aoMostrarMais}>
          Mostrar mais {Math.min(POR_PAGINA, total - mostrados)}
        </Botao>
      )}
    </div>
  );
}
