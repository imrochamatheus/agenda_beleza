# D-053: registro do desenvolvedor

Data: 29/12/2026. T-1 a T-6 do `design.md`, em sequência. Sem commit.

## Entregue
- **T-1:** tokens `--cor-inicio-*`, `siteConfig.inicio`, contraste das duas paletas; a regra "sem rosa" ignora só os tokens novos.
- **T-2:** Outfit 6.0.0 com a OFL em `src/app/_fontes/`, `(inicio)/fonte.ts`.
- **T-3:** `src/app/(inicio)/`: `page.tsx`, `Marca`, `Ilustracoes`, `Duvidas`, `inicio.module.css`. `/` sai `○` no build.
- **T-4:** `page.test.tsx`, `fonte.test.ts`, `varredura.test.ts` (cada regra com um caso recusado), `conformidade.test.ts`.
- **T-5:** `landing.spec.ts` reescrito, `landing-sem-js.spec.ts` novo, `smoke.spec.ts`.
- **T-6:** README, `CLAUDE.md` e capturas em `/tmp/d053/` (temporárias).

## Verificação
| Comando | Resultado |
|---|---|
| `npx vitest run --project unit` nos arquivos tocados | passou |
| `tests/integration/integracoes/documentacao.test.ts` | passou (17) |
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram |
| E2E `smoke`, `landing`, `landing-sem-js`, `a11y-base`, `cadastro` (`E2E_PORT=3210`) | 47 passaram |

Não rodados nesta etapa (ficam com o tester): suíte completa, cobertura e E2E completo.

O navegador da máquina é a revisão 1243, e o Playwright do projeto pede a 1255. Os E2E rodaram com `PLAYWRIGHT_BROWSERS_PATH=/tmp/d053-browsers`, que aponta para a 1243.

## Desvios do desenho
- **Equipe em 768 px:** com o bloco de 13rem ao lado, o texto ficava espremido e partia palavras. O bloco agora vai para cima do texto quando os dois não cabem; em 1280 px continua ao lado.
- **Hora da agenda:** 0,8125rem, e não 0,875rem, porque "09:00" encostava no bloco no celular.
- **"Como começar" e "Um plano só":** 4rem entre as duas no celular, e não 2rem.

## Riscos
- Em 320 e 375 px o nome "Agenda Beleza" ocupa duas linhas no cabeçalho, que mantém 80 px de altura. Rever em `Marca` quando houver nome.
- Os riscos da §6 do `design.md` continuam valendo.
