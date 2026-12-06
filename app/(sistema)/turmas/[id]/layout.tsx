import type { Metadata } from "next";
import { consultarNoServidor } from "@/lib/sessao-servidor";

// IHC-06 (WCAG 2.4.2): a aba mostra o código da turma; sem acesso ou com falha, fica "Turma".
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const turma = await consultarNoServidor<{ codigo: string }>(`/turmas/${id}`);
  return { title: turma ? `Turma ${turma.codigo}` : "Turma" };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
