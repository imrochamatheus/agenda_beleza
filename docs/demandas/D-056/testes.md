# D-056: relatório de testes

## Rodada 1 (29/12/2026)

**Veredito: APROVADO.** Nenhum defeito aberto. Duas ressalvas de ambiente: o Q8 falha no PostgreSQL 16 local e o smoke da imagem Docker não rodou (sem Docker aqui). Os dois dependem da CI.

Ambiente: `a8e25cc` (com PR 115 e PR 119), Node 24.24, PostgreSQL 16, Chromium 1243, adaptadores simulados, 375×812.

### Gates

| Gate | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram |
| `npm run test:coverage -- --coverage.reportOnFailure` | 7719 passaram, 1 falhou (Q8); linhas **99,07%** (11194/11299). O comando sai com erro só pelo Q8 |
| `npm run test:e2e` (base recém-preparada, inclui axe das vitrines) | **419 de 419** |
| Teste novo do tester (`tester-d056.test.ts`), fora da rodada de cobertura | 13 de 13 |
| Lembrete, canais e anonimização, concorrência ×10 | 10 de 10 rodadas, 111 testes em cada |
| `TZ` UTC, America/Sao_Paulo e Pacific/Kiritimati | 458 de 458 em cada |
| Migrações em banco limpo | aplicaram no harness e na base do E2E |
| `docker/smoke.sh` | **não executado** |

**Q8** (`db/planos-itens.test.ts`, "todos os profissionais"): falha conhecida do plano no PostgreSQL 16, já reproduzida sem esta demanda (`docs/demandas/D-057/testes.md`). Aqui foi a única falha. A CI usa o 17.

### Critérios

| Critério | Situação | Evidência |
|---|---|---|
| CA-1 a CA-18, CA-20 a CA-22, CA-24 a CA-27 | passou | `mensagens/lembretes{,-envio,-concorrencia}.test.ts`, `tester-d056.test.ts` |
| CA-19 | passou | lembrete com aceite antigo não sai; versão de corte agora `2026-12-31` |
| CA-23, CB-17 | passou | `config/termos.test.ts`, `e2e/termos-privacidade.spec.ts` |
| CA-28 | passou | `lembretes-plano.test.ts` |
| CA-29, CA-32, CA-33 | revogados em parte | valem CB-1, CB-9 e CB-16: um modelo, 4 parâmetros |
| CA-30, CA-31 | passou | `vigencia.test.ts`, rótulos, `e2e/{mensagens-situacao,admin-mensagens}*.spec.ts` |
| CB-1, CB-2 | passou | `reservas/`, `reserva-publica/`, `registrar.test.ts`, E2E da reserva |
| CB-3 a CB-6, CB-8 a CB-11 | passou | `canais.test.ts`, `tester-d056.test.ts` |
| CB-7 | passou | `limite-lembretes.test.ts` e virada do ano pela varredura em três fusos |
| CB-12, CB-13 | passou | `emails.test.ts`, `envio.test.ts`, `canais.test.ts`, `tester-d056.test.ts` |
| CB-14, CB-15 | passou | `canais`, `concorrencia`, `idempotencia`, `clientes/anonimizacao*` |
| CB-16, CB-18, CB-19, CB-20 | passou | `textos-antigos`, `documentacao`, `admin/mensagens-lista`, `agenda/consultar`, E2E |

Regras de `lider.md` que prevalecem: versão dos termos `2026-12-31-provisorio` e link de remarcação só no WhatsApp, as duas conferidas.

### O que o tester acrescentou (`tests/integration/mensagens/tester-d056.test.ts`)

- **Linha do tempo:** nove reservas e mais uma marcada em cima da hora, varredura e envio a cada 5 min por vários dias, com remarcação perto e longe antes e depois do lembrete, cancelamentos e conclusão parcial. Todos os envios são comparados com uma lista escrita à mão. Outra linha do tempo para o worker das 21:00 às 02:00.
- **E-mails:** mais de 40 casos estranhos e 200 mil sorteados. Todo endereço aceito por `src/lib/email.ts` (mais de 500) passa na porta e nos CHECKs lidos do catálogo. A regra recusa aspas e domínio com acento; aceita punycode, `o'brien@` e 254 caracteres. Os casos escolhidos também foram gravados e enviados.
- **Limite:** corte no meio do lote, outro salão não afetado, cinco varreduras simultâneas, meia-noite local.
- **Isolamento:** a mesma pessoa em dois salões, com aceite, e-mail e contato de cada um.
- **Dados pessoais:** depois da anonimização, nenhuma tabela do domínio tem o e-mail ou o telefone. Erro do provedor que cita endereço, corpo, link e telefone não chega a log nem a tentativa. Ficam fora `email_log` e `sim_*`, que só o modo simulado usa.

**Mutações** (em cópia fora do repositório): as nove regras quebradas de propósito fizeram algum teste falhar. O link de remarcação no e-mail não era pego por nenhum dos três arquivos de lembrete e canais; agora é.

### Defeitos

Nenhum crítico, alto, médio ou baixo.

### Observações (não bloqueiam)

1. Quem marca ou é remarcada com menos de 27 h não recebe lembrete, e já não há confirmação por mensagem. Decisão registrada, a levar a Matheus.
2. O convite de avaliação vai para um e-mail não verificado. Quem souber o telefone da cliente e trocar o e-mail numa nova reserva pode receber o convite dela e publicar uma avaliação em seu nome. É o mesmo motivo que tirou o link de remarcação do e-mail; vale o líder decidir se aceita.
3. Com varreduras simultâneas o limite de 300 pode ser passado por poucas mensagens (aceito em C-4).
4. Meta e SMTP reais não foram testados: só simulados e contrato local.
