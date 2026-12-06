// RNF04 · responsividade no Safari móvel (Sprint 6). Roteiro de tela no WebKit, o motor do Safari, com emulação de
// celular (iPhone, 360 px) e de tablet (iPad, 768 px). Não é um Safari de verdade: o resultado vale para o motor de
// renderização, e o relatório deve dizer "WebKit com emulação de celular".
//
// O RNF04 pede as operações críticas sem perda de função e sem rolagem horizontal em 360 e 768 px. O roteiro:
//   - faz de verdade, em 360 px: o envio do cadastro do TCC (passos 1 a 3 e a confirmação), a aprovação pela
//     coordenação e o envio de um PDF em "Documentos e versões";
//   - abre em 360 e 768 px: login, cadastro, análise, documentos, lançamento de notas da banca e as telas de consulta
//     (Meu TCC, TCCs, agenda, turmas, orientações, indicadores, usuários);
//   - em cada tela confere o título, a ausência de rolagem horizontal e que o botão principal cabe na largura.
//
// A página do TCC é dividida em abas (IHC-01): o roteiro abre a aba certa pelo endereço (?aba=documentos,
// ?aba=avaliacao), o que também funciona na versão sem abas, que ignora o parâmetro.
//
// Pré-condição: banco de demonstração NOVO (python -m app.seed --demo), API em :8000 e tela em http://localhost:3000
// (ou SIGA_URL). Os dados que faltam no --demo (TCC, banca e defesa) são criados pela API no começo; rodar de novo
// no mesmo banco reaproveita o TCC já criado. Para rodar no Chrome em vez do WebKit: MOTOR=chromium.
// Saída: uma linha por checagem, os prints em e2e/evidencias/rnf04/ e código de saída 1 se alguma falhar.

import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, devices, request, webkit } from "playwright";

const BASE = process.env.SIGA_URL ?? "http://localhost:3000";
const MOTOR = process.env.MOTOR === "chromium" ? "chromium" : "webkit";
const SENHA = "Siga@2026";
const PASTA = fileURLToPath(new URL(`./evidencias/rnf04/${MOTOR}/`, import.meta.url));
mkdirSync(PASTA, { recursive: true });

const CONTAS = {
  aluno: "aluno@exemplo.com",
  orientador: "orientador@exemplo.com",
  coordenador: "coordenador@exemplo.com",
  professor: "professor@exemplo.com",
  banca: "banca@exemplo.com",
};
const TELAS = [
  { nome: "360", largura: 360, altura: 740, aparelho: devices["iPhone 13"] },
  { nome: "768", largura: 768, altura: 1024, aparelho: devices["iPad Mini"] },
];
const PDF = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n");

const resultados = [];
function registrar(tela, checagem, ok, detalhe = "") {
  resultados.push({ tela, checagem, ok });
  console.log(`${ok ? "OK     " : "FALHOU "} ${tela.padStart(3)} px  ${checagem}${detalhe ? `  (${detalhe})` : ""}`);
}

const navegador = await (MOTOR === "chromium" ? chromium : webkit).launch();
console.log(`Motor: ${MOTOR} (${MOTOR === "webkit" ? "motor do Safari" : "motor do Chrome"}), com emulação de celular\n`);

// ---------------------------------------------------------------- apoio

async function apiDe(conta) {
  const api = await request.newContext({ baseURL: BASE });
  const r = await api.post("/api/v1/auth/login", { data: { email: CONTAS[conta], senha: SENHA } });
  if (!r.ok()) throw new Error(`Login de ${CONTAS[conta]} falhou (${r.status()}). O banco é o de demonstração?`);
  return api;
}

async function corpo(resposta, oQue) {
  if (!resposta.ok()) throw new Error(`${oQue}: HTTP ${resposta.status()} ${await resposta.text()}`);
  return resposta.json();
}

async function abrir(conta, tela, caminho) {
  const contexto = await navegador.newContext({
    ...tela.aparelho,
    viewport: { width: tela.largura, height: tela.altura },
  });
  if (conta) {
    const r = await contexto.request.post(`${BASE}/api/v1/auth/login`, { data: { email: CONTAS[conta], senha: SENHA } });
    if (!r.ok()) throw new Error(`Login de ${CONTAS[conta]} falhou (${r.status()}).`);
  }
  const pagina = await contexto.newPage();
  await pagina.goto(`${BASE}${caminho}`);
  await pagina.waitForLoadState("networkidle");
  return { contexto, pagina };
}

const semRolagemHorizontal = (pagina) =>
  pagina.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function cabeNaLargura(pagina, alvo, largura) {
  const caixa = await alvo.boundingBox();
  return Boolean(caixa) && caixa.x >= -1 && caixa.x + caixa.width <= largura + 1;
}

// Confere uma tela: o título visível, sem rolagem horizontal e o botão principal (se houver) dentro da largura.
async function conferir(pagina, tela, nome, arquivo, { titulo, botao } = {}) {
  let ok = true;
  const detalhes = [];
  if (titulo) {
    const visivel = await titulo.first().isVisible().catch(() => false);
    if (!visivel) detalhes.push("título não apareceu");
    ok &&= visivel;
  }
  const semRolagem = await semRolagemHorizontal(pagina);
  if (!semRolagem) detalhes.push("tem rolagem horizontal");
  ok &&= semRolagem;
  if (botao) {
    const alvo = botao.first();
    const cabe = (await alvo.isVisible().catch(() => false)) && (await cabeNaLargura(pagina, alvo, tela.largura));
    if (!cabe) detalhes.push("botão principal fora da tela ou sumiu");
    ok &&= cabe;
  }
  registrar(tela.nome, nome, ok, detalhes.join("; "));
  await pagina.screenshot({ path: `${PASTA}${tela.nome}_${arquivo}.png`, fullPage: true });
  return ok;
}

async function emCadaTela(conta, caminho, nome, arquivo, alvos) {
  for (const tela of TELAS) {
    const { contexto, pagina } = await abrir(conta, tela, caminho);
    await conferir(pagina, tela, nome, arquivo, alvos(pagina));
    await contexto.close();
  }
}

// ---------------------------------------------------------------- dados que o --demo não tem

const apiAluno = await apiDe("aluno");
const apiOrientador = await apiDe("orientador");
const apiCoord = await apiDe("coordenador");

const docentes = await corpo(await apiCoord.get("/api/v1/docentes"), "Listar docentes");
const idDe = (conta) => docentes.find((d) => d.email === CONTAS[conta])?.id;
let formulario = await corpo(await apiAluno.get("/api/v1/tccs/formulario"), "Abrir o formulário do TCC");

// Login (antes de qualquer conta entrar)
await emCadaTela(null, "/entrar", "Login", "01_login", (p) => ({
  titulo: p.getByRole("button", { name: "Entrar" }),
  botao: p.getByRole("button", { name: "Entrar" }),
}));

// Cadastro do TCC, passo 1 em branco (só quando o banco ainda não tem o TCC da aluna)
if (!formulario.tcc) {
  await emCadaTela("aluno", "/tccs/cadastro", "Cadastro do TCC · passo 1 em branco", "02_cadastro_passo1", (p) => ({
    titulo: p.getByRole("heading", { name: "Cadastro de TCC" }),
    botao: p.getByRole("button", { name: "Continuar" }),
  }));
  const r = await apiAluno.post("/api/v1/tccs", {
    data: {
      titulo: "Visão computacional para contagem de veículos",
      resumo: "Contagem automática de veículos em vias urbanas com redes neurais.",
      palavras_chave: ["visão computacional", "trânsito"],
      area_id: formulario.areas[0].id,
      modalidade: "MONOGRAFIA",
      orientador_id: idDe("orientador"),
    },
  });
  await corpo(r, "Criar o rascunho do TCC");
  formulario = await corpo(await apiAluno.get("/api/v1/tccs/formulario"), "Abrir o formulário do TCC");
}
const tccId = formulario.tcc.id;
for (const pendente of await corpo(await apiOrientador.get("/api/v1/orientacoes?status=PENDENTE"), "Orientações")) {
  if (pendente.tcc.id === tccId) {
    await apiOrientador.post(`/api/v1/orientacoes/${pendente.id}/resposta`, { data: { decisao: "ACEITAR" } });
  }
}
const situacao = async () => (await corpo(await apiAluno.get(`/api/v1/tccs/${tccId}`), "Consultar o TCC")).situacao;

// ---------------------------------------------------------------- 1. cadastro do TCC (operação crítica)

if ((await situacao()) === "RASCUNHO") {
  // Em 360 px a aluna percorre os 3 passos e envia de verdade
  const tela = TELAS[0];
  const { contexto, pagina } = await abrir("aluno", tela, "/tccs/cadastro");
  // O "Continuar" salva o rascunho antes de trocar de passo, então espera o título do passo seguinte
  const PASSOS = ["1. Trabalho", "2. Orientação", "3. Revisar e enviar"];
  let ok = true;
  for (let passo = 1; passo <= 2; passo++) {
    ok &&= await conferir(pagina, tela, `Cadastro do TCC · passo ${passo}`, `03_cadastro_passo${passo}`, {
      titulo: pagina.getByRole("heading", { name: PASSOS[passo - 1] }),
      botao: pagina.getByRole("button", { name: "Continuar" }),
    });
    await pagina.getByRole("button", { name: "Continuar" }).click();
    await pagina.getByRole("heading", { name: PASSOS[passo] }).waitFor({ timeout: 15000 }).catch(() => {});
  }
  ok &&= await conferir(pagina, tela, "Cadastro do TCC · passo 3 (revisar e enviar)", "03_cadastro_passo3_revisar", {
    titulo: pagina.getByRole("heading", { name: PASSOS[2] }),
    botao: pagina.getByRole("button", { name: "Enviar para análise" }),
  });
  await pagina.getByRole("button", { name: "Enviar para análise" }).click();
  const janela = pagina.getByRole("dialog");
  await janela.getByRole("button", { name: "Enviar para análise" }).click();
  const enviado = pagina.getByRole("heading", { name: "Cadastro enviado para análise" });
  await enviado.waitFor({ timeout: 15000 }).catch(() => {});
  await conferir(pagina, tela, "Cadastro do TCC · enviado pela tela (protocolo gerado)", "03_cadastro_enviado", {
    titulo: enviado,
  });
  await contexto.close();
  if ((await situacao()) === "RASCUNHO") {
    registrar(tela.nome, "Cadastro do TCC · a tela não enviou; enviando pela API para seguir o roteiro", false);
    await corpo(await apiAluno.post(`/api/v1/tccs/${tccId}/submissao`), "Enviar o cadastro pela API");
  }
}
// Em 768 px, a tela do cadastro já enviado
await emCadaTela("aluno", "/tccs/cadastro", "Cadastro do TCC · tela depois do envio", "04_cadastro_depois", (p) => ({
  titulo: p.getByRole("heading", { name: /Cadastro/ }),
}));

// Abre o cadastro na fila da coordenação e espera os botões de decisão aparecerem
async function abrirCadastroNaFila(pagina) {
  const aprovar = pagina.getByRole("button", { name: "Aprovar cadastro" });
  if (!(await aprovar.isVisible().catch(() => false))) {
    await pagina.getByText(formulario.tcc.titulo).first().click();
  }
  await aprovar.waitFor({ timeout: 15000 }).catch(() => {});
  return aprovar;
}

// ---------------------------------------------------------------- 2. aprovação pela coordenação (operação crítica)

if ((await situacao()) === "EM_ANALISE") {
  // Em 768 px a fila com o cadastro; em 360 px a coordenação aprova de verdade
  const tablet = TELAS[1];
  {
    const { contexto, pagina } = await abrir("coordenador", tablet, "/analise");
    await conferir(pagina, tablet, "Análise de cadastros · fila", "05_analise_fila", {
      titulo: pagina.getByRole("heading", { name: "Análise de cadastros" }),
      botao: pagina.getByText(formulario.tcc.titulo),
    });
    await conferir(pagina, tablet, "Análise de cadastros · cadastro aberto", "05_analise_cadastro", {
      titulo: pagina.getByRole("heading", { name: "Análise de cadastros" }),
      botao: await abrirCadastroNaFila(pagina),
    });
    await contexto.close();
  }
  const tela = TELAS[0];
  const { contexto, pagina } = await abrir("coordenador", tela, "/analise");
  const aprovar = await abrirCadastroNaFila(pagina);
  await conferir(pagina, tela, "Análise de cadastros · cadastro aberto", "05_analise_cadastro", {
    titulo: pagina.getByRole("heading", { name: "Análise de cadastros" }),
    botao: aprovar,
  });
  await aprovar.click();
  const janela = pagina.getByRole("dialog");
  await conferir(pagina, tela, "Análise de cadastros · janela de confirmação", "05_analise_confirmar", {
    titulo: janela.getByText("Aprovar este cadastro?"),
    botao: janela.getByRole("button", { name: "Aprovar", exact: true }),
  });
  await janela.getByRole("button", { name: "Aprovar", exact: true }).click();
  await pagina.waitForLoadState("networkidle");
  await pagina.waitForTimeout(1000);
  const aprovado = (await situacao()) === "APROVADO";
  registrar(tela.nome, "Análise de cadastros · aprovado pela tela", aprovado);
  await pagina.screenshot({ path: `${PASTA}${tela.nome}_05_analise_aprovado.png`, fullPage: true });
  await contexto.close();
  if (!aprovado) {
    await corpo(await apiCoord.post(`/api/v1/cadastros/${tccId}/decisao`, {
      data: { resultado: "APROVADO", parecer: "Cadastro conforme." },
    }), "Aprovar pela API");
  }
}

// ---------------------------------------------------------------- 3. documentos e versões (operação crítica)

const versoes = (p) => p.locator("section", { has: p.locator("#titulo-versoes") });
{
  // Em 360 px a aluna envia um PDF de verdade
  const tela = TELAS[0];
  const { contexto, pagina } = await abrir("aluno", tela, `/tccs/${tccId}?aba=documentos`);
  const secao = versoes(pagina);
  await secao.scrollIntoViewIfNeeded().catch(() => {});
  await conferir(pagina, tela, "Documentos e versões · formulário de envio", "06_documentos_envio", {
    titulo: pagina.locator("#titulo-versoes"),
    botao: secao.getByRole("button", { name: "Enviar documento" }),
  });
  await secao.locator("select").selectOption("PRELIMINAR");
  await secao.locator('input[type="file"]').setInputFiles({ name: "tcc-rnf04.pdf", mimeType: "application/pdf", buffer: PDF });
  await secao.getByRole("button", { name: "Enviar documento" }).click();
  const enviado = secao.getByText("tcc-rnf04.pdf");
  await enviado.first().waitFor({ timeout: 15000 }).catch(() => {});
  await conferir(pagina, tela, "Documentos e versões · PDF enviado pela tela", "06_documentos_enviado", {
    titulo: enviado,
  });
  await contexto.close();
}
{
  const tela = TELAS[1];
  const { contexto, pagina } = await abrir("aluno", tela, `/tccs/${tccId}?aba=documentos`);
  await versoes(pagina).scrollIntoViewIfNeeded().catch(() => {});
  await conferir(pagina, tela, "Documentos e versões · lista de versões", "06_documentos_lista", {
    titulo: versoes(pagina).getByText("tcc-rnf04.pdf"),
    botao: versoes(pagina).getByRole("button", { name: "Enviar documento" }),
  });
  await contexto.close();
}

// ---------------------------------------------------------------- 4. lançamento de notas da banca (operação crítica)

const dia = new Date(Date.now() + 7 * 24 * 3600 * 1000).toLocaleDateString("sv-SE"); // AAAA-MM-DD
const agendamento = await apiOrientador.post(`/api/v1/tccs/${tccId}/defesa`, {
  data: {
    formato: "REMOTO",
    data: dia,
    inicio: "14:00",
    fim: "14:20",
    link: "https://meet.exemplo.com/defesa-rnf04",
    banca: [
      { papel: "ORIENTADOR", usuario_id: idDe("orientador") },
      { papel: "AVALIADOR", usuario_id: idDe("professor") },
      { papel: "AVALIADOR", usuario_id: idDe("banca") },
    ],
  },
});
if (!agendamento.ok() && agendamento.status() !== 409) {
  console.log(`Aviso: a defesa não foi agendada (HTTP ${agendamento.status()}): ${await agendamento.text()}`);
}
// O rascunho da avaliação abre desde o agendamento; o envio só vale depois da defesa.
await emCadaTela("banca", `/tccs/${tccId}?aba=avaliacao`, "Lançamento de notas · Minha avaliação", "07_notas", (p) => ({
  titulo: p.getByRole("heading", { name: "Minha avaliação" }),
  botao: p.getByRole("button", { name: "Salvar rascunho" }),
}));
await emCadaTela("orientador", `/tccs/${tccId}`, "Página do TCC · orientadora (banca e defesa)", "08_tcc_orientadora", (p) => ({
  titulo: p.getByRole("heading", { name: formulario.tcc.titulo }),
}));

// ---------------------------------------------------------------- telas de consulta

await emCadaTela("aluno", "/tccs", "Meu TCC", "09_meu_tcc", (p) => ({
  titulo: p.getByRole("heading", { name: "Meu TCC" }),
}));
await emCadaTela("aluno", "/turmas", "Minha turma", "10_minha_turma", (p) => ({
  titulo: p.getByRole("heading", { name: "Minha turma" }),
}));
await emCadaTela("aluno", "/agenda", "Agenda de apresentações", "11_agenda", (p) => ({
  titulo: p.getByRole("heading", { name: "Agenda de apresentações" }),
}));
await emCadaTela("orientador", "/orientacoes", "Orientações", "12_orientacoes", (p) => ({
  titulo: p.getByRole("heading", { name: "Orientações" }),
}));
await emCadaTela("coordenador", "/tccs", "TCCs (coordenação)", "13_tccs", (p) => ({
  titulo: p.getByRole("heading", { name: "TCCs" }),
}));
await emCadaTela("coordenador", "/turmas", "Turmas de TCC", "14_turmas", (p) => ({
  titulo: p.getByRole("heading", { name: "Turmas de TCC" }),
}));
await emCadaTela("coordenador", "/indicadores", "Indicadores", "15_indicadores", (p) => ({
  titulo: p.getByRole("heading", { name: "Indicadores" }),
}));
await emCadaTela("coordenador", "/usuarios", "Usuários e perfis", "16_usuarios", (p) => ({
  titulo: p.getByRole("heading", { name: "Usuários e perfis" }),
}));
await emCadaTela("professor", "/turmas", "Minhas turmas (professor)", "17_minhas_turmas", (p) => ({
  titulo: p.getByRole("heading", { name: "Minhas turmas" }),
}));

// ---------------------------------------------------------------- resumo

await navegador.close();
const falhas = resultados.filter((r) => !r.ok);
console.log(`\n${resultados.length - falhas.length} de ${resultados.length} checagens OK no ${MOTOR}. Prints em ${PASTA}`);
if (falhas.length) {
  console.log("Falharam:");
  for (const f of falhas) console.log(`  ${f.tela} px  ${f.checagem}`);
}
process.exit(falhas.length ? 1 : 0);
