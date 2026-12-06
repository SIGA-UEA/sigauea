"use client";

// IHC-16 (H9; WCAG 3.3.1 e 4.1.3): quando a pessoa tenta enviar um formulário e a validação aponta erro, o foco vai
// para o primeiro campo com erro e um resumo lista os campos a corrigir. Fica montado uma vez na moldura (telas
// internas e públicas) e vale para todos os formulários que usam o componente Campo, sem mexer em cada um.
//
// Como decide: depois de um envio (submit ou clique em botão), observa a tela por alguns segundos. Se aparecer
// mensagem de erro de campo, foca o primeiro campo com erro do mesmo formulário (ou janela, ou seção) do botão e
// mostra o resumo. Digitar cancela a espera, então corrigir um campo não faz o foco pular para outro.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icone } from "./icone";

// Mensagem de erro do componente Campo: <label> … <span role="alert">erro</span></label>
const ERRO_DE_CAMPO = 'label > span[role="alert"]';
// Tempo de espera depois do envio: cobre a validação na tela e a resposta da API (erro 422 por campo).
const ESPERA_MS = 10000;
const RESUMO_MS = 8000;

type CampoComErro = { rotulo: string; controle: HTMLElement | null };

const mensagens = (raiz: ParentNode) =>
  [...raiz.querySelectorAll<HTMLElement>(ERRO_DE_CAMPO)].filter((erro) => erro.checkVisibility()); // ignora aba oculta

function camposComErro(erros: HTMLElement[]): CampoComErro[] {
  return erros.map((erro) => {
    const rotulo = erro.parentElement!;
    return {
      // o primeiro filho do rótulo é o nome do campo; o "*" de obrigatório vem num span à parte
      rotulo: (rotulo.firstElementChild?.firstChild?.textContent ?? "").trim(),
      controle: rotulo.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea, button"),
    };
  });
}

function lista(nomes: string[]) {
  return nomes.length < 2 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

export function FocoNoPrimeiroErro() {
  // "janela": o <dialog> aberto onde foi o envio. A janela do navegador fica acima de tudo, então o resumo é
  // desenhado dentro dela para não ficar atrás do fundo escurecido.
  const [resumo, setResumo] = useState<{ texto: string; chave: number; janela: Element | null } | null>(null);

  useEffect(() => {
    // "antes": mensagens que já estavam na tela no clique. Num clique qualquer (abrir, adicionar, trocar de aba) só
    // contam as mensagens novas, para o foco não pular para um erro antigo; num envio de formulário contam todas.
    let envio: { alvo: Element; em: number; antes: Set<Element> } | null = null;

    const marcar = (evento: Event) => {
      const alvo = evento.target;
      if (!(alvo instanceof Element)) return;
      const antes = evento.type === "submit" ? new Set<Element>() : new Set<Element>(mensagens(document));
      if (evento.type === "submit" || alvo.closest("button")) envio = { alvo, em: Date.now(), antes };
    };
    const digitou = () => {
      envio = null;
    };
    const conferir = () => {
      if (!envio || Date.now() - envio.em > ESPERA_MS || !envio.alvo.isConnected) return;
      const janela = envio.alvo.closest("dialog");
      const raiz = envio.alvo.closest('form, dialog, [role="dialog"], section') ?? document;
      const atuais = mensagens(raiz);
      if (!atuais.some((erro) => !envio!.antes.has(erro))) return;
      const campos = camposComErro(atuais);
      envio = null;
      const primeiro = campos.find((c) => c.controle)?.controle;
      if (primeiro) {
        primeiro.focus({ preventScroll: true });
        primeiro.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      const nomes = [...new Set(campos.map((c) => c.rotulo).filter(Boolean))];
      setResumo({
        texto:
          nomes.length === 1
            ? `Corrija o campo ${nomes[0]} para continuar.`
            : `Corrija ${nomes.length} campos para continuar: ${lista(nomes)}.`,
        chave: Date.now(),
        janela,
      });
    };

    // A mensagem de erro entra na tela depois que o React redesenha: observa as inclusões.
    const observador = new MutationObserver(conferir);
    observador.observe(document.body, { childList: true, subtree: true });
    // Reenvio com os mesmos erros: as mensagens já estão na tela e não há inclusão a observar.
    const aoEnviar = (evento: Event) => {
      marcar(evento);
      setTimeout(conferir, 0);
    };
    document.addEventListener("click", marcar, true);
    document.addEventListener("submit", aoEnviar, true);
    document.addEventListener("input", digitou, true);
    return () => {
      observador.disconnect();
      document.removeEventListener("click", marcar, true);
      document.removeEventListener("submit", aoEnviar, true);
      document.removeEventListener("input", digitou, true);
    };
  }, []);

  useEffect(() => {
    if (!resumo) return;
    const prazo = setTimeout(() => setResumo(null), RESUMO_MS);
    return () => clearTimeout(prazo);
  }, [resumo]);

  const visual = resumo && (
    // A cópia visível fica fora da árvore de acessibilidade: quem usa leitor de tela ouve a região abaixo.
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <p
        key={resumo.chave}
        className="flex max-w-lg gap-2.5 rounded-lg border border-vermelho/25 bg-vermelho-claro px-3.5 py-3 text-sm text-vermelho shadow-lg"
      >
        <Icone nome="alerta" className="mt-0.5 size-4 shrink-0" />
        <span>{resumo.texto}</span>
      </p>
    </div>
  );

  return (
    <>
      {/* role="status": lê o resumo sem interromper a leitura do campo que recebeu o foco */}
      <p role="status" className="sr-only">
        {resumo?.texto}
      </p>
      {visual && (resumo.janela?.isConnected ? createPortal(visual, resumo.janela) : visual)}
    </>
  );
}
