# Roteiros de tela (e2e)

Casos de teste que só existem no navegador (campo só leitura, tela de 360 px, "nada é enviado"). A parte de cada
CT que a API alcança fica no pytest, em `backend/tests`. Esta pasta tem o próprio `package.json` para não mexer
nas dependências do sistema.

## Roteiros

| Arquivo | CTs |
|---|---|
| `cts_perfil.mjs` | CT-01.09-06, 09, 10, 14, 15 e 17; CT-01.10-09 e 19 (SCRUM-29 e SCRUM-30) |

## Como rodar

1. Suba o sistema com o banco de demonstração:
   - em `backend`: `python -m app.seed --demo` (banco novo) e `uvicorn app.main:app --port 8000`;
   - na raiz, em outro terminal: `npm run build` e `npm run start` (tela em http://localhost:3000).
2. Na primeira vez, dentro de `e2e`: `npm install` e `npx playwright install chromium`.
3. Dentro de `e2e`: `npm run cts-perfil`.

Cada checagem sai numa linha (`OK` ou `FALHOU`); os prints ficam em `e2e/evidencias/` (fora do Git) e o código de
saída é 1 se alguma falhar. Para outra URL: `SIGA_URL=https://... npm run cts-perfil`. Para o motor do Safari,
troque `chromium` por `webkit` no import e rode `npx playwright install webkit`.
