"use client";

// TEL09 · Documentos e versões do TCC (DS-FL14 e DS-FL14-A · RBN07.01 a RBN07.04, RN07, RN08, RN11), na página do
// TCC (TEL06).
//   GET  /tccs/{id}/documentos                      versões que quem consulta pode ver, da mais recente para a mais antiga
//   POST /tccs/{id}/documentos                      envia o PDF com a finalidade (preliminar, para banca ou final)
//   GET  /tccs/{id}/documentos/{doc}/arquivo        baixa a versão, conferida pelo SHA-256
// O aluno, a orientação e a coordenação veem todas as versões; a banca, só a versão para banca. Enviam só o aluno
// autor e o orientador. Sem vínculo, a API responde 403 e a seção não aparece.

import { useCallback, useEffect, useState } from "react";
import { Aviso, Selo } from "@/components/aviso";
import { Botao } from "@/components/botao";
import { Campo, Selecao } from "@/components/campo";
import { api, ErroApi } from "@/lib/api";
import { dataHora } from "@/lib/tipos";
import { EsqueletoBloco } from "@/components/esqueleto";

type Finalidade = "PRELIMINAR" | "BANCA" | "FINAL";

type Versao = {
  id: number;
  versao: number;
  finalidade: Finalidade;
  nome_arquivo: string;
  tamanho_bytes: number;
  sha256: string;
  autor: { id: number; nome: string };
  enviado_em: string;
};

type Documentos = { tcc_id: number; pode_enviar: boolean; somente_banca: boolean; versoes: Versao[] };

const NOME_FINALIDADE: Record<Finalidade, string> = {
  PRELIMINAR: "Preliminar",
  BANCA: "Para banca",
  FINAL: "Versão final",
};
const COR_FINALIDADE: Record<Finalidade, "cinza" | "azul" | "verde"> = { PRELIMINAR: "cinza", BANCA: "azul", FINAL: "verde" };
const LIMITE_PDF = 20 * 1024 * 1024;

const tamanho = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("pt-BR")} KB`
    : `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

export function SecaoVersoes({ tccId }: { tccId: string }) {
  const [dados, setDados] = useState<Documentos | null>(null);
  const [oculta, setOculta] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState("");
  const [finalidade, setFinalidade] = useState<Finalidade | "">("");
  const [erroFinalidade, setErroFinalidade] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [chaveArquivo, setChaveArquivo] = useState(0); // limpa o campo de arquivo depois do envio

  const carregar = useCallback(() => {
    api<Documentos>(`/tccs/${tccId}/documentos`)
      .then(setDados)
      .catch((e: ErroApi) => (e.status === 403 || e.status === 404 ? setOculta(true) : setErro(e.message)));
  }, [tccId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // RBN07.02: a tela avisa antes de enviar; a API confere de novo, inclusive o conteúdo.
  function escolher(f: File | null) {
    setArquivo(null);
    setErroArquivo("");
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".pdf")) return setErroArquivo("Envie apenas arquivos PDF.");
    if (f.size === 0) return setErroArquivo("O arquivo está vazio.");
    if (f.size > LIMITE_PDF) return setErroArquivo("O arquivo passa de 20 MB.");
    setArquivo(f);
  }

  async function enviar() {
    setErro("");
    setAviso("");
    if (!finalidade) return setErroFinalidade("Escolha a finalidade do documento.");
    if (!arquivo) return setErroArquivo("Escolha o arquivo PDF.");
    const corpo = new FormData();
    corpo.append("arquivo", arquivo);
    corpo.append("finalidade", finalidade);
    setEnviando(true);
    try {
      const v = await api<Versao>(`/tccs/${tccId}/documentos`, { metodo: "POST", corpo });
      const repetida = dados?.versoes.some((x) => x.id === v.id);
      setAviso(
        repetida
          ? `Este arquivo já foi enviado como "${NOME_FINALIDADE[v.finalidade]}" (versão ${v.versao}); nenhuma versão nova foi criada.`
          : `Documento enviado: versão ${v.versao}, ${NOME_FINALIDADE[v.finalidade].toLowerCase()}.`,
      );
      setArquivo(null);
      setFinalidade("");
      setChaveArquivo((n) => n + 1);
      carregar();
    } catch (e) {
      const falha = e as ErroApi;
      if (falha.campo === "arquivo") setErroArquivo(falha.message);
      else if (falha.campo === "finalidade") setErroFinalidade(falha.message);
      else setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  }

  if (oculta) return null;

  return (
    <section className="rounded-xl border border-borda bg-superficie p-5" aria-labelledby="titulo-versoes">
      <h2 id="titulo-versoes" className="mb-1 font-semibold">
        Documentos e versões
      </h2>
      <p className="mb-4 text-sm text-suave">
        {dados?.somente_banca
          ? "Como membro da banca, você vê a versão do trabalho enviada para a banca."
          : "Cada envio vira uma nova versão; as anteriores continuam no histórico."}
      </p>

      {erro && (
        <div className="mb-3">
          <Aviso tipo="erro">{erro}</Aviso>
        </div>
      )}
      {aviso && (
        <div className="mb-3">
          <Aviso tipo="sucesso">{aviso}</Aviso>
        </div>
      )}

      {dados === null ? (
        <EsqueletoBloco linhas={2} />
      ) : dados.versoes.length === 0 ? (
        <p className="text-sm text-suave">
          {dados.somente_banca ? "Ainda não há versão disponível para a banca." : "Nenhum documento enviado ainda."}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-borda text-sm">
          {dados.versoes.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
              <span className="font-medium">v{v.versao}</span>
              <Selo cor={COR_FINALIDADE[v.finalidade]}>{NOME_FINALIDADE[v.finalidade]}</Selo>
              <a
                href={`/api/v1/tccs/${tccId}/documentos/${v.id}/arquivo`}
                className="min-w-0 font-medium break-all text-azul-forte hover:underline"
              >
                {v.nome_arquivo}
              </a>
              <span className="text-suave">
                {tamanho(v.tamanho_bytes)} · {v.autor.nome} · {dataHora(v.enviado_em)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {dados?.pode_enviar && (
        <div className="mt-4 flex flex-col gap-3 border-t border-borda pt-4 sm:flex-row sm:items-end">
          <Campo rotulo="Finalidade" obrigatorio erro={erroFinalidade} className="sm:w-48">
            <Selecao
              value={finalidade}
              onChange={(e) => {
                setFinalidade(e.target.value as Finalidade | "");
                setErroFinalidade("");
              }}
            >
              <option value="">Escolha…</option>
              <option value="PRELIMINAR">Preliminar</option>
              <option value="BANCA">Para banca</option>
              <option value="FINAL">Versão final</option>
            </Selecao>
          </Campo>
          <Campo rotulo="Arquivo" obrigatorio dica="PDF de até 20 MB" erro={erroArquivo} className="flex-1">
            <input
              key={chaveArquivo}
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => escolher(e.target.files?.[0] ?? null)}
              className="max-w-full text-sm file:mr-3 file:rounded-full file:border file:border-borda file:bg-superficie file:px-3 file:py-1.5 file:text-azul-forte"
            />
          </Campo>
          <Botao onClick={enviar} carregando={enviando}>
            Enviar documento
          </Botao>
        </div>
      )}
    </section>
  );
}
