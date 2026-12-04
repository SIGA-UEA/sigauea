// Roteiro de tela dos CTs das fichas SCRUM-29 (RBN01.09) e SCRUM-30 (RBN01.10) que a API não alcança
// (Documento de Histórias v2.5). O que dá para conferir pela API está em
// backend/tests/test_perfil_cts_rbn0109_0110.py.
//
//   CT-01.09-06  tela de 360 px (e 768 px) sem rolagem horizontal (RNF04)
//   CT-01.09-09  imagem acima de 5 MB: mensagem e nada é enviado (parte de tela)
//   CT-01.09-10  GIF: mensagem e nada é enviado (parte de tela)
//   CT-01.09-14  a opção de excluir a conta não existe
//   CT-01.09-15  nome, e-mail, matrícula e curso só para leitura, com o texto da coordenação
//   CT-01.09-17  sem login, /perfil vai para /entrar (parte de tela)
//   CT-01.10-09  curso em "Escolha…": mensagem em vermelho e nada é enviado
//   CT-01.10-19  tela de 360 px (e 768 px) sem rolagem horizontal (RNF04)
//
// Pré-condição: o sistema rodando com o banco de demonstração (python -m app.seed --demo), a API em
// http://localhost:8000 e a tela em http://localhost:3000 (ou SIGA_URL). Saída: uma linha por checagem,
// os prints em e2e/evidencias/ e código de saída 1 se alguma checagem falhar.

import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.env.SIGA_URL ?? "http://localhost:3000";
const SENHA = "Siga@2026";
const PASTA = fileURLToPath(new URL("./evidencias/", import.meta.url));
mkdirSync(PASTA, { recursive: true });

const resultados = [];
function registrar(ct, checagem, ok, detalhe = "") {
  resultados.push({ ct, checagem, ok });
  console.log(`${ok ? "OK     " : "FALHOU "} ${ct}  ${checagem}${detalhe ? `  (${detalhe})` : ""}`);
}
const print = (pagina, nome) => pagina.screenshot({ path: `${PASTA}${nome}.png`, fullPage: true });

const navegador = await chromium.launch();

async function entrar(email, largura = 1280) {
  const contexto = await navegador.newContext({ viewport: { width: largura, height: 800 } });
  const r = await contexto.request.post(`${BASE}/api/v1/auth/login`, { data: { email, senha: SENHA } });
  if (!r.ok()) throw new Error(`Login de ${email} falhou (${r.status()}). O banco é o de demonstração?`);
  const pagina = await contexto.newPage();
  await pagina.goto(`${BASE}/perfil`);
  await pagina.getByRole("heading", { name: "Meu perfil" }).waitFor();
  await pagina.waitForLoadState("networkidle");
  return { contexto, pagina };
}

// Conta os PUT /usuarios/me e /usuarios/me/foto que a tela manda (para "nada é enviado").
function contarEnvios(pagina) {
  const envios = [];
  pagina.on("request", (req) => {
    if (req.method() === "PUT" && /\/api\/v1\/usuarios\/me(\/foto)?$/.test(req.url())) envios.push(req.url());
  });
  return envios;
}

const semRolagemHorizontal = (pagina) =>
  pagina.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// ---------------------------------------------------------------- RBN01.09 · aluno

for (const largura of [360, 768]) {
  const { contexto, pagina } = await entrar("aluno@exemplo.com", largura);
  registrar("CT-01.09-06", `perfil do aluno em ${largura} px sem rolagem horizontal`, await semRolagemHorizontal(pagina));
  await print(pagina, `CT-01.09-06_aluno_${largura}`);
  await contexto.close();
}

{
  const { contexto, pagina } = await entrar("aluno@exemplo.com");
  const envios = contarEnvios(pagina);

  // CT-01.09-15: identificação só para leitura, com o texto da coordenação
  const identificacao = pagina.locator("section", { has: pagina.getByRole("heading", { name: "Identificação" }) });
  const rotulos = await identificacao.locator("dt").allTextContents();
  const campos = await identificacao.locator("input, select, textarea").count();
  registrar("CT-01.09-15", "nome, e-mail, matrícula e curso aparecem como texto, sem campo editável",
    ["Nome", "E-mail", "Matrícula", "Curso"].every((r) => rotulos.includes(r)) && campos === 0, rotulos.join(", "));
  registrar("CT-01.09-15", "texto da coordenação",
    await identificacao.getByText("Estes dados vêm do cadastro da coordenação.").isVisible());

  // CT-01.09-14: nenhuma opção de excluir a conta, nas duas abas
  let excluir = await pagina.getByText(/excluir|apagar conta|encerrar conta/i).count();
  await pagina.getByRole("tab", { name: "Senha" }).click();
  excluir += await pagina.getByText(/excluir|apagar conta|encerrar conta/i).count();
  registrar("CT-01.09-14", "não existe opção de excluir a conta (abas Perfil e Senha)", excluir === 0);
  await pagina.getByRole("tab", { name: "Perfil" }).click();
  await print(pagina, "CT-01.09-14_15_aluno");

  // CT-01.09-09 e CT-01.09-10: a tela barra o arquivo antes de enviar
  const seletor = pagina.locator('input[type="file"]');
  await seletor.setInputFiles({ name: "grande.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  const grande = await pagina.getByText("A imagem passa de 5 MB. Escolha uma menor.").isVisible();
  registrar("CT-01.09-09", "imagem acima de 5 MB: mensagem e nada é enviado", grande && envios.length === 0);
  await print(pagina, "CT-01.09-09_aluno");

  await seletor.setInputFiles({ name: "animacao.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  const gif = await pagina.getByText("Escolha uma imagem JPG, PNG ou WebP.").isVisible();
  registrar("CT-01.09-10", "GIF: mensagem e nada é enviado", gif && envios.length === 0);
  await print(pagina, "CT-01.09-10_aluno");
  await contexto.close();
}

{
  // CT-01.09-17: sem login, /perfil leva a /entrar
  const contexto = await navegador.newContext();
  const pagina = await contexto.newPage();
  await pagina.goto(`${BASE}/perfil`);
  registrar("CT-01.09-17", "sem login, /perfil vai para /entrar", new URL(pagina.url()).pathname === "/entrar", pagina.url());
  await print(pagina, "CT-01.09-17_sem_login");
  await contexto.close();
}

// ---------------------------------------------------------------- RBN01.10 · docente

for (const largura of [360, 768]) {
  const { contexto, pagina } = await entrar("orientador@exemplo.com", largura);
  registrar("CT-01.10-19", `perfil do orientador em ${largura} px sem rolagem horizontal`, await semRolagemHorizontal(pagina));
  await print(pagina, `CT-01.10-19_orientador_${largura}`);
  await contexto.close();
}

{
  // CT-01.10-09: curso em "Escolha…" não deixa salvar
  const { contexto, pagina } = await entrar("orientador@exemplo.com");
  const envios = contarEnvios(pagina);
  await pagina.getByLabel("Curso").selectOption("");
  await pagina.getByRole("button", { name: "Salvar alterações" }).click();
  const mensagem = pagina.getByText("Escolha o curso.");
  await mensagem.waitFor({ timeout: 3000 }).catch(() => {});
  registrar("CT-01.10-09", "curso em \"Escolha…\": mensagem e nada é enviado",
    (await mensagem.isVisible()) && envios.length === 0, "a tela diz \"Escolha o curso.\"; a ficha, \"Escolha um curso\"");
  await print(pagina, "CT-01.10-09_orientador");
  await contexto.close();
}

await navegador.close();

const falhas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - falhas.length} de ${resultados.length} checagens OK. Prints em e2e/evidencias/.`);
process.exit(falhas.length ? 1 : 0);
