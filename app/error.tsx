"use client";

import { useEffect } from "react";
import { Botao } from "@/components/botao";
import { Marca } from "@/components/marca";
import { TelaDeAviso } from "@/components/tela-de-aviso";

// IHC-07: erro fora das telas internas, ou ao conferir a sessão antes de abrir a moldura do sistema (o caso de o
// servidor não responder). O error.tsx de (sistema) não alcança esse ponto, porque o layout de (sistema) é quem
// confere a sessão; sem este arquivo aparecia a tela de erro padrão do Next.js, em inglês.
export default function ErroGeral({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-8">
      <Marca />
      <TelaDeAviso
        icone="alerta"
        titulo="Não conseguimos carregar esta tela"
        acao={<Botao onClick={() => retry()}>Tentar de novo</Botao>}
      >
        <p>Pode ser uma falha passageira na conexão. Tente de novo; se continuar, avise a coordenação do NUCOMP.</p>
      </TelaDeAviso>
    </div>
  );
}
