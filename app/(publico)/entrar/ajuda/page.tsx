// Ajuda de acesso (IHC-12), aberta pelo link "Precisa de ajuda?" da tela de entrada, sem login. Fica na moldura
// das telas de acesso e traz só o que serve a quem ainda não entrou; o passo a passo por perfil e o glossário
// ficam na Ajuda de dentro do sistema (app/(sistema)/ajuda).

import Link from "next/link";
import { AcessoESenha, Contato } from "@/components/ajuda";
import { Icone } from "@/components/icone";

export const metadata = { title: "Ajuda para entrar · SIGA UEA" };

export default function PaginaAjudaDeAcesso() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Precisa de ajuda?</h1>
        <p className="mt-1 text-sm text-suave">
          Primeiro acesso, senha e sessão. Depois de entrar, a Ajuda do menu traz o passo a passo do seu perfil.
        </p>
      </div>

      <AcessoESenha />

      <div className="border-t border-borda pt-4">
        <Contato>Ao pedir ajuda, informe o seu e-mail cadastrado e o que aparece na tela.</Contato>
      </div>

      <Link
        href="/entrar"
        className="flex items-center gap-1.5 self-start text-sm font-medium text-azul-forte hover:underline"
      >
        <Icone nome="voltar" className="size-4" /> Voltar para a entrada
      </Link>
    </div>
  );
}
