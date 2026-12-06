import type { Metadata } from "next";
import { consultarNoServidor } from "@/lib/sessao-servidor";

// IHC-06 (WCAG 2.4.2): a aba mostra o título da proposta; sem acesso ou com falha, fica "Ideia de TCC".
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const ideia = await consultarNoServidor<{ titulo: string }>(`/ideias/${id}`);
  return { title: ideia?.titulo || "Ideia de TCC" };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
