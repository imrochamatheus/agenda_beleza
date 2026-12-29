# D-057 — E-mail da cliente na reserva: desenvolvimento

T-0 (migração, schema, drift e `cliente-email.test.ts`) foi feita pelo DBA; o SQL não foi alterado.

## 1. Tarefas concluídas e arquivos

| Tarefa | Arquivos principais |
|---|---|
| T-1 normalizador único | `src/lib/email.ts` (novo) e quem tinha cópia do esquema: `src/server/auth/**`, `admin/saloes-validacao.ts`, `convites/servico.ts`, `profissionais/{servico,validacao}.ts` |
| T-2 servidor | `src/server/clientes/{tipos,validacao,servico}.ts`, `src/server/repos/{cliente,tipos}.ts`, `src/server/reservas/{tipos,validacao,criar-reserva,reserva-equipe}.ts`, `src/server/reserva-publica/{tipos,servico}.ts` |
| T-3 telas | `src/app/(publico)/[slug]/{estado,formulario,acoes}.ts` e `FormularioDados.tsx`; `src/app/painel/agenda/nova/{estado.ts,FormularioReservaManual.tsx}`; `src/app/painel/clientes/{estado,acoes}.ts`, `FormularioCliente.tsx`, `[id]/page.tsx`; vitrines `src/app/dev/{reserva,reserva-nova,clientes}` |
| T-4 Termos | `src/config/termos.ts` (`2026-12-30-provisorio`), `termos-documentos.ts`, hash novo em `termos.test.ts` (entradas antigas intactas) |
| T-5 seed e E2E | `prisma/seed.ts`, `prisma/seed/dados.ts`, `e2e/suporte/{publico,fixtures}.ts` e os specs da seção 3 |
| T-6 documentação | `README.md`, `PLAN.md`, `docs/GUIA_TESTES_LOCAIS.md`, `CLAUDE.md` |

A página inicial (`src/app/(inicio)/**`) e a cota por telefone não foram tocadas.

## 2. Comandos e resultados

Ambiente: Node 24, PostgreSQL 16, Chromium 1243 já instalado.

| Comando | Resultado |
|---|---|
| `npm run typecheck`, `npm run lint` | limpos |
| `npm run build` | ok |
| `npm run test:coverage` | 7471 passaram, **1 falhou** (Q8, abaixo); por isso o comando sai com 1 |
| `npx vitest run --coverage --coverage.reportOnFailure` | mesmo resultado; linhas **99,03%** |
| E2E completo | **419 de 419** |
| `clientes/concorrencia.test.ts` 10 vezes (CA-11) | 10 de 10 |

- **Q8 de `tests/integration/db/planos-itens.test.ts`:** a mesma falha ocorre no commit base (`d634b0c`), sem a D-057, neste ambiente com PostgreSQL 16. Não foi alterado.
- **E2E:** `npm run test:e2e` compilou e preparou o banco, mas não achou o navegador (o Playwright 1.65.1 procura a revisão 1255; aqui só há a 1243). A suíte rodou então com uma configuração local, já apagada, que só apontava o executável. Numa primeira rodada parcial, uma asserção nova citava o texto errado da mensagem; foi corrigida no teste antes da rodada completa.

## 3. Testes por CA

| CA | Testes |
|---|---|
| 1, 2, 3, 6, 8, 12 | `tests/integration/reserva-publica/email.test.ts`; CA-1 também em `e2e/publico-reserva.spec.ts` |
| 4 | `e2e/publico-reserva.spec.ts` (banco, sem JS) e `reserva-publica-sem-js.spec.ts` |
| 5 | `reserva-publica/acao.test.ts`; `e2e/publico-conflito-captcha.spec.ts` (com e sem JS, URL sem e-mail) |
| 7 | `e2e/reserva-publica.spec.ts` (axe, 375×812, foco, erro associado) e `publico-reserva-teclado.spec.ts` |
| 8, 9, 10, 15, 16, 17, 20, 22 | `tests/integration/clientes/email.test.ts` |
| 11 | `tests/integration/clientes/concorrencia.test.ts` |
| 13, 14 | `tests/integration/reservas/equipe/email.test.ts`; `e2e/reserva-nova*.spec.ts` |
| 18, 23 | `tests/integration/clientes/email-privacidade.test.ts` |
| 19 | `e2e/clientes*.spec.ts`, `e2e/reserva-nova*.spec.ts` |
| 21 | `tests/integration/db/cliente-email.test.ts` (DBA) |
| 24 | `tests/integration/db/migracao-cliente-email.test.ts` |
| 25 | `src/config/termos.test.ts`, `e2e/termos-privacidade.spec.ts` |
| 26 | `tests/integration/seed/seed.test.ts` |

SQL de teste que anonimiza a cliente passou a incluir `email = NULL`, como pede o CHECK. Nenhum CHECK, limiar ou exclusão de cobertura mudou.

## 4. Desvios do desenho

1. Os limites usados nos componentes ficam em `LIMITES_CLIENTE` (`emailMax`, `emailEco`), porque importar `src/lib/email.ts` levaria o zod ao navegador. Um teste prende 254 a `EMAIL_MAX`.
2. O eco do e-mail na edição também é cortado em 320; o limite geral de 200 truncaria um endereço válido.
3. Os testes novos ficam em arquivos `email*.test.ts` próprios, em vez de espalhados pelos arquivos citados no desenho.
4. O CA-24 usa a reversão documentada pelo DBA e reaplica a migração com `migrate deploy`, sem pasta de migrações antigas.
5. O e-mail do seed sai de uma função só (`emailDemo(chave)`); `salao-a`, `salao-b` e o complemento do E2E não mudaram.

## 5. Riscos e pendências

- **P-1/R-4:** `src/app/(inicio)/Duvidas.tsx` ainda diz "informa nome e celular", e `e2e/landing*.spec.ts` conferem esse texto. Fica para a demanda da página inicial.
- R-1 e R-3 seguem aceitos, como no desenho.
- Q8 (seção 2) segue falhando em PostgreSQL 16.
