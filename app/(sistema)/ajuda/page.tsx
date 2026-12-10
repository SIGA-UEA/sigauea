"use client";

// Ajuda dentro do sistema (IHC-12), com o menu ao lado, como as outras telas. O roteiro do perfil de quem está
// logado vem primeiro e já aberto; os dos outros perfis ficam embaixo, fechados. Sem login, a ajuda de acesso fica
// na tela de entrada (/entrar/ajuda).

import { useState } from "react";
import { AcessoESenha, Contato, Glossario, PERFIS, RoteiroDoPerfil, type IdAjuda } from "@/components/ajuda";
import { Aviso } from "@/components/aviso";
import { useSessao } from "@/lib/sessao";
import type { Perfil } from "@/lib/tipos";

const ROTEIRO_DO_PERFIL: Record<Perfil, IdAjuda> = {
  aluno: "aluno",
  orientador: "orientador",
  professor_disciplina: "professor",
  coordenador: "coordenacao",
  membro_banca: "banca",
};

const ABAS = [
  ["passos", "Passo a passo"],
  ["acesso", "Acesso e senha"],
  ["glossario", "Glossário"],
] as const;

type Aba = (typeof ABAS)[number][0];

export default function PaginaAjuda() {
  const { usuario } = useSessao();
  const [aba, setAba] = useState<Aba>("passos");

  const meus = new Set<IdAjuda>(
    usuario.tipo === "externo" ? ["externo"] : usuario.perfis.map((p) => ROTEIRO_DO_PERFIL[p]),
  );
  const doUsuario = PERFIS.filter((p) => meus.has(p.id));
  const outros = PERFIS.filter((p) => !meus.has(p.id));

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold">Ajuda</h1>
        <p className="mt-1 text-sm text-suave">
          Como usar o SIGA UEA: o passo a passo do seu perfil, o acesso e a senha e o significado das situações.
        </p>
      </header>

      <div role="tablist" aria-label="Seção" className="flex gap-1 overflow-x-auto border-b border-borda">
        {ABAS.map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`aba-${id}`}
            aria-selected={aba === id}
            aria-controls={`painel-${id}`}
            onClick={() => setAba(id)}
            className={`-mb-px border-b-[3px] px-2.5 py-2.5 sm:px-4 text-sm font-medium whitespace-nowrap ${
              aba === id ? "border-azul text-azul-forte" : "border-transparent text-suave hover:text-texto"
            }`}
          >
            {id === "acesso" ? (
              <>
                Acesso<span className="hidden sm:inline"> e senha</span>
              </>
            ) : (
              rotulo
            )}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`} className="flex flex-col gap-6">
        {aba === "passos" && (
          <>
            <section aria-labelledby="ajuda-seu-perfil" className="flex flex-col gap-2">
              <h2 id="ajuda-seu-perfil" className="text-lg font-semibold">
                {doUsuario.length > 1 ? "Os seus perfis" : "O seu perfil"}
              </h2>
              {doUsuario.map((p) => (
                <RoteiroDoPerfil key={p.id} perfil={p} aberto />
              ))}
            </section>
            {outros.length > 0 && (
              <section aria-labelledby="ajuda-outros" className="flex flex-col gap-2">
                <h2 id="ajuda-outros" className="text-lg font-semibold">
                  Outros perfis
                </h2>
                <p className="text-sm text-suave">Para entender o que cada pessoa faz no fluxo do TCC.</p>
                {outros.map((p) => (
                  <RoteiroDoPerfil key={p.id} perfil={p} />
                ))}
              </section>
            )}
          </>
        )}
        {aba === "acesso" && <AcessoESenha />}
        {aba === "glossario" && <Glossario />}
      </div>

      <Aviso tipo="info">
        <Contato>Ao pedir ajuda, informe o protocolo do TCC, se houver, e o que aparece na tela.</Contato>
      </Aviso>
    </div>
  );
}
