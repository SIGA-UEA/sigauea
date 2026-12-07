import { EsqueletoPagina } from "@/components/esqueleto";

// IHC-07 e IHC-08: ao abrir uma tela pelo menu, a moldura fica e o conteúdo mostra o esqueleto da página até a tela
// chegar (antes, a página anterior ficava parada, sem sinal de que algo acontecia).
export default function Carregando() {
  return <EsqueletoPagina abas={false} />;
}
