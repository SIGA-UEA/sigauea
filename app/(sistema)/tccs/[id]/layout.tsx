import type { Metadata } from "next";
import { consultarNoServidor } from "@/lib/sessao-servidor";

// IHC-06 (WCAG 2.4.2): a aba mostra o título do trabalho, para distinguir dois TCCs abertos. A API aplica as mesmas
// regras de acesso da tela; sem acesso ou com falha, fica "TCC".
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const tcc = await consultarNoServidor<{ titulo: string }>(`/tccs/${id}`);
  return { title: tcc?.titulo || "TCC" };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
