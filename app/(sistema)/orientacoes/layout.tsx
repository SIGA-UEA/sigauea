import type { Metadata } from "next";

// IHC-06 (WCAG 2.4.2): título da aba do navegador; o modelo "%s · SIGA UEA" vem do layout raiz.
export const metadata: Metadata = { title: "Orientações" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
