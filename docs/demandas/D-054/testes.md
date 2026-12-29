# D-054 (tela inicial do painel): validação do tester

## Rodada 1 — veredito: **APROVADO**

Ambiente: commit `14d327e`, Node 24.24.0, PostgreSQL 16 local, adaptadores simulados, Chromium 1243 por config temporária (já apagada).

### Execuções

| Comando | Resultado |
|---|---|
| `npm run lint` · `npm run typecheck` | passaram (repetidos após o teste novo: lint da pasta e typecheck completo) |
| `next build` | passou |
| `npx vitest run --project unit` | 319 arquivos, 3738 testes, 0 falhas |
| Integração `painel politica agenda auth jornadas assinatura` | 65 arquivos, 1004 testes, 0 falhas |
| `tests/integration/painel/tester-d054.test.ts` (novo) | 12 testes, 0 falhas |
| D-054 (unidade e integração) em `TZ=UTC` e `TZ=America/Sao_Paulo` | 116 testes em cada, 0 falhas |
| E2E completo (banco `_e2e` preparado) | **423 passaram, 0 falhas** (2,4 min) |

Não reexecutado, por instrução do líder: suíte completa e cobertura. Os 99,06% são a medição do desenvolvedor; nenhum código de
produção mudou depois. As 5 falhas por data fixa (D-053) e a oscilação de `db/planos-itens` Q8 ficaram fora do meu recorte.

### Critérios de aceitação

| CA | Estado | Evidência |
|---|---|---|
| 1 a 6 | passou | `painel/leitura` (sequência com dados reais e causas), `passos.test`, `montagem.test`, `painel/pagina` |
| 7 | passou | `tester-d054`: nos 9 estados e na cancelada vencida, a frase do painel foi comparada com a página pública renderizada |
| 8 a 10 | passou | `montagem.test` (6 status; 8, 9 e 12 itens; truncada; precedência e encaixe em dia fechado) |
| 11 | passou | `painel/leitura` (Manaus e Noronha); no servidor real, às 01:42 UTC de 29/12, a tela mostrou 28/12 |
| 12 | passou | `painel/pagina`; `tester-d054` com o documento inteiro, cabeçalho e menu incluídos |
| 13, 14 | passou | `painel/pagina`, `painel/leitura` |
| 15 | passou | `painel/pagina`; servidor real: a gestora do salão B não recebe nada do Studio Aurora |
| 16, 17 | passou | `painel/pagina`; nenhum telefone no HTML nem no payload RSC do servidor real |
| 18 | passou | `painel/pagina`, `endereco.test`; servidor real com `X-Forwarded-Host` falso: ignorado |
| 19 | passou | E2E `painel-inicio`, `-sem-js` e `-banco`; `CopiarLink.test` |
| 20 | passou | `painel/leitura` (11 e 8); servidor real: 20 instruções por GET do gestor e 17 do profissional, com **uma** leitura do estado |
| 21 | passou | `painel/leitura` (cada leitura falhando), `painel/pagina`; o log traz só leitura, salão e tipo do erro |
| 22 | passou | E2E: axe nas 20 vistas; 375, 768 e 1280 px; Tab e foco. Sondagem extra em 320 px sem rolagem horizontal |
| 23 | passou | `painel/pagina` (impressão do salão); log do PostgreSQL: 0 escrita nos três GETs de `/painel` |
| 24 | passou | `auth`, `jornadas` e `politica` verdes e sem nenhuma alteração no diff |

### Critérios visuais

| V | Estado | Evidência |
|---|---|---|
| 1 a 15 e 17 | passou | `e2e/painel-inicio.spec.ts`; V-11 também em `painel-inicio-sem-js`; capturas revisadas |
| 15 (tokens) | passou | `components/agenda/css.test.ts` cobre `Inicio.module.css`; `globals.css` fora do diff |
| 16 | passou | HTML fixado em `RoteiroDoDia.test`; testes antigos sem alteração |

Regressão: `AvisoDoPlano` (`politica`, `aviso-plano*`), `LinkBotao` (`assinatura*`) e `RoteiroDoDia` (agenda, confirmação pública e
vitrine) passaram na integração e no E2E completo.

### Defeitos

Nenhum aberto.

### Observações, sem defeito

- O payload RSC do Next devolve a query que o próprio visitante digitou em `/painel?…`. Sem a query, nenhum dado de outro salão aparece.
- No E2E com banco, o dia estava vazio no horário da execução. A lista com dados foi verificada na integração, na vitrine e nas capturas.
- Tempo das duas consultas novas em volume: não medi; vale o número do `design.md`.
- V-1, V-2 e contraste devem ser medidos de novo quando a D-053 (marca) for unida.
