# D-058: Remarcar pelo link (desenvolvedor)

## Feito
T-1 a T-10. Migração e `schema.prisma` são do DBA e não foram alterados.

| CA | Teste principal |
|---|---|
| 1, 2, 5 | `src/server/remarcacao-publica/{token,situacao}.test.ts`, `remarcacao-publica/link.test.ts` |
| 3, 4, 6, 17, 20, 21 | `remarcacao-publica/{pagina,envio,paginas,http}.test.ts`, `e2e/remarcar*.spec.ts` |
| 7, 8, 12, 14, 16 | `reservas/visita/*.test.ts`, `e2e/publico-remarcar.spec.ts` |
| 9, 10, 11 | `disponibilidade/ajuste.test.ts`, `repos/mover-itens.test.ts`, `reservas/visita/remarcar.test.ts` |
| 13, 15 | `reservas/visita/concorrencia.test.ts` (inclui `marcar-status` no destino, item 1 do parecer do DBA) |
| 18 | `remarcacao-publica/aviso.test.ts` (pg-boss real) |
| 19 | `agenda/remarcacao-link.test.ts`, `e2e/agenda.spec.ts`, `e2e/publico-remarcar.spec.ts` |
| 22 | `e2e/remarcar*.spec.ts` (axe, 375 e 1280 px, teclado, sem JavaScript) |

Os caminhos sem pasta inicial ficam em `tests/integration/`.

## Desvios do desenho
- `remarcacao-publica/fila.ts` é novo: `src/server/reservas` não pode importar a fila, então o enfileiramento entra por dependência.
- `Escolha.tsx` separado de `TelaRemarcar.tsx`. A ordem das travas é testada em `concorrencia.test.ts`, sem `travas.test.ts`.
- `lerAviso` usa mais de uma consulta (só no worker).
- O salão `e2e-remarcar` fica em `prisma/seed/complemento-e2e.ts` e `prisma/seed.ts` (só no E2E), junto dos outros, e não em `preparar-banco.ts`. A visita de cada cenário é criada pelo próprio teste.
- R-3 vale também sem JavaScript quando só a cota de envio acaba: o cabeçalho mostra o salão.
- Vitrine: `?nomes=longos` a mais; com `servicos=3`, os passos seguintes só abrem pela URL.
- `next.config.ts` e a fila nova mudaram as listas exatas de `recuperacao-senha-paginas.test.ts` e `worker/{ponta-a-ponta,agendamentos}.test.ts`.

## Comandos
| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram |
| Cobertura (Vitest completo) | 7.489 passaram, 6 falharam; linhas **99,03%** |
| Concorrência ×10 (`reservas/visita/concorrencia.test.ts`) | 10 de 10 |
| Dois fusos (UTC, America/Sao_Paulo) | 43 e 43 passaram |
| E2E `publico-remarcar`, `agenda`, `mensagens-situacao` | 37 de 38 na primeira rodada; a falha era do teste (axe sem JavaScript), corrigida e aprovada na segunda |
| E2E `agenda-sem-js` | passou |
| E2E `remarcar*`, `publico-*`, `reserva-publica*`, `reserva-acoes*`, `reserva-nova*` | 95 passaram |

As 6 falhas ocorrem iguais numa cópia limpa do HEAD, então `npm run test:coverage` sai com erro nesta máquina:
- `db/planos-itens.test.ts` Q8: falha conhecida neste PostgreSQL 16.
- `reservas/alteracao/permissoes-itens.test.ts` (1): data fixa de 01/12/2026, já passada no relógio real.
- `protecao/pagina-limite.test.ts` (2) e `convites/paginas.test.ts` (2): mesma suspeita de data fixa vencida; causa não investigada.

`auditoria/auditoria.test.ts` (CA-8) falha às vezes, também no HEAD: duas linhas da mesma transação empatam na ordenação.

A cobertura foi medida com `npx vitest run --coverage --coverage.reportOnFailure`, porque com falhas o relatório não sai.

O Chromium instalado é a revisão 1243 e o Playwright pede a 1255. Os E2E rodaram com a 1243, por um atalho em `/tmp`; o repositório não mudou.

## Pendências
- O link passou a ir no lembrete por WhatsApp na D-056 (PR 121), que ligou `gerarLinkRemarcacao` ao worker.
- `TEXTO_CONFIRMACAO` deve virar `siteConfig.confirmacao` quando o PR 115 entrar.
- Não validado: PostgreSQL 17 (CI e compose), SMTP real e a suíte E2E inteira.
