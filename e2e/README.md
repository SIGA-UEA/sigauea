# Roteiros de tela (e2e)

Casos de teste que só existem no navegador (campo só leitura, tela de 360 px, "nada é enviado"). A parte de cada
CT que a API alcança fica no pytest, em `backend/tests`. Esta pasta tem o próprio `package.json` para não mexer
nas dependências do sistema.

## Roteiros

| Arquivo | CTs |
|---|---|
| `cts_perfil.mjs` | CT-01.09-06, 09, 10, 14, 15 e 17; CT-01.10-09 e 19 (SCRUM-29 e SCRUM-30) |
| `rnf04_safari.mjs` | RNF04 · responsividade no Safari móvel (Sprint 6): cadastro, análise, documentos, notas da banca e telas de consulta em 360 e 768 px |

## Como rodar

1. Suba o sistema com o banco de demonstração:
   - em `backend`: `python -m app.seed --demo` (banco novo) e `uvicorn app.main:app --port 8000`;
   - na raiz, em outro terminal: `npm run build` e `npm run start` (tela em http://localhost:3000).
2. Na primeira vez, dentro de `e2e`: `npm install` e `npx playwright install chromium`.
3. Dentro de `e2e`: `npm run cts-perfil`.

Cada checagem sai numa linha (`OK` ou `FALHOU`); os prints ficam em `e2e/evidencias/` (fora do Git) e o código de
saída é 1 se alguma falhar. Para outra URL: `SIGA_URL=https://... npm run cts-perfil`. Para o motor do Safari,
troque `chromium` por `webkit` no import e rode `npx playwright install webkit`.

## RNF04 · responsividade no Safari (`rnf04_safari.mjs`)

Roda no **WebKit, o motor do Safari, com emulação de celular** (perfil do iPhone em 360 px e do iPad em 768 px).
Não é um Safari de verdade num aparelho: o resultado vale para o motor de renderização, e é assim que deve
constar no relatório.

- Em 360 px faz de verdade: o envio do cadastro do TCC (passos 1 a 3 e a confirmação), a aprovação pela
  coordenação e o envio de um PDF em "Documentos e versões".
- Em 360 e 768 px abre: login, cadastro, análise, documentos, "Minha avaliação" da banca e as telas de consulta
  (Meu TCC, TCCs, agenda, turmas, orientações, indicadores, usuários).
- Em cada tela confere o título, a ausência de rolagem horizontal e que o botão principal cabe na largura.

O TCC, a banca e a defesa que o `--demo` não tem são criados pela API no começo. Use um banco de demonstração
**novo** para a rodada completa; rodar de novo no mesmo banco reaproveita o TCC e pula o que já foi feito.

1. Suba o sistema como no passo 1 acima.
2. Na primeira vez, dentro de `e2e`: `npm install` e `npx playwright install webkit`.
3. Dentro de `e2e`: `npm run rnf04`.

Os prints ficam em `e2e/evidencias/rnf04/webkit/`. Para comparar com o Chrome: `MOTOR=chromium npm run rnf04`
(no PowerShell: `$env:MOTOR="chromium"; npm run rnf04`).
