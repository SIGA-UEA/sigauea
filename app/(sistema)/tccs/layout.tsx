import type { Metadata } from "next";
import { buscarUsuarioLogado } from "@/lib/sessao-servidor";

// IHC-06 (WCAG 2.4.2): título da aba igual ao título da tela, que muda com o perfil ("Meu TCC" para o aluno).
// A consulta da sessão é a mesma do layout do sistema e o Next reaproveita a resposta. O modelo é repetido aqui
// para valer também no cadastro e na página de cada TCC.
export async function generateMetadata(): Promise<Metadata> {
  const eu = await buscarUsuarioLogado();
  return { title: { default: eu.perfis.includes("aluno") ? "Meu TCC" : "TCCs", template: "%s · SIGA UEA" } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
