# D-054 (tela inicial do painel): registro do desenvolvedor

T-1 a T-6 concluídas, sem commit. Sem migração, env ou dependência nova.

## O que mudou

- **T-1, leituras:** `src/server/repos/inicio.ts` (`Repos.inicio`: `fatosDoSalao` e `executoresDeServicoOfertavel`, uma instrução
  cada); `src/server/assinatura/estado-da-requisicao.ts` (`cache` do React), usado também por `AvisoDoPlano`;
  `bloqueiosDoSalao` na vista da agenda (`src/server/agenda/{tipos,montagem}.ts`).
- **T-2, regras:** `src/server/painel/{passos,endereco,leitura}.ts`.
- **T-3, componentes:** `RoteiroDoDia` ganhou os opcionais `cliente` e `href` e a variante `falha` (o HTML dos usos antigos
  está fixado por teste); `LinkBotao` foi movido de `src/app/painel/assinatura/` para `src/components/ui/`, com CSS próprio.
- **T-4, tela:** `src/app/painel/page.tsx` e `src/app/painel/_inicio/**`.
- **T-5, vitrine:** `/dev/painel` (20 vistas), `ROTAS.devPainel` e um exemplo em `/dev/componentes`.
- **T-6:** specs E2E, README e este registro.

## Testes

- Unidade: `passos`, `endereco`, `montagem` (agenda e tela), `estado-da-requisicao`, `CopiarLink`, `RoteiroDoDia`, vitrine.
- Integração: `tests/integration/painel/` (`repo`, `leitura`, `pagina`): isolamento, papéis, falhas parciais e SQL constante.
- E2E: `painel-inicio`, `painel-inicio-sem-js` (vitrine) e `painel-inicio-banco` (login real, dois papéis).

## Comandos e resultados

| Comando | Resultado |
|---|---|
| `npm run lint` / `npm run typecheck` / `npm run build` | passaram |
| E2E novas e das telas tocadas (`painel-inicio*`, `agenda*`, `assinatura*`, `aviso-plano*`, `a11y-base`, `reserva-acoes*`, `reserva-publica*`, `publico-reserva*`, `publico-conflito*`, `mensagens-situacao*`, `entrar`) | 187 passaram |
| `npm run test:coverage` | **saiu com 1**: 7489 passaram, 6 falharam (abaixo) |
| Cobertura de linhas, medida com `-- --coverage.reportOnFailure=true` | 99,06%; arquivos da D-054 em 100% |
| Unidade em `TZ=UTC` e `TZ=America/Sao_Paulo` | 375 passaram em cada |

Instruções SQL de `lerInicio`: gestor 11, profissional 8, iguais com 0/1/20 profissionais, 0/1/50 serviços e 0/1/100
atendimentos. C-1, no build real e pelo log do PostgreSQL: o estado do salão é lido uma vez por GET de `/painel`, nos dois papéis.

### As 6 falhas já existem na base

Executei os mesmos 4 arquivos numa cópia limpa de `HEAD` (`git archive`, em vez de `git stash`):

- `convites/paginas` (2), `protecao/pagina-limite` (2) e `reservas/alteracao/permissoes-itens` (1): falham também na base.
  Causa provável, não provada: os cenários usam datas fixas de novembro/dezembro de 2026 (`AGORA` = 20/11/2026) e estes testes
  passam pelo relógio real (execução em 28/12/2026).
- `db/planos-itens`, Q8 "todos os profissionais": o planejador escolhe outro índice. Falhou em 5 de 7 execuções na base e em
  todas as 9 com a D-054. O teste e a consulta não foram alterados.

Não corrigi nem afrouxei esses testes: estão fora dos arquivos da demanda.

## Desvios e notas

- Gestor com perfil de profissional inativo: `temJornada` é `null`, sem aviso de jornada.
- Sem slug legível, "Não foi possível carregar o endereço…" substitui a frase de estado.
- `passos` é `null` também quando o estado do salão falha. Falha em `listarJornadas` propaga, pois a agenda usa a mesma leitura.
- O endereço usa só a origem de `APP_URL` (descarta caminho e credenciais).
- Leitura truncada: mostra a condição do dia mesmo sem atendimentos lidos e omite o total quando não há não cancelados.
- O `cache` do React só foi comprovado no build real; no Vitest ele não deduplica.
- A spec de banco ignora só o 404 de `/favicon.ico` (o projeto não tem favicon).
- Na vitrine, só a primeira parada leva a uma reserva existente em `/dev/agenda`; as outras podem dar 404.

## Pendências

- E2E completo não executado: só as specs novas e das telas tocadas, como pedido na transferência.
- Tempo das duas consultas novas em volume não medido por mim (os números do `design.md` são do arquiteto).
- Contraste e critérios V-1/V-2 devem ser remedidos quando a D-053 for unida.

## Ajuste de 29/12/2026 pedido pelo dono: pagamento como primeiro passo

- `decidirPassos` devolve sempre 4 essenciais: `assinatura`, `profissional`, `servico`, `jornada`. `assinatura` está feito fora de
  `sem_assinatura` e `pendente`; a causa `assinatura_pendente` só existe em `pendente`. O opcional `teste` foi removido.
- `configurado` não mudou (três cadastros): sem assinatura a página pública aceita reservas e a frase do link continua dizendo isso.
- Só apresentação: política, `TABELA_CAPACIDADES` e página pública intactas.
- Vitrine: `novo` sem assinatura (0 de 4); as demais vistas que eram `sem_assinatura` passaram a `em_teste`. O estado
  "3 de 4, falta só o pagamento" sem assinatura não tem vista própria: é coberto no unitário e na integração.
- Os testes mudaram porque o requisito mudou. Resultados:

| Comando | Resultado |
|---|---|
| lint, typecheck, build | passaram |
| Unitários de `src/server/painel`, `src/app/painel`, `src/app/dev/painel`, `src/config` e `src/components` | 568 passaram |
| Integração `tests/integration/painel` e `tests/integration/politica` | 427 passaram |
| E2E `painel-inicio*` (vitrine, sem JS e banco) | 36 passaram |

Suíte inteira e cobertura não foram executadas de novo. As capturas de `capturas/` são anteriores a este ajuste.

## Parágrafo proposto para o `CLAUDE.md`

> D-054 added the panel home at `/painel` (read-only; no migration, env or action): `src/server/painel/` (`lerInicio`, with a constant SQL count per role, manager 11 and professional 8; the pure `passos.ts` for the essential and optional set-up steps, manager only; `endereco.ts`, the public address from the origin of `APP_URL`, or a relative path without "Copiar link" when it is invalid), `Repos.inicio` (`src/server/repos/inicio.ts`, two single-statement reads), `estadoEfetivoDaRequisicao` (`src/server/assinatura/estado-da-requisicao.ts`, React `cache` shared with `AvisoDoPlano`, so the salon state is read once per GET; the dedupe works only in a real render, not in Vitest) and the UI in `src/app/painel/_inicio/` (up to 8 upcoming items, day conditions, each block degrading on its own); the agenda view gained `bloqueiosDoSalao`, `RoteiroDoDia` gained the optional `cliente`/`href` and the `falha` variant, and `LinkBotao` moved to `src/components/ui/`; showcase `/dev/painel?vista=…` (20 views). Tests: `tests/integration/painel/`, `e2e/painel-inicio*.spec.ts`.

Linha para a tabela de comandos:

> | E2E da tela inicial (D-054) | `npx playwright test e2e/painel-inicio.spec.ts e2e/painel-inicio-sem-js.spec.ts` | exige build prévio e porta 3000 livre; sem banco (`/dev/painel`); `e2e/painel-inicio-banco.spec.ts` exige o banco do E2E preparado |
