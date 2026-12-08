import Link from "next/link";
import type { ReactNode } from "react";
import { Icone } from "./icone";

// IHC-07 (H9 Ajudar a reconhecer e corrigir erros; H2 Linguagem do usuário): moldura comum da tela de erro de
// carga e da página não encontrada. Diz o que aconteceu em linguagem de quem usa, o que fazer agora e a quem
// recorrer, sempre com uma saída (Voltar ao início) e o link da Ajuda.

// Mesma forma do Botao (link com cara de botão).
const LINK_BOTAO = "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-medium sm:h-10";

type Props = {
  icone: "alerta" | "busca";
  titulo: string;
  children: ReactNode;
  // Ação principal (ex.: "Tentar de novo"); sem ela, "Voltar ao início" vira a principal.
  acao?: ReactNode;
};

export function TelaDeAviso({ icone, titulo, children, acao }: Props) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-5 py-10 text-center">
      <span
        aria-hidden="true"
        className={`flex size-14 items-center justify-center rounded-full ${
          icone === "alerta" ? "bg-ambar-claro text-ambar" : "bg-azul-claro text-azul-forte"
        }`}
      >
        <Icone nome={icone} className="size-7" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-balance">{titulo}</h1>
        <div className="text-suave">{children}</div>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {acao}
        <Link href="/inicio" className={`${LINK_BOTAO} ${acao ? "border border-borda bg-superficie text-azul-forte hover:bg-azul-claro" : "bg-azul text-white shadow-sm hover:bg-azul-forte"}`}>
          Voltar ao início
        </Link>
      </div>
      <Link href="/ajuda" className="text-sm font-medium text-azul-forte hover:underline">
        Precisa de ajuda?
      </Link>
    </div>
  );
}
