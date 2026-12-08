"use client";

// TEL06 · Acompanhamento do TCC: dados do cadastro, vínculos de orientação, resultado da análise
// da coordenação (DS-FL02-B), banca e defesa (TEL10/TEL11, ver banca.tsx), presença e ocorrências
// (TEL19, ver presenca.tsx) e histórico de situações (RNF03). Quem pode ver é decidido pela API (404 para
// os demais, RN07). Para quem está na banca, a seção "Minha avaliação" (TEL12, ver avaliacao.tsx);
// para o orientador, "Consolidar resultado" e, para aluno, banca e coordenação, o resultado confirmado (TEL12, ver
// resultado.tsx); a ata, a Folha de Aprovação e os certificados ficam em "Ata e certificados" (TEL13, ver documentos.tsx); as
// correções, a versão final e a conclusão do TCC ficam em "Correções e conclusão" (TEL14, ver correcoes.tsx). A orientação, com as ações da coordenação e
// do orientador sobre o coorientador (DS-FL03-D), fica em orientacao.tsx. A pessoa externa (RBN01.12 e RBN01.13) vê
// só os dados do trabalho e, se for da banca, a sua avaliação: a defesa vem dos acessos da sessão (/auth/me).
// IHC-01: as seções ficam em abas por etapa (Resumo, Orientação, Banca e defesa, Avaliação e resultado, Documentos e
// correções, Histórico). A aba vai no endereço (?aba=); sem ela, abre a da etapa atual do TCC. As abas só organizam:
// cada perfil vê as mesmas seções de antes (RN07; RBN01.12 CA-02 e RBN01.13), e a pessoa externa não vê as abas
// sem conteúdo para ela. Todas as seções continuam montadas (só as das outras abas ficam ocultas), para que os
// avisos entre elas (avaliação enviada, resultado confirmado) sigam funcionando como antes.
// IHC-22: acima das abas, a faixa "Etapa · Próximo passo · Responsável" diz o que falta e de quem, com um botão
// para a aba do passo (ver proximo-passo.tsx).

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Aviso } from "@/components/aviso";
import { Botao } from "@/components/botao";
import { SeloSituacao } from "@/components/situacao-tcc";
import { api, ErroApi } from "@/lib/api";
import { useSessao } from "@/lib/sessao";
import { SecaoHistorico, SecaoSituacao, SecaoTarefas } from "./acompanhamento";
import { SecaoArtigo } from "./artigo";
import { SecaoAvaliacao } from "./avaliacao";
import { SecaoBanca } from "./banca";
import { SecaoCorrecoes } from "./correcoes";
import { SecaoDocumentos } from "./documentos";
import { SecaoOrientacao } from "./orientacao";
import { SecaoPresenca } from "./presenca";
import { FaixaProximoPasso } from "./proximo-passo";
import { SecaoResultado, SeloResultadoDefesa } from "./resultado";
import { SecaoVersoes } from "./versoes";
import { dataHora, NOME_SITUACAO_EDITORIAL, NOME_SITUACAO_TCC, type Banca, type SituacaoTcc, type Tcc } from "@/lib/tipos";
import { EsqueletoPagina } from "@/components/esqueleto";

const ABAS = {
  resumo: "Resumo",
  orientacao: "Orientação",
  banca: "Banca e defesa",
  avaliacao: "Avaliação e resultado",
  documentos: "Documentos e correções",
  historico: "Histórico",
} as const;
type Aba = keyof typeof ABAS;

// Aba que abre quando o endereço não traz ?aba=: a da etapa em que o TCC está. Com a defesa marcada, quem compõe a
// banca (avaliadores e orientador) abre na avaliação; os demais, na banca e defesa (data, hora e local).
function abaDaEtapa(tcc: Tcc, temDefesa: boolean, daBanca: boolean, externo: boolean): Aba {
  if (externo) return temDefesa ? "avaliacao" : "resumo";
  if (tcc.situacao === "CONCLUIDO") return "documentos";
  if (tcc.situacao === "APROVADO") return !temDefesa ? "banca" : daBanca ? "avaliacao" : "banca";
  return "resumo"; // rascunho, em análise, devolvido, reprovado ou desistência
}

// Aviso de aba sem conteúdo: só aparece quando é o único item do painel, ou seja, quando todas as seções da aba
// decidiram não se mostrar (cada seção continua decidindo sozinha, como antes).
function SemConteudo({ children }: { children: React.ReactNode }) {
  return <p className="hidden rounded-xl border border-borda bg-superficie p-5 text-sm text-suave only:block">{children}</p>;
}

export default function PaginaTcc() {
  // useSearchParams pede um Suspense em volta (a aba vem do endereço)
  return (
    <Suspense>
      <ConteudoTcc />
    </Suspense>
  );
}

function ConteudoTcc() {
  const { id } = useParams<{ id: string }>();
  const { tem, usuario } = useSessao();
  const externo = usuario.tipo === "externo";
  const router = useRouter();
  const abaDoEndereco = useSearchParams().get("aba");
  // Link antigo dos e-mails do artigo (/tccs/{id}#artigo): o artigo fica na aba Resumo. Lido uma vez, na entrada.
  const [ancora] = useState(() => (typeof window === "undefined" ? "" : window.location.hash));
  const [tcc, setTcc] = useState<Tcc | null>(null);
  const [erro, setErro] = useState("");
  // A defesa vigente é buscada uma vez e repassada às seções que dependem dela (presença, avaliação e resultado).
  const [defesaId, setDefesaId] = useState<number | null>(null);
  // A aba padrão depende de haver defesa, então espera a banca responder antes de escolher.
  const [bancaPronta, setBancaPronta] = useState(false);
  const [daBanca, setDaBanca] = useState(false);
  // A banca inteira (com a defesa) também alimenta a faixa do próximo passo (IHC-22).
  const [banca, setBanca] = useState<Banca | null>(null);
  // Muda a cada avaliação enviada: a consolidação recarrega sem precisar abrir a página de novo.
  const [envios, setEnvios] = useState(0);
  // Muda quando o orientador confirma ou retifica o resultado: o selo da capa e a ata se atualizam.
  const [versaoResultado, setVersaoResultado] = useState(0);

  const recarregar = () => api<Tcc>(`/tccs/${id}`).then(setTcc).catch((e: ErroApi) => setErro(e.message));

  // A pessoa externa não abre a banca (403); a defesa dela vem dos acessos da sessão (decisão 32-33-a, opção A).
  const defesaExterna =
    usuario.acessos.find((a) => a.escopo === "BANCA" && a.tcc_id === Number(id))?.defesa_id ?? null;

  useEffect(() => {
    api<Tcc>(`/tccs/${id}`).then(setTcc).catch((e: ErroApi) => setErro(e.message));
    if (externo) return;
    api<Banca>(`/tccs/${id}/banca`)
      .then((b) => {
        setBanca(b);
        setDefesaId(b.defesa?.id ?? null);
        setDaBanca(b.defesa?.membros.some((m) => m.pessoa.id === usuario.id) ?? false);
      })
      .catch(() => setDefesaId(null)) // a seção Banca e defesa mostra o erro
      .finally(() => setBancaPronta(true));
  }, [id, externo, usuario.id]);

  // Sem ?aba= no endereço, a aba escolhida na entrada vai para o endereço (com o #artigo, se houver): assim ela
  // não muda sozinha quando o TCC muda depois (ex.: a defesa é agendada e a aba padrão passaria a ser outra).
  const abaInicial =
    !tcc || abaDoEndereco
      ? null
      : ancora === "#artigo"
        ? "resumo"
        : externo || bancaPronta
          ? abaDaEtapa(tcc, (defesaId ?? defesaExterna) !== null, daBanca, externo)
          : null;
  useEffect(() => {
    if (abaInicial) router.replace(`/tccs/${id}?aba=${abaInicial}${ancora}`, { scroll: false });
  }, [abaInicial, ancora, id, router]);

  // Com #artigo, desce até a seção do artigo quando ela aparecer (ela carrega os próprios dados)
  useEffect(() => {
    if (ancora !== "#artigo" || !tcc) return;
    let tentativas = 0;
    const procurar = window.setInterval(() => {
      const alvo = document.getElementById("artigo");
      if (alvo || ++tentativas > 25) {
        window.clearInterval(procurar);
        alvo?.scrollIntoView({ block: "start" });
      }
    }, 200);
    return () => window.clearInterval(procurar);
  }, [ancora, tcc]);

  if (erro) return <Aviso tipo="erro">{erro}</Aviso>;
  if (!tcc)
    return (
      <EsqueletoPagina />
    );

  const rascunho = tcc.situacao === "RASCUNHO";
  const ultima = tcc.decisoes.at(-1);
  const nome = (s: string | null) => (s ? (NOME_SITUACAO_TCC[s as SituacaoTcc] ?? s) : "—");

  // A pessoa externa só vê as abas com conteúdo para ela: Banca e defesa nunca, e Avaliação só se for da banca.
  const abas = (Object.keys(ABAS) as Aba[]).filter(
    (a) => !externo || (a !== "banca" && (a !== "avaliacao" || defesaExterna !== null)),
  );
  const pedida = abas.find((a) => a === abaDoEndereco);
  const aba: Aba | null =
    pedida ??
    (ancora === "#artigo"
      ? "resumo"
      : externo || bancaPronta
        ? abaDaEtapa(tcc, (defesaId ?? defesaExterna) !== null, daBanca, externo)
        : null);
  const trocarAba = (nova: Aba) => router.replace(`/tccs/${id}?aba=${nova}`, { scroll: false });
  const painel = (a: Aba) => ({
    role: "tabpanel" as const,
    id: `painel-${a}`,
    "aria-labelledby": `aba-${a}`,
    hidden: aba !== a,
    className: "flex flex-col gap-5",
  });

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <Link href="/tccs" className="text-sm font-medium text-azul-forte hover:underline">
        ← Voltar para TCCs
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-sm text-suave">{tcc.protocolo ?? "Sem protocolo (rascunho)"}</p>
          <h1 className="text-2xl font-semibold break-words">{tcc.titulo}</h1>
          {tcc.subtitulo && <p className="text-suave">{tcc.subtitulo}</p>}
        </div>
        <span className="flex flex-wrap items-center gap-2">
          <SeloSituacao situacao={tcc.situacao} />
          {(defesaId ?? defesaExterna) !== null && (
            <SeloResultadoDefesa defesaId={(defesaId ?? defesaExterna)!} recarga={versaoResultado} />
          )}
        </span>
      </header>

      {!externo && (
        <FaixaProximoPasso tcc={tcc} banca={banca} recarga={versaoResultado} irPara={trocarAba} />
      )}

      {tem("aluno") && rascunho && (
        <Aviso tipo="info">
          O cadastro ainda é um rascunho.{" "}
          <Link href="/tccs/cadastro" className="font-medium underline">
            Continuar cadastro
          </Link>
        </Aviso>
      )}

      {/* DS-FL02-B: resultado da análise e o próximo passo (RBN04.05) */}
      {tcc.situacao === "DEVOLVIDO" && (
        <Aviso tipo="alerta">
          <p className="font-semibold">Parecer da Coordenação</p>
          {ultima?.parecer && <p className="mt-1 whitespace-pre-wrap">{ultima.parecer}</p>}
          <p className="mt-2">A Coordenação devolveu o cadastro. Leia o parecer, corrija e reenvie; o protocolo é mantido.</p>
          {tem("aluno") && (
            <div className="mt-3">
              <Botao pequeno onClick={() => router.push("/tccs/cadastro")}>
                Corrigir cadastro
              </Botao>
            </div>
          )}
        </Aviso>
      )}
      {tcc.situacao === "APROVADO" && (
        <Aviso tipo="sucesso">
          <p className="font-semibold">Cadastro aprovado.</p>
          {ultima?.parecer && <p className="mt-1 whitespace-pre-wrap">Parecer da Coordenação: {ultima.parecer}</p>}
          <p className="mt-1">A aprovação do cadastro não aprova a defesa nem o artigo.</p>
        </Aviso>
      )}
      {tcc.situacao === "REPROVADO" && (
        <Aviso tipo="erro">
          <p className="font-semibold">Parecer da Coordenação</p>
          {ultima?.parecer && <p className="mt-1 whitespace-pre-wrap">{ultima.parecer}</p>}
          <p className="mt-2">Cadastro reprovado. Procure a Coordenação para saber como proceder.</p>
        </Aviso>
      )}

      <div role="tablist" aria-label="Seções do TCC" className="flex gap-1 overflow-x-auto border-b border-borda">
        {abas.map((a) => (
          <button
            key={a}
            id={`aba-${a}`}
            type="button"
            role="tab"
            aria-selected={aba === a}
            aria-controls={`painel-${a}`}
            onClick={() => trocarAba(a)}
            className={`-mb-px border-b-[3px] px-4 py-2.5 text-sm font-medium whitespace-nowrap ${
              aba === a ? "border-azul text-azul-forte" : "border-transparent text-suave hover:text-texto"
            }`}
          >
            {ABAS[a]}
          </button>
        ))}
      </div>

      <div {...painel("resumo")}>
        <section className="rounded-xl border border-borda bg-superficie p-5">
          <h2 className="mb-3 font-semibold">Dados do trabalho</h2>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[max-content_1fr]">
            <Item k="Autor(a)" v={`${tcc.aluno.nome} · matrícula ${tcc.matricula} · ${tcc.curso.nome}`} />
            <Item k="Turma" v={`${tcc.turma.codigo} · ${tcc.turma.professor.nome} · ${tcc.turma.periodo}`} />
            <Item k="Etapa e modalidade" v={`${tcc.etapa} · ${tcc.modalidade === "ARTIGO" ? "Artigo" : "Monografia"}`} />
            <Item k="Área" v={tcc.area.nome} />
            <Item k="Palavras-chave" v={tcc.palavras_chave.join(", ") || "—"} />
            <Item k="Resumo" v={tcc.resumo || "—"} />
            {tcc.artigo && tcc.modalidade === "ARTIGO" && (
              <Item
                k="Artigo"
                v={`${tcc.artigo.veiculo} · ${NOME_SITUACAO_EDITORIAL[tcc.artigo.situacao]}${tcc.artigo.doi ? ` · DOI ${tcc.artigo.doi}` : ""}`}
              />
            )}
            <Item k="Enviado em" v={dataHora(tcc.submetido_em)} />
          </dl>
        </section>
        {!externo && <SecaoSituacao tcc={tcc} aoMudar={recarregar} />}
        {!externo && <SecaoTarefas tcc={tcc} />}
        {tcc.decisoes.length > 0 && (
          <section className="rounded-xl border border-borda bg-superficie p-5">
            <h2 className="mb-3 font-semibold">Análise da Coordenação</h2>
            <ol className="flex flex-col gap-3 border-l-2 border-borda pl-4 text-sm">
              {tcc.decisoes.map((d, i) => (
                <li key={i}>
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <SeloSituacao situacao={d.resultado} />
                  </p>
                  {d.parecer && <p className="mt-1 break-words whitespace-pre-wrap">{d.parecer}</p>}
                  <p className="text-suave">
                    {dataHora(d.decidido_em)} · {d.coordenador.nome}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}
        {/* TEL15 (DS-FL08): só na modalidade artigo */}
        {tcc.modalidade === "ARTIGO" && !externo && <SecaoArtigo tccId={id} aoMudar={recarregar} />}
      </div>

      <div {...painel("orientacao")}>
        <SecaoOrientacao tcc={tcc} aoMudar={recarregar} />
      </div>

      {!externo && (
        <div {...painel("banca")}>
          <SecaoBanca tccId={id} />
          {defesaId !== null && <SecaoPresenca defesaId={defesaId} />}
        </div>
      )}

      {(!externo || defesaExterna !== null) && (
        <div {...painel("avaliacao")}>
          {/* Um aviso só por painel: o SemConteudo aparece apenas quando é o único filho (only:block) */}
          {!externo && defesaId === null ? (
            <SemConteudo>
              A avaliação e o resultado aparecem aqui depois que a defesa for agendada, na aba Banca e defesa.
            </SemConteudo>
          ) : (
            <>
              {externo ? (
                <SecaoAvaliacao defesaId={defesaExterna!} aoEnviar={() => setEnvios((n) => n + 1)} />
              ) : (
                <>
                  <SecaoAvaliacao defesaId={defesaId!} aoEnviar={() => setEnvios((n) => n + 1)} />
                  <SecaoResultado
                    defesaId={defesaId!}
                    envios={envios}
                    aoMudar={() => setVersaoResultado((n) => n + 1)}
                  />
                </>
              )}
              <SemConteudo>
                Ainda não há avaliação nem resultado para mostrar. Eles aparecem aqui depois da defesa.
              </SemConteudo>
            </>
          )}
        </div>
      )}

      <div {...painel("documentos")}>
        {/* TEL09 (DS-FL14): documentos e versões; a banca só vê a versão para banca (RBN07.04) */}
        <SecaoVersoes tccId={id} />
        {externo
          ? defesaExterna !== null && <SecaoDocumentos defesaId={defesaExterna} />
          : defesaId !== null && (
              <>
                <SecaoDocumentos defesaId={defesaId} recarga={versaoResultado} />
                <SecaoCorrecoes tccId={id} recarga={versaoResultado} aoConcluir={recarregar} />
              </>
            )}
        <SemConteudo>Ainda não há documentos para mostrar.</SemConteudo>
      </div>

      <div {...painel("historico")}>
        {!externo && <SecaoHistorico tccId={tcc.id} versao={tcc.atualizado_em} />}
        {externo && (
        <section className="rounded-xl border border-borda bg-superficie p-5">
          <h2 className="mb-3 font-semibold">Histórico</h2>
          {tcc.historico.length === 0 ? (
            <p className="text-sm text-suave">Sem mudanças de situação ainda.</p>
          ) : (
            <ol className="flex flex-col gap-3 border-l-2 border-borda pl-4 text-sm">
              {tcc.historico.map((h, i) => (
                <li key={i}>
                  <p className="font-medium">
                    {nome(h.situacao_anterior)} → {nome(h.situacao_nova)}
                  </p>
                  <p className="text-suave">
                    {dataHora(h.registrado_em)} · {h.usuario.nome}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </section>
        )}
      </div>
    </div>
  );
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-suave">{k}</dt>
      <dd className="break-words whitespace-pre-wrap">{v}</dd>
    </>
  );
}
