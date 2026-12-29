# D-055 — Desenho: cobrar 19,99 × 12 e depois 39,99, com aviso

Autor: arquiteto-software. Base: `spec.md`. Web-designer e DevOps dispensados pelo líder: só muda texto em componentes existentes e some uma variável de ambiente (nenhum container, job de CI ou segredo novo). **DBA: acionar** (§4).

## 1. Solução

1. `plano.ts` diz qual é a oferta de um instante. `iniciarAssinatura` a decide uma vez, envia o valor ao provedor e o grava no **mesmo UPDATE** (CAS) que grava o vínculo.
2. A linha guarda o valor atual, o contrato da promoção (imutável) e o aviso. F, "pode avisar" e "pode aplicar" são funções puras.
3. Fila nova `assinatura-reajuste`, de hora em hora: avisa por e-mail e, 5 dias antes da vigência (V), muda o valor no provedor.
4. Uma função de texto (`descreverPlano`) serve a tela da assinatura e o admin.

| Descartado | Motivo |
|---|---|
| Rodar dentro de `assinatura-prazos` | SMTP e MP lentos atrasariam a carência; a fila custa um handler de ~10 linhas |
| Transação com trava para gravar aviso/aplicação | um UPDATE condicional já trava e reavalia o `WHERE` em READ COMMITTED; sem transação não há impasse possível |
| Só `valor_centavos` + `promocao_meses` | depois de aplicar (V − 5 dias) o valor promocional se perderia, e a RN-19 o mostra até V. Por isso `promocao_valor_centavos` |
| Coluna "aplicado em" | derivável: `valor_centavos = reajuste_valor_centavos` |
| Campo novo no evento `teste_iniciado` | `iniciadoEm = primeira cobrança − 30 dias` dá o mesmo resultado sem tocar a máquina de estados |

## 2. Interfaces

**`src/config/plano.ts`** (sem imports, client-safe)
```ts
export const PRECO_MENSAL_CENTAVOS = 3999;
export const PRECO_PROMOCIONAL_CENTAVOS = 1999;
export const MESES_PROMOCAO = 12;
export const ULTIMO_DIA_PROMOCAO = '2027-02-28';   // data civil em America/Sao_Paulo
export const DIAS_AVISO_REAJUSTE = 30;
export type Oferta = { valorCentavos: number; mesesPromocao: number | null };
export function ofertaVigente(agora: Date): Oferta; // promocional se agora <= ...T23:59:59.999-03:00
```
O `-03:00` é literal, com comentário: não há horário de verão desde 2019 e, antes disso, ele já tinha acabado em 28/02. `Intl` não é preciso. `DIAS_TESTE` e `DIAS_CARENCIA` ficam.

**`src/domain/assinatura/reajuste.ts`** (puro, exportado por `index.ts`)
```ts
fimDaPromocao(testeFimEm: Date, meses: number): Date            // n somas sucessivas de somarUmMesCivilUtc
vigenciaDoAviso(testeFimEm: Date, meses: number, agora: Date): Date | null
  // null se agora < F − 35 d; senão o 1º aniversário k >= meses com aniversario(k) − agora >= DIAS_AVISO_REAJUSTE
cobrancaPermiteAplicar(proxima: Date | null, vigencia: Date): boolean   // proxima >= V − 1 d; null → false
inicioDoTeste(autorizadaEm: Date | null, proxima: Date | null, agora: Date): Date   // RN-7
```
Constantes neste arquivo: `DIAS_FOLGA_AVISO = 5`, `DIAS_ANTES_DE_APLICAR = 5`, `DIAS_TOLERANCIA = 1`.

**RN-7, guarda.** `next_payment_date` é documentado só como "data do próximo débito"; o comportamento durante o teste não está confirmado. Com `base = autorizadaEm ?? agora`:
- aceitar `proxima` se `base + 30 d <= proxima <= agora + 30 d + 1 d` e devolver `proxima − 30 d`; senão devolver `base` (hoje).
- O piso garante que o campo **nunca encurta** o teste em relação à regra atual, mesmo que venha "hoje". O teto do spec é 30 dias exatos; o dia de tolerância evita descartar a data certa por segundos de diferença entre relógios (**precisão sobre o spec, para o líder confirmar**).
- Extensão pelo admin (D-044): adia no provedor e grava `teste_fim_em = D + N`; F deriva dela, então CA-16 sai sem código. `teste_iniciado` não tem efeito em `em_teste`, logo uma consulta posterior não desfaz a extensão.

**Porta MP** (`port.ts`, simulado, real)
```ts
EntradaCriarAssinatura += valorCentavos: number   // zod: inteiro > 0
alterarValor(id: string, valorCentavos: number): Promise<void>
  // só resolve se o provedor REFLETE o valor; senão ErroMercadoPago. Repetir é inofensivo.
OPERACOES_MP += 'alterarValor'
```
- Real: `montarCorpoAlteracaoValor(c)` → `{ auto_recurring: { transaction_amount: c / 100 } }` em `mapeamento.ts`; PUT, GET, compara centavos; diferente → `ErroProvedor`; 400 já vira `OperacaoInvalidaNoProvedor` no `http.ts`; o PUT não é repetido. A referência oficial lista `transaction_amount` e `currency_id` como opcionais no PUT, sem dizer se um exige o outro: item do sandbox.
- Simulado: `forcarErro` antes; repo `alterarValor(id, c)` = UPDATE com `estado = 'autorizada'`, com resultado como o de `adiar`. `registrarCobranca` perde o parâmetro `valorCentavos` e usa o da linha lida sob a trava.

**Repositório** (`repos/assinatura.ts`)
```ts
criarPendenteSeNaoHouver(ctx, oferta: Oferta, agora)
trocarProvedor(ctx, { id, de, para, oferta, agora })     // vínculo + valor_centavos + promocao_* no mesmo UPDATE
AssinaturaTravada, AssinaturaVigente, buscarPorProvedor  += valorCentavos  // CamposDoPasso o exclui
lerDetalhe().assinatura += valor: ValorContratado
lerEstadoBruto().assinatura += reajuste: { valorCentavos, em } | null
gravarAviso(ctx, { id, valorAtual, valorNovo, vigencia, agora }): Promise<boolean>
gravarReajusteAplicado(ctx, { id, provedorId, valorAnterior, agora }): Promise<boolean>
// RepoAssinaturaSistema (sem trava, cursor por id, como listarVencidas):
listarParaAviso(agora, valorNovo, depoisDoId, limite): { id, salaoId, valorCentavos, meses, testeFimEm, nomeSalao, fuso, emailGestor }[]
listarParaReajuste(agora, depoisDoId, limite): { id, salaoId, provedorId, valorCentavos, reajusteValorCentavos, vigencia }[]

type ValorContratado = { valorCentavos: number; promocao: { valorCentavos: number; meses: number } | null;
                         reajuste: { valorCentavos: number; em: Date } | null; testeFimEm: Date | null };
```
Estados sempre literais na SQL; `atualizado_em = $agora`.

## 3. Fluxos

**Contratação (`iniciar.ts`).** `oferta = ofertaVigente(agora)` uma vez, usada em T1, em `criarAssinatura` e no CAS. Quem perde a corrida cancela o que criou (já existe): a linha nunca fica com o valor de um checkout e o vínculo de outro (CA-7).

**Autorização (`retorno.ts`).** `processarAutorizada` recebe `Pick<AssinaturaVigente, 'id' | 'valorCentavos'>`, compara com esse valor (só alerta) e usa `inicioDoTeste(...)`. `servico.ts` compara e completa com `alvo.valorCentavos`. O webhook repassa `local.valorCentavos`.

**Job (`src/server/assinatura/reajuste.ts`, `processarReajustes(agora, { sinal?, log?, mp?, email?, appUrl? })`).** Lotes e cursor de `config.ts`; confere `sinal.aborted` entre itens; `try/catch` por item (CA-25). Primeiro avisos, depois aplicações. Nenhuma transação aberta durante chamada externa.

*Aviso:* `vigenciaDoAviso` null → pula. Sem e-mail do gestor → log e pula. Envia por `integracoes().email` e **depois** `gravarAviso`. Texto puro em `reajuste-email.ts` (puro): salão, valor atual, valor novo, V no fuso do salão e `new URL(ROTAS.assinatura, APP_URL)` para cancelar.

*Aplicação:* `consultarAssinatura` → exige `salaoId` igual e `autorizada` → se `valorCentavos` já é o novo, só grava → senão exige `cobrancaPermiteAplicar` → `alterarValor` → `gravarReajusteAplicado`.

```sql
UPDATE assinatura SET reajuste_valor_centavos = $novo, reajuste_em = $v, reajuste_avisado_em = $agora, atualizado_em = $agora
 WHERE id = $id AND salao_id = $s AND estado IN ('ativa','em_carencia') AND valor_centavos = $atual AND reajuste_em IS NULL;
UPDATE assinatura SET valor_centavos = reajuste_valor_centavos, atualizado_em = $agora
 WHERE id = $id AND salao_id = $s AND estado IN ('ativa','em_carencia') AND valor_centavos = $anterior
   AND reajuste_em IS NOT NULL AND provedor_assinatura_id = $provedor;
```

**Travas e corridas.** Nenhuma ordem nova: cada gravação do job é um UPDATE de uma linha, sem outra trava. O lock é compatível com `FOR KEY SHARE` dos INSERT filhos.

| Situação | Resultado |
|---|---|
| Cancelamento confirma antes da gravação | 0 linhas, nada gravado |
| Cancelado no provedor, ainda não aqui | leitura `cancelada` → pula; PUT recusado → repete |
| Job grava antes do cancelamento | a cancelada fica com 3999 gravado enquanto `ativa`; a cancelada não será cobrada. `descreverPlano` de `cancelada` antes de V mostra o valor promocional |
| Queda entre PUT e gravação | próximo ciclo lê o valor novo e só grava (CA-21) |
| Queda entre e-mail e gravação | um e-mail repetido, aceito pela RN-11 |
| Dois jobs | a fila `exclusive` impede; se ocorrer, um UPDATE vence (e-mail duplicado aceito) |
| Webhook do próprio PUT antes da gravação | só um alerta `valor_divergente` |

**Fila.** `FILA.assinaturaReajuste = 'assinatura-reajuste'`, `exclusive`, chave opcional, payload `{}`, cron `17 * * * *` UTC. Falha de item fica para a hora seguinte; o pg-boss só repete se a varredura lançar.

**Logs.** `assinatura.aviso_enviado|aviso_falhou|reajuste_aplicado|reajuste_adiado|reajuste_falhou|reajustes`, só com `assinaturaId`, `salaoId`, `codigo` e contagens. Nunca e-mail, id do provedor nem a mensagem do erro.

## 4. Dados (DBA revisa)

`prisma/migrations/20261229100000_assinatura_valor_reajuste/migration.sql`
```sql
ALTER TABLE assinatura
  ADD COLUMN valor_centavos integer NOT NULL DEFAULT 7900,
  ADD COLUMN promocao_valor_centavos integer,
  ADD COLUMN promocao_meses integer,
  ADD COLUMN reajuste_valor_centavos integer,
  ADD COLUMN reajuste_em timestamptz(6),
  ADD COLUMN reajuste_avisado_em timestamptz(6);
ALTER TABLE assinatura ALTER COLUMN valor_centavos DROP DEFAULT;  -- a app sempre informa (plano.ts)
ALTER TABLE assinatura
  ADD CONSTRAINT assinatura_valor_chk CHECK (valor_centavos > 0),
  ADD CONSTRAINT assinatura_promocao_chk CHECK (
    num_nonnulls(promocao_valor_centavos, promocao_meses) IN (0, 2)
    AND (promocao_meses IS NULL OR (promocao_valor_centavos > 0 AND promocao_meses BETWEEN 1 AND 120))),
  ADD CONSTRAINT assinatura_reajuste_chk CHECK (
    num_nonnulls(reajuste_valor_centavos, reajuste_em, reajuste_avisado_em) = 0
    OR (num_nonnulls(reajuste_valor_centavos, reajuste_em, reajuste_avisado_em) = 3
        AND promocao_meses IS NOT NULL AND reajuste_valor_centavos > 0 AND reajuste_em > reajuste_avisado_em));
```
Reversão (comentada no cabeçalho): dropar as três CHECK e as seis colunas; perde os valores contratados.

`prisma/migrations/20261229100100_sim_mp_operacao_alterar_valor/migration.sql`, comando único:
```sql
ALTER TYPE "sim_mp_operacao" ADD VALUE IF NOT EXISTS 'alterarValor';
```

Varreduras (o domínio decide; a SQL só pré-filtra):
```sql
-- aviso: 40 d = 35 de antecedência + até 3 de diferença entre somar 12 meses e somar 12 vezes, com folga
SELECT … FROM assinatura a JOIN salao s ON s.id = a.salao_id
  LEFT JOIN usuario g ON g.salao_id = a.salao_id AND g.papel = 'gestor'
 WHERE a.id > $cursor AND a.estado IN ('ativa','em_carencia') AND a.promocao_meses IS NOT NULL
   AND a.reajuste_em IS NULL AND a.valor_centavos < $valorNovo
   AND a.teste_fim_em + make_interval(months => a.promocao_meses) <= $agora + interval '40 days'
 ORDER BY a.id LIMIT $n;
-- aplicação
 WHERE id > $cursor AND estado IN ('ativa','em_carencia') AND reajuste_em <= $agora + interval '5 days'
   AND valor_centavos <> reajuste_valor_centavos AND provedor_assinatura_id IS NOT NULL ORDER BY id LIMIT $n;
```

**Pontos para o DBA:** (a) DEFAULT seguido de DROP DEFAULT sem reescrita e a janela em que uma app antiga insere sem `valor_centavos` (o deploy migra ao subir); (b) as três CHECK; (c) dispensa de índice: proposta é não criar (uma linha viva por salão, varredura horária, como `listarVencidas`); medir com volume; (d) `make_interval` depende do fuso da sessão em horas, absorvidas pela folga; (e) ordem dos timestamps com as migrações dos PRs abertos.

**Fábricas e seed.** Sem default, todo INSERT informa o valor: `tests/support/{assinatura,reserva-publica}.ts`, `tests/integration/{admin/assinatura,avaliacoes/envio,db/unicidade,db/append-only,admin-saloes/lista}.test.ts` e `prisma/seed.ts` (oferta de `agora`; a `ativa` ganha `testeFimEm = agora`).

## 5. Textos

`src/server/assinatura/plano-texto.ts` (puro, client-safe):
```ts
textoDaOferta(o: Oferta): string
// "R$ 19,99/mês por 12 meses, depois R$ 39,99/mês" | "R$ 39,99/mês"
descreverPlano(estado: SituacaoOperacional, v: ValorContratado | null, fuso: string, agora: Date): string  // tabela da RN-19
```
`manual` usa o estado gravado. Caso fora da tabela: F já passou e não há aviso (ex.: ficou suspensa). Dizer "até F" seria falso; mostrar "R$ 19,99/mês; o reajuste para R$ 39,99/mês será avisado com 30 dias de antecedência".

| Onde | Mudança |
|---|---|
| `assinatura/tela.ts`, `tela-tipos.ts` | `TelaAssinatura += plano: string`, calculado no servidor |
| `painel/assinatura/textos.ts`, `ConteudoDaAssinatura.tsx` | `textosDoEstado` recebe `plano`; sai `precoPorMes`; `sem_assinatura`: "Teste grátis por 30 dias. Depois, {oferta}." |
| `domain/assinatura/estado-efetivo.ts` | `reajuste?` só em `ativa` e com `agora < em`; nenhuma consulta nova |
| `assinatura/aviso.ts` | `ativa` + gestor + `reajuste` → faixa `info` com valor, data e link; o profissional recebe `null` |
| `repos/admin-saloes.ts`, `admin/saloes{,-tipos}.ts`, `PainelDoSalao.tsx` | `assinatura.plano: string`; some `formatarMoeda(7900)` |
| `checkout-simulado.ts`, `dev/mp-checkout/page.tsx` | valor da linha; se for menor que `PRECO_MENSAL_CENTAVOS`, acrescenta `MESES_PROMOCAO` e o valor seguinte |
| `(inicio)/Duvidas.tsx` | "Para quem assinar até 28/02/2027, são R$ 19,99 por mês por 12 meses e depois R$ 39,99. Depois dessa data, R$ 39,99", com constantes e `formatarDataCivil`; nunca `ofertaVigente` (página estática) |
| `(inicio)/page.tsx` | sem edição: passa a mostrar R$ 39,99 pela constante; a chamada da promoção é do PR 115 |
| `dev/assinatura` | `?preco=promocao\|avisada\|vencida\|aplicada\|cheio`; datas e relógio fixos |
| `dev/aviso-plano`, `dev/admin-saloes` | `?estado=ativa&reajuste=1`; `plano` na demonstração |

**Remoção de `com_plano` e `MP_PREAPPROVAL_PLAN_ID`.** `mercadopago/{ambiente,mapeamento,real}.ts` (somem `EstrategiaCriacao`, `ESTRATEGIA_CRIACAO`, `planoId`); testes `env`, `check-env`, `registry`, `ambiente`, `mapeamento`, `real`, `worker/iniciar`, `documentacao`; `.env.example`; README (tabela, credenciais, passo 2, lista do sandbox); guia (linhas 205, 259, 263 e 925). Um ambiente que ainda defina a variável não quebra: ela é ignorada.

**Documentação.** README (valores do plano, checkout, filas, tela), guia (491, 793 e lista de filas), `PLAN.md` 75, `docs/trinks-alinhamento.md` DT-2 e linhas que citam R$ 79, `CLAUDE.md` (parágrafo D-055; "R$79/month" em Subscriptions e Trinks alignment; trechos de `MP_PREAPPROVAL_PLAN_ID`/`com_plano` da D-046 marcados como substituídos; comando de estabilidade).

## 6. Invariantes

| Invariante | Situação |
|---|---|
| Escopo por salão | gravações com `ContextoEscopado` e `salao_id` no `WHERE`; só as varreduras do sistema cruzam salões |
| UTC e fuso | F, V e aviso em UTC; exibição no fuso do salão; prazo da oferta em São Paulo |
| Adaptadores | e-mail e MP só por `integracoes()` |
| Salão suspenso | `suspensa` não é avisada nem reajustada; suspensão manual não interfere |
| Idempotência | aviso e aplicação por UPDATE condicional; webhook inalterado |
| Auditoria (S-5), exclusion constraint, soft delete, anonimização, WhatsApp | não se aplicam |

## 7. Riscos

- **R-1 (alto, externo):** sem `free_trial` aceito no corpo, a primeira cobrança seria imediata. README: não ligar `MP_ADAPTER=real` antes do sandbox.
- **R-2:** o MP pode não refletir o PUT logo; a releitura falha e o ciclo seguinte só grava. Se nunca devolver `next_payment_date`, o reajuste nunca é aplicado; `reajuste_adiado` deixa visível e o erro favorece o salão.
- **R-3:** o deploy exige `migrate deploy` antes do worker novo. O compose já faz isso.
- **R-4:** se `PRECO_MENSAL_CENTAVOS` cair até o valor promocional, ninguém é avisado (`valor < novo`): correto, não há aumento.

## 8. Tarefas (um desenvolvedor, em sequência; DBA revisa T-2 antes de T-3)

| T | Arquivos | Entrega e testes | CAs |
|---|---|---|---|
| T-1 | `config/plano*`, `domain/assinatura/{reajuste*,estado-efetivo*,index}` | oferta e regras puras; rodar em `TZ=UTC` e `America/Sao_Paulo`; tabela de casos da RN-7 (piso, teto, nulo, 10 dias depois) | 1, 11, 13 |
| T-2 | `prisma/schema.prisma`, 2 migrações, `tests/integration/db/assinatura-valor.test.ts` | aplicar sobre base com linhas antigas; cada CHECK recusa o caso ruim | 32 |
| T-3 | `integrations/mercadopago/*`, `repos/sim-mercadopago.ts`, `env`/`check-env`/`registry`/`worker/iniciar` testes, `.env.example`, `dev/mp-checkout`, `mp-simulado` e `checkout.test.ts` | porta, contrato HTTP local, vazamento de token, remoção do plano | 8, 9, 24, 29 |
| T-4 | `repos/assinatura.ts`, `assinatura/{iniciar,retorno,servico,webhook}.ts`, seed, fábricas, `tests/integration/assinatura/*` existentes | contratação e autorização; CA-7 com 10 inícios em paralelo, metade de cada lado da virada | 3–7, 10, 31 |
| T-5 | `assinatura/{reajuste,reajuste-email,config}.ts`, `queue/filas*`, `worker/handlers/{assinatura-reajuste*,registry}.ts`, `tests/integration/worker/*`, novos `tests/integration/assinatura/{reajuste,reajuste-ciclo,reajuste-concorrencia}.test.ts` | aviso, aplicação, ciclo de 13 meses em 15/01 e 31/01, porta falsa para falha e queda | 12–23, 25 |
| T-6 | `assinatura/{plano-texto,tela,tela-tipos,aviso}*`, `painel/{assinatura,_aviso}`, `admin` e `dev` do §5, `(inicio)/{Duvidas,varredura.test,page.test}` | textos; CA-2 estático em `config/plano-literais.test.ts`; a varredura da home procura `19,99\|39,99\|1999\|3999\|28/02` | 2, 26–28, 30 |
| T-7 | `e2e/{assinatura,aviso-plano,admin-saloes}*.spec.ts`, README, guia, `PLAN.md`, `CLAUDE.md`, `trinks-alinhamento.md`, `documentacao.test.ts` | teclado, sem JS, 375 px, axe; gates completos | 9, 33, 34 |

T-2 a T-4 só compilam juntas: typecheck verde é exigido ao fim de T-4. Cada tarefa termina com seus testes passando.

**Concorrência ×10:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/assinatura/reajuste-concorrencia.test.ts tests/integration/assinatura/concorrencia-iniciar.test.ts || break; done`. Casos: job × job, job × cancelamento em paralelo e o cancelamento determinístico dentro de uma `alterarValor` falsa (0 linhas).

**Cobertura ≥ 90%:** código novo é puro ou coberto por integração com PostgreSQL real; sem exclusões. Ao trocar 7900 nos testes, usar a constante quando o teste fala do preço vigente e manter o literal quando só precisa de um número.
