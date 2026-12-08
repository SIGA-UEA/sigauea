"use client";

import { useEffect } from "react";
import { Botao } from "@/components/botao";
import { TelaDeAviso } from "@/components/tela-de-aviso";

// Mostrado quando uma tela interna falha ao carregar (ex.: o servidor não respondeu). IHC-07: a mensagem fala a
// língua de quem usa, sem "API"; "Tentar de novo" refaz a carga da tela e "Voltar ao início" é a saída.
export default function ErroSistema({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error); // o detalhe técnico fica no console, para quem for investigar
  }, [error]);

  return (
    <TelaDeAviso
      icone="alerta"
      titulo="Não conseguimos carregar esta tela"
      acao={<Botao onClick={() => retry()}>Tentar de novo</Botao>}
    >
      <p>Pode ser uma falha passageira na conexão. Tente de novo; se continuar, avise a coordenação do NUCOMP.</p>
    </TelaDeAviso>
  );
}
