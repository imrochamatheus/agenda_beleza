# D-055 — Testes

## Rodada 2 — 29/12/2026 — veredito: APROVADO

Ambiente: commit `63ae5bf`, Node 24, PostgreSQL 16 local, adaptadores simulados, Chromium 1243 (configuração temporária, já apagada). Sem daemon Docker: o smoke fica para a CI.

| Item | Resultado |
|---|---|
| DEF-1 (alta) | **verificado:** `harness/template.test.ts` verde na execução completa; CA-34 atendido, com a ressalva do Q8 |
| DEF-2 (baixa) | **encerrado por decisão do líder:** RN-22 e CA-30 pedem os dados só na seção do plano. O HTML gerado de `/` tem R$ 19,99, R$ 39,99 e 28/02/2027, sem R$ 79, e a página continua estática (`○`) |
| DEF-3 (baixa) | **verificado:** `pendente` e `encerrada` informam os 30 dias grátis (`textos.test.ts` e `e2e/assinatura.spec.ts`) |
| `next_payment_date` ausente | documentado na lista de sandbox do README; risco aceito pelo líder |
| Typecheck, lint, build, `build:node` | verdes |
| `npm run test:coverage` | 7.554 de 7.555; o comando sai com 1 só por Q8 de `db/planos-itens.test.ts` |
| Cobertura de linhas | 99,05% (11.212/11.319), com `--coverage.reportOnFailure` |
| E2E `e2e/assinatura*.spec.ts`, banco preparado | 30/30 |

**Ressalva, Q8:** com o PostgreSQL 16 o planejador escolhe outro índice de `reserva_item`; a falha já existia na base, segundo o `dev.md`, e a D-055 não toca essa consulta. O projeto usa o PostgreSQL 17, que não foi testado aqui: o job `testes` da CI precisa ficar verde antes do merge.

O E2E completo não foi repetido: passou 430/430 na rodada 1 e, desde então, o código de produção só mudou em `textos.ts`.

Nenhum defeito aberto.

## Rodada 1 — 29/12/2026 — veredito: REPROVADO

Ambiente: commit `37d941e`, Node 24.24.0, PostgreSQL 16 local, adaptadores simulados, Chromium 1243 (executável local por configuração temporária, já apagada). Sem daemon Docker: o smoke fica para a CI.

O dinheiro está certo em todos os cenários testados. O que reprova é um gate vermelho (DEF-1), de correção simples.

### Gates

| Gate | Resultado |
|---|---|
| Typecheck e lint | verdes |
| `npm run test:coverage` | **falha:** 3 de 7.555 testes: 2 da D-055 (DEF-1) e Q8 de `db/planos-itens.test.ts`, que já falha na base com o PostgreSQL 16 |
| Cobertura de linhas | 99,06% (11.213/11.319), medida com `--coverage.reportOnFailure` porque a execução tem falhas |
| Build e `build:node` | verdes; `/` continua estática (`○`, revalidada a cada hora) |
| Migrações em banco limpo | 17 aplicadas |
| E2E completo | 430/430 |
| Concorrência ×10 (`reajuste-concorrencia`, `concorrencia-iniciar`, `tester-d055`) | 10/10 |
| Unidade em `TZ=UTC` e `America/Sao_Paulo` | 223/223 em cada |

### Critérios de aceitação

| CA | Status | Evidência |
|---|---|---|
| 1, 11 | passou | `config/plano.test.ts`, `domain/assinatura/reajuste.test.ts`, nos dois fusos |
| 2 | passou | `config/plano-literais.test.ts` e busca manual |
| 3 a 6, 10, 31 | passou | `assinatura/oferta.test.ts` |
| 7 | passou | `concorrencia-iniciar.test.ts` e `tester-d055` (continuar × continuar com checkout anterior, 10 voltas) |
| 8, 24 | passou | `mercadopago/{mapeamento,real}.test.ts`; `tester-d055` roda o job com o adaptador real contra um servidor HTTP local |
| 9 | passou | `ambiente`, `env`, `check-env`, `documentacao`; busca manual sem ocorrências |
| 12 a 17, 19 a 21, 23, 25 | passou | `assinatura/reajuste.test.ts` |
| 18 | passou | `reajuste-ciclo.test.ts`; `tester-d055` repete o ciclo com o job parado até 29 dias antes e até 40 dias depois de F |
| 22 | passou | `reajuste-concorrencia.test.ts` |
| 26 a 28 | passou | `plano-texto`, `tela`, `politica/paginas`, `admin-saloes/acoes`, `e2e/assinatura.spec.ts`; `tester-d055` compara a tela antes e em V |
| 29 | passou | `integracoes/{checkout,mp-simulado}.test.ts` |
| 30 | **em parte** | `/` estática e sem R$ 79; os dois valores e a data estão na seção do plano, não nas dúvidas (DEF-2) |
| 32 | passou | `db/assinatura-valor.test.ts`, `seed/seed.test.ts` |
| 33 | passou | `e2e/{assinatura,assinatura-sem-js,aviso-plano}.spec.ts` |
| 34 | **falhou** | DEF-1 |

### Testes do tester: `tests/integration/assinatura/tester-d055.test.ts` (8, verdes)

Aviso atrasado do começo ao fim; provedor que não reflete o valor, sem vazar token, e-mail nem id do provedor no log; valor avisado diferente do preço atual (RN-12); pagamento em paralelo com a aplicação; tela antes e em V; corrida na virada de 28/02 com checkout anterior; isolamento entre salões.

### Defeitos

```
DEF-1 — Teste do harness não conhece as duas migrações novas   Severidade: alta   Estado: verificado
CA relacionado: CA-34
Passos para reproduzir: npx vitest run --project integration tests/integration/harness/template.test.ts
Resultado esperado: 9 testes verdes
Resultado observado: 2 falhas em "CA-15"; a lista esperada termina em 20261127000000_reserva_item_autonomo e
  a base tem também 20261229100000_assinatura_valor_reajuste e 20261229100100_sim_mp_operacao_alterar_valor
Correção: incluir as duas na lista (o dba.md, item 6, já pedia)
Classe de falha: catálogo de migrações desatualizado no teste; não é defeito do produto
```

```
DEF-2 — As dúvidas da página inicial não trazem o preço   Severidade: baixa   Estado: encerrado (decisão do líder)
CA relacionado: CA-30, RN-22
Resultado esperado: a dúvida sobre preço traz R$ 19,99, R$ 39,99 e 28/02/2027
Resultado observado: "O valor do plano é o mesmo, com quantas pessoas você tiver."; os três dados estão na
  seção do plano da mesma página
Observação: a revisão 4 da D-053 fixou esse texto depois; os dois documentos se contradizem. A informação
  está na página e correta, por isso baixa. Alinhar o texto da spec ou a dúvida
Classe de falha: requisito divergente entre demandas
```

```
DEF-3 — Continuar ou assinar de novo não informa o teste grátis   Severidade: baixa   Estado: verificado
CA relacionado: RN-5
Passos para reproduzir: /dev/assinatura?situacao=pendente e ?situacao=encerrada
Resultado esperado: antes do checkout, a tela informa os 30 dias grátis, o valor, os meses e o valor seguinte
Resultado observado: valor, meses e valor seguinte aparecem; os 30 dias grátis só em sem_assinatura
  (src/app/painel/assinatura/textos.ts)
Classe de falha: texto
```

### Observação para o sandbox (não é defeito: segue a RN-7)

Se o Mercado Pago não informar `next_payment_date` na autorização, o adaptador real usa a data de **criação** do checkout como início do teste. Com um checkout autorizado cerca de um mês depois de criado, o teste local já nasce vencido e F fica um mês antes da 13ª cobrança real: a 12ª sairia a R$ 39,99. Exemplo pelo código: criado em 01/01, autorizado em 01/02, 1ª cobrança em 03/03/2027; F = 28/01/2028 e a 12ª é em 03/02/2028. Incluir na lista de sandbox do README a confirmação de que `next_payment_date` vem preenchida no teste.

### Próxima ação

Desenvolvedor: DEF-1 e, se o líder concordar, DEF-3. Líder: decidir DEF-2. Reteste: `template.test.ts`, os textos alterados e a cobertura.
