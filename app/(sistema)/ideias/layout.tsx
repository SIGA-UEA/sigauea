import type { Metadata } from "next";

// IHC-06 (WCAG 2.4.2): título da aba do navegador. O modelo é repetido aqui para valer também na página de cada
// proposta.
export const metadata: Metadata = { title: { default: "Ideias de TCC", template: "%s · SIGA UEA" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
