"use client";

// IHC-15 (H5 Prevenção de erros; H3 Controle e liberdade): avisa antes de sair de um formulário com alterações não
// salvas. Cobre os dois jeitos de sair:
// - fechar ou recarregar a aba: o navegador mostra o aviso dele (o texto é do navegador, não dá para mudar);
// - clicar num link do sistema (menu, "voltar", outro TCC): abre a janela "Sair sem salvar?".
// O botão Voltar do navegador não pode ser interceptado com segurança e segue sem aviso.
//
// Uso: const janelaSair = useAvisoAoSair(sujo); … {janelaSair} no retorno do componente.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Botao } from "./botao";
import { Modal } from "./modal";

/** Compara o estado atual com o salvo; serve para montar o "sujo" de cada formulário. */
export function mudou(atual: unknown, salvo: unknown) {
  return JSON.stringify(atual) !== JSON.stringify(salvo);
}

export function useAvisoAoSair(sujo: boolean) {
  const router = useRouter();
  const [destino, setDestino] = useState<string | null>(null);

  useEffect(() => {
    if (!sujo) return;
    const aoFecharAba = (evento: BeforeUnloadEvent) => {
      evento.preventDefault();
      evento.returnValue = ""; // navegadores mais antigos só mostram o aviso com returnValue preenchido
    };
    // Fase de captura no documento: roda antes do Link do Next, que só navega se ninguém cancelar o clique.
    const aoClicar = (evento: MouseEvent) => {
      if (evento.defaultPrevented || evento.button !== 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey) return;
      const link = (evento.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // mesma tela (âncora)
      evento.preventDefault();
      evento.stopPropagation();
      setDestino(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", aoFecharAba);
    document.addEventListener("click", aoClicar, true);
    return () => {
      window.removeEventListener("beforeunload", aoFecharAba);
      document.removeEventListener("click", aoClicar, true);
    };
  }, [sujo]);

  if (destino === null) return null;
  return (
    <Modal titulo="Sair sem salvar?" aoFechar={() => setDestino(null)}>
      <div className="flex flex-col gap-5">
        <p className="text-sm">Você tem alterações que ainda não foram salvas. Se sair agora, elas serão perdidas.</p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Botao variante="texto" onClick={() => setDestino(null)}>
            Continuar editando
          </Botao>
          <Botao
            variante="destrutivo"
            onClick={() => {
              const para = destino;
              setDestino(null);
              router.push(para);
            }}
          >
            Sair sem salvar
          </Botao>
        </div>
      </div>
    </Modal>
  );
}
