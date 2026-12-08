import { Suspense } from "react";
import { Casca } from "@/components/casca";
import { EsqueletoCasca } from "@/components/esqueleto";
import { ProvedorSessao } from "@/lib/sessao";
import { buscarUsuarioLogado } from "@/lib/sessao-servidor";

// Tudo que fica dentro de (sistema) exige login.
export default function LayoutSistema({ children }: { children: React.ReactNode }) {
  return (
    // Ler a sessão depende da requisição, então fica atrás de um Suspense: enquanto a API confere quem está
    // logado, o navegador mostra o esqueleto da moldura (IHC-08), no lugar de "Carregando…" no meio da tela.
    <Suspense fallback={<EsqueletoCasca />}>
      <ComSessao>{children}</ComSessao>
    </Suspense>
  );
}

async function ComSessao({ children }: { children: React.ReactNode }) {
  const usuario = await buscarUsuarioLogado(); // sem sessão válida, leva ao login
  return (
    <ProvedorSessao usuario={usuario}>
      <Casca>{children}</Casca>
    </ProvedorSessao>
  );
}
