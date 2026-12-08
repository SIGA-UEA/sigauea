import type { ButtonHTMLAttributes } from "react";

const VARIANTES = {
  primario: "bg-azul text-white hover:bg-azul-forte shadow-sm",
  contorno: "border border-borda bg-superficie text-azul-forte hover:bg-azul-claro",
  texto: "text-azul-forte hover:bg-azul-claro",
  perigo: "text-vermelho hover:bg-vermelho-claro",
  destrutivo: "bg-vermelho text-white hover:bg-vermelho/90 shadow-sm",
};

// IHC-02 (Lei de Fitts; WCAG 2.5.8): no celular todo botão tem 44 px de altura, o mínimo para o toque; a partir
// de 640 px (mouse) o pequeno tem 36 px e o normal, 40 px. As mesmas medidas estão em ALVO_PEQUENO, para os links
// com cara de botão (ex.: "Baixar PDF").
export const ALVO_PEQUENO = "h-11 px-4 sm:h-9 sm:px-3";
const ALVO_NORMAL = "h-11 px-5 sm:h-10";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: keyof typeof VARIANTES;
  pequeno?: boolean;
  // Enquanto a requisição está em andamento: desabilita e evita clique duplicado.
  carregando?: boolean;
};

export function Botao({
  variante = "primario",
  pequeno,
  carregando,
  className = "",
  children,
  ...resto
}: Props) {
  return (
    <button
      type="button"
      {...resto}
      disabled={resto.disabled || carregando}
      // IHC-04 (H1): enquanto envia, o rótulo continua ("Salvar", "Aprovar"…) e ganha o indicador de progresso;
      // aria-busy avisa o leitor de tela que a ação está em andamento.
      aria-busy={carregando || undefined}
      className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 aria-busy:cursor-progress aria-busy:opacity-80 ${
        pequeno ? ALVO_PEQUENO : ALVO_NORMAL
      } ${VARIANTES[variante]} ${className}`}
    >
      {carregando && <Girando />}
      {children}
    </button>
  );
}

/** Indicador de progresso do botão (IHC-04). Decorativo: quem informa é o aria-busy do botão. Com "reduzir
 * movimento" ligado, fica parado (motion-safe), como as barras do esqueleto. */
function Girando() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 motion-safe:animate-spin" fill="none">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
