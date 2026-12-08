import Link from "next/link";
import { Aviso } from "./aviso";

/** Tela exclusiva da coordenação vista por outro perfil: explica e oferece a saída. */
export function ApenasCoordenacao() {
  return (
    <div className="flex max-w-xl flex-col items-start gap-4">
      <h1 className="text-2xl font-semibold">Tela da coordenação</h1>
      <Aviso tipo="alerta">Esta tela é exclusiva da coordenação. O seu perfil não tem acesso a ela.</Aviso>
      <Link
        href="/inicio"
        className="inline-flex h-11 items-center rounded-full bg-azul px-5 text-sm font-medium text-white hover:bg-azul-forte"
      >
        Voltar ao início
      </Link>
    </div>
  );
}
