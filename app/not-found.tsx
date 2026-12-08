import type { Metadata } from "next";
import { Marca } from "@/components/marca";
import { TelaDeAviso } from "@/components/tela-de-aviso";

// IHC-07: endereço que não existe (link quebrado, digitado errado ou página que mudou). Antes aparecia a página
// padrão do Next.js, em inglês. Fica fora da moldura do sistema, então serve com e sem login: "Voltar ao início"
// leva ao Início, ou ao login para quem não entrou.
export const metadata: Metadata = { title: "Página não encontrada" };

export default function NaoEncontrada() {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8">
      <Marca />
      <TelaDeAviso icone="busca" titulo="Página não encontrada">
        <p>O endereço pode estar digitado errado ou a página pode ter mudado de lugar.</p>
        <p className="mt-1">Se você chegou aqui por um link do sistema ou de um e-mail, avise a coordenação do NUCOMP.</p>
      </TelaDeAviso>
    </div>
  );
}
