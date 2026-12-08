import type { Metadata } from "next";
import { buscarUsuarioLogado } from "@/lib/sessao-servidor";

// IHC-06 (WCAG 2.4.2): título da aba igual ao título da tela, que muda com o perfil. O modelo é repetido aqui para
// valer também na página de cada turma.
export async function generateMetadata(): Promise<Metadata> {
  const eu = await buscarUsuarioLogado();
  const titulo = eu.perfis.includes("coordenador")
    ? "Turmas de TCC"
    : eu.perfis.includes("aluno")
      ? "Minha turma"
      : "Minhas turmas";
  return { title: { default: titulo, template: "%s · SIGA UEA" } };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
