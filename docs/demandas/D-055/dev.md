# D-055 — Desenvolvimento: T-1, T-3 e T-4

## Entregue
- **T-1:** `ofertaVigente`, `Oferta` e `DIAS_AVISO_REAJUSTE` em `src/config/plano.ts`; `src/domain/assinatura/reajuste.ts`; tipos `Reajuste` e `ValorContratado` em `domain/assinatura/tipos.ts`; `reajuste?` no estado efetivo.
- **T-3:** `alterarValor` na porta, no real (PUT, releitura, conferência) e no simulado; criação só sem plano, com `valorCentavos` na entrada; `MP_PREAPPROVAL_PLAN_ID` removida; checkout simulado com prazo da promoção e valor seguinte.
- **T-4:** oferta gravada no mesmo UPDATE do vínculo; fim do teste pela RN-7; alertas comparados ao valor da linha; repositório completo (`gravarAviso`, `gravarReajusteAplicado`, `listarParaAviso`, `listarParaReajuste`, leituras com `valor` e `reajuste`); seed e fábricas.

## Desvios do desenho
- Nomes `PROMOCAO`/`promocaoVigente` do PR 115, no lugar das três constantes do §2.
- `ValorContratado` fica no domínio (client-safe) e é reexportado por `repos/assinatura.ts`.
- `README.md` e `docs/GUIA_TESTES_LOCAIS.md`: só o que cita a variável removida, o plano no Mercado Pago e o valor cobrado (os testes de documentação exigem). O resto continua na T-7.
- `tests/integration/db/{drift,sim-mp-operacao}.test.ts`: catálogo atualizado com as duas migrações.

## Testes por CA
| CA | Onde |
|---|---|
| 1, 11, 13 (puro) | `config/plano.test.ts`, `domain/assinatura/reajuste.test.ts` (UTC e São Paulo) |
| 3 a 6, 10, 31 | `tests/integration/assinatura/oferta.test.ts` |
| 7 | `concorrencia-iniciar.test.ts` (×10) |
| 8, 24 | `mercadopago/{mapeamento,real}.test.ts` |
| 9 | `ambiente`, `env`, `check-env`, `documentacao` |
| 29 | `integracoes/{checkout,mp-simulado}.test.ts` |
| 32 (seed) | `seed/seed.test.ts` |
| base de 12, 15, 17, 22 | `assinatura/repo-reajuste.test.ts` |

## Riscos
- `free_trial` sem plano não foi confirmado no Mercado Pago (R-1): não ligar `MP_ADAPTER=real` antes do sandbox.
- `tests/integration/db/planos-itens.test.ts` (Q8) falha também no commit base, sem esta demanda (6 de 6 numa cópia limpa; aqui, 1 de 2 isolado): o planejador escolhe outro índice de `reserva_item`. Não foi alterado.

## Gates
Typecheck e lint verdes; `test:unit` 3725/3725; integração de assinatura, integracoes, admin, admin-saloes, seed e migrações da D-055: 573/573. Não rodados aqui: build, cobertura e E2E (T-7).

# T-5 e documentação da T-7

## Entregue
- `src/server/assinatura/{reajuste,reajuste-email}.ts`, fila `assinatura-reajuste` (exclusive, minuto 17, UTC) e o handler.
- README (seção "Oferta contratada e fim da promoção", tabela de filas corrigida), guia (fila, como ver o aviso sem esperar um ano), `PLAN.md`, DT-2 e `CLAUDE.md` (parágrafo D-055; trechos de D-046 e D-053 marcados como superados; dois comandos). `documentacao.test.ts` confere a tabela de filas e a seção da oferta contra o código.

## Precisões sobre o desenho
- `processarReajustes` aceita também `sistema` (como `processarPrazos`), para os testes restringirem a varredura.
- Códigos de log: `sem_email`, `linha_mudou`, `salao_divergente`, `nao_autorizada`, `cobranca_antes_da_vigencia`, o código do erro da porta ou `inesperado`.

## Testes por CA
| CA | Onde |
|---|---|
| 12 a 16 | `assinatura/reajuste.test.ts` (aviso), `reajuste-email.test.ts` |
| 17, 19 a 23, 25 | `assinatura/reajuste.test.ts` (aplicação e lote) |
| 18 | `assinatura/reajuste-ciclo.test.ts` (checkout, webhook, 14 cobranças, um job por dia) |
| 22 | `assinatura/reajuste-concorrencia.test.ts` (×10) |
| fila | `queue/filas`, `worker/handlers/*`, `worker/iniciar`, `tests/integration/worker/*` |

## Riscos
- R-1 e R-2 do desenho continuam: `free_trial` e a mudança de valor não foram confirmados no Mercado Pago real.
- Cada execução trata até 2.000 candidatas por etapa, sempre a partir da primeira; o que falta fica para a hora seguinte.

# T-6 (textos e telas) e E2E da T-7

## Entregue
- `src/server/assinatura/plano-texto.ts`: `textoDaOferta` e `descreverPlano` (RN-19), usados por `tela.ts` (`TelaAssinatura.plano`) e por `admin/saloes.ts` (`assinatura.plano`). Na suspensão manual, vale o estado gravado.
- `aviso.ts`: faixa `info` na `ativa` com novo valor avisado, só ao gestor, com link "Ver assinatura".
- Tela da assinatura e admin sem preço próprio (saíram `precoPorMes` e `PRECO`). `paraValorContratado` em `repos/assinatura.ts` é o único mapeamento das colunas, também usado por `repos/admin-saloes.ts`.
- Vitrines: `/dev/assinatura?preco=promocao|avisada|vencida|aplicada|cheio` (relógio fixo), `/dev/aviso-plano?estado=ativa&reajuste=1`, `/dev/admin-saloes` com dois planos.
- `(inicio)`: conferida, sem edição.

## Desvios do desenho
- "Novo valor" no lugar de "reajuste". Avisado: "R$ 19,99/mês. A partir de {V}, passa a R$ 39,99/mês."; vencido sem aplicar: "R$ 19,99/mês. O novo valor, de R$ 39,99/mês, vale nas próximas cobranças."
- `sem_assinatura`: o apoio diz "Os primeiros 30 dias são grátis. Se cancelar nesse período, nada é cobrado."; a oferta fica só na linha Plano, logo abaixo, para não repetir o valor.
- `lerSalao` ganhou `agora` opcional (padrão: o relógio).

## Testes por CA
| CA | Onde |
|---|---|
| 2 | `src/config/plano-literais.test.ts` (inclui `19,99`/`39,99`; varre `src` e `prisma/*.ts`) |
| 26 | `plano-texto.test.ts`, `assinatura/tela.test.ts`, `dev/assinatura/page.test.tsx`, `e2e/assinatura.spec.ts` |
| 27 | `aviso.test.ts`, `politica/paginas.test.ts`, `e2e/aviso-plano.spec.ts` |
| 28 | `admin-saloes/acoes.test.ts`, `Saloes.test.tsx`, `e2e/admin-saloes.spec.ts` |
| 33 | `e2e/{assinatura,assinatura-sem-js,aviso-plano}.spec.ts` |

## Gates
Vitest dos afetados 794/794 (45 arquivos); build e `build:node` verdes; E2E de assinatura, aviso-plano e admin-saloes 83/83 (Chromium de `/opt/pw-browsers` por configuração temporária, removida); typecheck e lint. Cobertura e E2E completos ficam para o fechamento da demanda.

## Correções da rodada 1 do tester
- DEF-1: as duas migrações `20261229*` entraram em `harness/template.test.ts`. DEF-3: `pendente` e `encerrada` informam os 30 dias grátis (`textos.ts`, com teste unitário e E2E).
- DEF-2 (decisão do líder): RN-22 e CA-30 passam a exigir os dados na seção do plano, não nas dúvidas. README: conferir `next_payment_date` na autorização (sandbox).
- Só os testes afetados, typecheck e lint foram executados; o E2E ajustado não foi executado nesta rodada.
