# D-056: entrega do desenvolvedor

## Tarefas
T-1 a T-6 do `design.md` implementadas. Migrações e `schema.prisma` são do DBA.

- **Domínio e envio:** `src/server/mensagens/` (novos `prazo-lembrete.ts` e `lembretes.ts`), `repos/mensagem.ts`, `repos/mensagem-sistema.ts`, `repos/tipos.ts`.
- **Relógio dos itens:** `repos/reserva.ts` (`criarItens` grava `atualizado_em = agora`) e `reservas/criar-reserva.ts`.
- **Worker e ambiente:** fila `lembretes` (`queue/filas.ts`, `worker/handlers/lembretes.ts`, `worker/antecedencia-lembrete.ts`), `LEMBRETE_ANTECEDENCIA_HORAS` em `env.ts`.
- **WhatsApp:** quinto modelo e `WHATSAPP_TEMPLATE_LEMBRETE`.
- **Termos:** versão `2026-12-30-provisorio` e `VERSAO_COM_LEMBRETE`.
- **Rótulos e vitrines:** equipe, super admin, `/dev/mensagens-reserva`, `/dev/admin-mensagens`.
- **Documentação:** README, PLAN.md, `.env.example`, `docs/trinks-alinhamento.md`, `docs/whatsapp-templates.md`, `docs/GUIA_TESTES_LOCAIS.md`.

## Testes por CA
| CA | Teste |
|---|---|
| 1, 2, 4 a 9, 11, 13, 19, 20, 25, 27 | `tests/integration/mensagens/lembretes.test.ts` |
| 3 | `lembretes.test.ts`, `prazo-lembrete.test.ts`, `env.test.ts`, `antecedencia-lembrete.test.ts` |
| 10, 12, 14, 21, 22, 24 | `lembretes.test.ts` e `lembretes-envio.test.ts` |
| 15 a 18 | `lembretes-envio.test.ts` (CA-18 com pg-boss real) |
| 26 | `lembretes-concorrencia.test.ts` |
| 28 | `lembretes-plano.test.ts` |
| 23 | `src/config/termos.test.ts`, `paginas.test.tsx` |
| 29 | `whatsapp/{ambiente,mapeamento,real}.test.ts`, `whatsapp-real.test.ts` |
| 30 | `vigencia.test.ts`, `falha-mensagem.test.ts` |
| 31 | `rotulos.test.ts`, `rotulos-admin.test.ts`, vitrine em `page.test.tsx`; axe só no E2E (tester) |
| 32 | testes anteriores das quatro mensagens, com a lista de tipos ampliada |
| 33 | `documentacao.test.ts` |

## Comandos
- `npm run typecheck` e `npm run lint`: sem erros.
- `npx vitest run --project unit`: 3729 de 3729.
- Integração tocada (`mensagens`, `db`, `worker`, `consentimento`, `agenda`, `admin`, `reservas`, `clientes`, `integracoes`, `repos`, `tenant`, `harness`): 1568 de 1570. Uma falha era a contagem de casos da paridade em `falha-mensagem.test.ts` (128 para 160 com o quinto tipo), corrigida e repetida com sucesso. A outra é `planos-itens.test.ts` Q8 (plano GiST), que falha igual no `HEAD` sem esta demanda, neste PostgreSQL 16.
- Lembretes ×10 (`lembretes-concorrencia.test.ts` e `lembretes.test.ts`): 10 rodadas, 39 de 39 em cada.
- `src/server/mensagens`, `format.test.ts` e integração dos lembretes em `TZ=UTC` e `America/Sao_Paulo`: 352 de 352 em cada.
- Plano (CA-28): `reserva_confirmada_inicio_idx` no custom e no genérico; 0,2 ms em regime e até 10 ms com o lote cheio (40.000 reservas).

## Desvios e riscos
- `CLAUDE.md` não foi editado pelo subagente; o texto proposto está na devolução ao líder.
- O relógio injetado em `criarItens` muda o `atualizado_em` de itens novos (antes `now()` do banco); em produção são equivalentes.
- Para publicar em modo real, o modelo `lembrete` precisa estar aprovado e a variável preenchida; sem ela a app e o worker não iniciam.
- Clientes com aceite anterior à versão nova não recebem lembrete até um aceite novo.
- E2E, cobertura e suíte completa não foram executados aqui (ficam com o tester). Os E2E `mensagens-situacao*.spec.ts` tiveram a contagem alterada (28 para 35) sem execução.

# Segunda parte (canais, limite e contato)

T-7 a T-10 do `design-2.md` e os documentos da T-11. A migração `mensagem_canal` é do DBA.

- **Canais e limite:** `src/server/mensagens/` (novos `emails.ts`, `contato.ts`, `limite-lembretes.ts`), `src/config/lembretes.ts`, `repos/mensagem.ts`, `repos/mensagem-sistema.ts`, handler `whatsapp-reserva` (porta de e-mail e `APP_URL`).
- **Criação sem mensagem:** `reservas/criar-reserva.ts` não registra nem enfileira nada. Os casos de fila e atomicidade foram para `tests/integration/reservas/alteracao/fila-e-atomicidade.test.ts`, com remarcar e cancelar.
- **WhatsApp:** só o modelo `lembrete`, com o parâmetro `contato`. Saíram quatro `WHATSAPP_TEMPLATE_*`.
- **Telas e textos:** rótulos com canal, e-mail mascarado no admin, termos e consentimento, vitrines.
- **Documentação:** README, `PLAN.md`, `docs/trinks-alinhamento.md`, `docs/whatsapp-templates.md`, `docs/GUIA_TESTES_LOCAIS.md`, `.env.example`.

## Testes por CB
| CB | Teste |
|---|---|
| 1 | `reservas/criar.test.ts`, `reservas/equipe/`, `reserva-publica/`, `e2e/tester-d050.spec.ts` |
| 2 | `src/server/mensagens/registrar.test.ts` |
| 3, 4, 5, 6, 8, 9, 10, 11, 13, 14, 15 | `mensagens/canais.test.ts` |
| 7 | `src/server/mensagens/limite-lembretes.test.ts` |
| 10, 11 | também `contato.test.ts` (unidade) |
| 12 | `emails.test.ts` (unidade) |
| 14 | também `lembretes-concorrencia.test.ts` e `concorrencia.test.ts` |
| 15 | também `clientes/anonimizacao{,-fila,-concorrencia}.test.ts` |
| 16 | `textos-antigos.test.ts`, `whatsapp/ambiente.test.ts`, `documentacao.test.ts` |
| 17 | `src/config/termos.test.ts`, `e2e/termos-privacidade.spec.ts`, `e2e/consentimento*.spec.ts` |
| 18 | `rotulos.test.ts`, `admin/mensagens-lista.test.ts`, `TelaDeMensagens.test.tsx`, `e2e/{mensagens-situacao,admin-mensagens}*.spec.ts` |
| 19 | `db/mensagem-canal.test.ts` (plano da contagem), `agenda/consultar.test.ts` (6 instruções), `admin/reenvio.test.ts` |
| 20 | `textos-antigos.test.ts` |

## Desvios e riscos
- **Migração temporária** `20261229000150_temporario_cliente_email`: apagar ao juntar com a D-057, junto com as duas menções em `tests/integration/db/drift.test.ts` e `tests/integration/harness/template.test.ts`. Uma base local que já a aplicou precisa ser recriada.
- A validação de e-mail da D-057 tem de aceitar só endereços que o CHECK `mensagem_destinatario_email_chk` aceita. Um endereço fora dele falharia com 23514 no registro do aviso e desfaria a remarcação ou o cancelamento.
- Até a D-057, nenhuma tela grava o e-mail da cliente: todo aviso por e-mail nasce `nao_enviada` com `sem_email`.
- Se os textos dos termos mudarem ao juntar, o hash em `termos.test.ts` precisa ser refeito.

## Comandos
- `npm run typecheck`, `npm run lint` e `npm run build`: sem erros. Unidade: 3813 de 3813.
- Integração completa, em grupos por diretório: só falha `planos-itens.test.ts` Q8, já conhecida no PostgreSQL 16.
- Dez rodadas da concorrência de mensagens, lembretes, reservas, anonimização e reenvio: 92 de 92 em cada.
- `src/server/mensagens`, `format.test.ts` e `tests/integration/mensagens` em `TZ=UTC` e `America/Sao_Paulo`: 645 de 645 em cada.
- E2E tocados, com a base recém-preparada, no Chromium 1243. Rodar duas vezes sem refazer a base (`preparar-banco`) faz falhar casos que dependem de horários e denúncias novos.
- Cobertura e E2E completos ficam com o tester.
