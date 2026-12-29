# D-059: desenho técnico

## 1. Solução

`TABELA_CAPACIDADES.sem_assinatura` deixa de ser `TUDO` e passa a ter as capacidades de `pendente`. Política (`politica-operacao.ts`), página pública (`agendamentoDisponivel`) e painel (`montagem.ts`) já derivam da tabela: **nenhum deles muda**. O resto é texto, apoio de testes e documentação.

Descartado: condição própria na página pública ou em `criarReserva` (segunda fonte da regra); criar `pendente` no cadastro (exige backfill e muda a D-040); `politica` permissiva nos testes (esconderia a regra); assinatura em `criarSalaoCompleto` (colide com os testes que gravam a própria).

**Dispensados:** web-designer (só texto em componentes existentes: `FaixaDoPlano`, passo, apoio); DBA (sem esquema, migração, índice ou consulta nova); DevOps (sem env, compose, dependência ou CI).

## 2. Mudança em produção

| Arquivo | Mudança |
|---|---|
| `src/domain/assinatura/capacidades.ts` | `const CONFIGURAVEL = montar(['leitura', 'configurar', 'cancelar', 'assinatura', 'lgpd'])`, usada em `pendente` **e** `sem_assinatura` |
| `src/server/assinatura/aviso.ts` | `case 'sem_assinatura'` com `tipo: 'aviso'`, os textos da RN-6 e `link` "Assinar agora" → `ROTAS.assinatura` só para o gestor; comentários de `link` (gestor em `pendente` e `sem_assinatura`) e do `null` (só `em_teste` e `ativa`) |
| `src/app/painel/_inicio/textos.ts` | `PASSOS.assinatura.explicacao` = texto anterior + " As reservas abrem quando a assinatura é ativada." |
| `src/app/painel/assinatura/textos.ts` | `sem_assinatura.apoio` = texto anterior + " O agendamento fica indisponível até a assinatura ser ativada." |
| `src/server/painel/passos.ts` | só o comentário de `configurado`: a assinatura fica de fora porque a frase do link a cobre pela capacidade `agendar` |

`montagem.ts` já dá precedência a `indisponivel` e já omite "Nova reserva" sem `agendar`. As vitrines usam as funções reais e mudam sozinhas. Assinaturas de funções, rotas, filas e tipos não mudam.

## 3. Apoio de testes

- `tests/support/assinatura.ts`: nova `substituirAssinatura(salaoId, estado | null, campos?)`: `assinatura.deleteMany({ where: { salaoId } })` e, se `estado !== null`, `criarAssinaturaEm`. Apaga também as `encerrada`, pois o estado efetivo usa a mais recente. Só para salão sem pagamento nem transição (a FK `RESTRICT` faz falhar alto; não contornar). `criarAssinaturaEm` não muda.
- `tests/support/politica.ts`, `aplicarSituacao`: todos os casos de assinatura usam `substituirAssinatura`; `'sem_assinatura'` chama com `null` (**hoje é `return`: testaria `em_teste` em silêncio**); `'manual'` segue só marcando `suspensoManualEm`. Corrigir o comentário do cabeçalho.
- `tests/support/reserva-publica.ts`, `definirAssinatura`: usa `substituirAssinatura(salaoId, estado, { acessoAte })`.
- `tests/support/reservas.ts`, `criarCenarioReserva`: opção `assinatura?: EstadoAssinaturaTeste | null`, padrão `'em_teste'`, `null` = sem linha. Sem `testeFimEm`, para não depender do relógio (o estado efetivo não o lê). Os wrappers (`criarCenario`, `criarCenarioTres`) devem repassar a opção.
- `criarSalaoCompleto`, `criarSalaoSemAssinatura` e `disponibilidade/apoio.ts` **não mudam**.
- E2E: `prisma/seed/complemento-e2e.ts`, `base()`: `assinatura: 'em_teste'`. `e2e-suspenso` herda e segue indisponível (`suspenso_manual_em` prevalece). Seed A e B não mudam.

## 4. Testes a atualizar

**Inverter ou ampliar:**

| Arquivo | O que passa a afirmar | CA |
|---|---|---|
| `src/domain/assinatura/estado-efetivo.test.ts` | `sem_assinatura` igual a `pendente`, com as 6 capacidades escritas; oráculo literal das outras 7 | 1 |
| `src/server/assinatura/{aviso,politica-operacao}.test.ts` | textos exatos por papel, link só do gestor; negada só `agendar` | 6, 8 |
| `src/server/painel/passos.test.ts` | nome do caso (:63) e, em :129, "tudo feito" equivale a `agendar`, sem exceção | 9 |
| `src/app/painel/_inicio/montagem.test.ts` | :235, :250-251 e :290-302: texto novo, `indisponivel`, `novaReserva` nula | 9 |
| `src/app/painel/assinatura/textos.test.ts` | apoio da RN-8 | 11 |
| `src/app/dev/{aviso-plano,painel}/page.test.tsx` | o padrão de `/dev/aviso-plano` agora tem faixa; `novo` com a frase nova | 12 |
| `tests/integration/assinatura/estado-efetivo.test.ts` | "é permissivo" vira "não agenda" | 1 |
| `tests/integration/politica/varredura.test.ts` | `sem_assinatura: ['agendar']` | 6 |
| `tests/integration/politica/reservas.test.ts` | `sem_assinatura` sai de "permitem" e entra em criar e remarcar (403, nada muda); em cancelar item, cancelar todos e marcar status (funciona, com mensagem); profissional também recebe 403; A sem assinatura × B `em_teste` | 4, 5, 13 |
| `tests/integration/politica/paginas.test.ts` | faixa de `sem_assinatura`, gestor e profissional | 8 |
| `tests/integration/painel/{pagina,tester-d054}.test.ts` | "0 de 4" com `indisponivel`; `['sem_assinatura', false]` no oráculo | 9, 10 |
| `tests/integration/reserva-publica/{servico,pagina}.test.ts` | caso "sem assinatura": envio `indisponivel` sem linha nova; GET com `s`, `data` e `h0` responde o perfil, sem formulário | 2, 3 |
| `tests/integration/seed/fixtures-e2e.test.ts` | os 8 `e2e-reservas-N` em `em_teste` e com agendamento disponível | 14 |
| `e2e/aviso-plano.spec.ts` | `sem_assinatura` vai de `SEM_FAIXA` para `TEXTOS` | 12 |
| `e2e/painel-inicio.spec.ts`, `e2e/assinatura.spec.ts` | textos novos em `novo` e `sem_assinatura`; axe e rolagem já cobertos | 12 |

**Novo:** `tests/integration/assinatura/libera-reservas.test.ts` (CA-7), com `criarCenarioReserva({ assinatura: null })` e o provedor simulado: recusada → `iniciarAssinatura` (`pendente`) → recusada → `autorizar` + `consultarRetorno` → `criada`, sem gravar estado à mão.

**Conferir (devem passar sem mudança):** `agendamento.test.ts` (lê a tabela), `painel/leitura.test.ts`, `seed.test.ts`, `ConteudoDaAssinatura.test.tsx`.

**Descobrir os demais**, com o PostgreSQL no ar, uma área por vez:

```
npm run test:unit
for a in politica painel assinatura reservas reserva-publica protecao agenda mensagens avaliacoes clientes seed; do
  npx vitest run --project integration tests/integration/$a || echo "FALHOU $a"; done
```

Triagem: (a) `salao_indisponivel`, `indisponivel` ou 403 num teste que não trata de assinatura → o cenário declara `em_teste`; (b) `23505` em `assinatura_vigente_por_salao_uniq` → usar `substituirAssinatura`; (c) afirma a regra antiga → inverter; (d) qualquer outra falha é possível defeito: investigar. Proibido injetar `politica`, afrouxar ou apagar asserção.

## 5. Documentação

- `README.md`: "Agendamento indisponível" (:710; `sem_assinatura` bloqueia), introdução e tabela da seção D-038 (:796; "sem assinatura" passa à linha de `pendente`), "Faixa do painel" (:803; sem faixa só em `em_teste` e `ativa`) e, em "PENDENTE DE VALIDAÇÃO NO SANDBOX", o aviso R-1.
- `CLAUDE.md`: parágrafo D-059 em "Project status" (antes da frase do `PLAN.md`) e "(superseded by D-059: …)" em D-026 ("no `assinatura` row = available"), D-038 (matriz) e D-040 ("`sem_assinatura` keeps all capacities by decision").
- `docs/demandas/D-054/spec.md`: nota "substituído pela D-059" em RN-20, RN-24, CA-1, CA-7 e S-1. Specs D-038 e D-040 ficam como histórico. `PLAN.md` já é compatível.
- **Não tocar:** landing (`src/app/page.tsx`), marca, preço e promoção (D-053, outra branch).

## 6. Invariantes

- **Escopo por salão:** a política lê só o salão do contexto; CA-13 prova. **Sobreposição, UTC e fuso, soft delete, anonimização:** sem mudança; `lgpd` continua liberada.
- **Somente leitura do suspenso:** inalterada; a suspensão manual prevalece. **Adaptadores e webhooks:** sem mudança; a ativação segue só por `aplicarEventoAssinatura`.
- **Mensagens:** cancelar continua gerando `cancelamento` (CA-5). **Auditoria do super admin:** não se aplica.

## 7. Riscos

- **R-1 (alto, de publicação):** o Mercado Pago real não foi validado; se a ativação falhar, nenhum salão novo recebe reservas. Validar no sandbox antes de publicar. Não bloqueia o merge.
- **R-2:** salões atuais sem assinatura param no deploy (decisão do dono). Contar antes, só leitura: `SELECT count(*) FROM salao s WHERE NOT EXISTS (SELECT 1 FROM assinatura a WHERE a.salao_id = s.id)`. Reverter é voltar o código; não há dado a desfazer.
- **R-3:** teste que passa testando `em_teste` por engano. Mitigação: seção 3 e a prova de mutação da T-2.
- **R-4:** conflito de texto com a D-053 em `README.md` e `CLAUDE.md`: edições pontuais, sem reformatar.

## 8. Tarefas (um desenvolvedor, em sequência, sem paralelismo)

| Tarefa | Arquivos | Critério de conclusão |
|---|---|---|
| **T-1** Apoio de testes, com a regra **antiga** ainda em vigor | `tests/support/{assinatura,politica,reserva-publica,reservas}.ts`, wrappers `apoio.ts` se necessário, `prisma/seed/complemento-e2e.ts`, `fixtures-e2e.test.ts` | as áreas da seção 4 passam sem alterar asserção (prova que o apoio é neutro); teste que dependia de não haver linha declara `assinatura: null` |
| **T-2** Regra e textos (depende de T-1) | os 5 arquivos da seção 2 e os testes da seção 4 (unidade e integração), mais `libera-reservas.test.ts` | CA-1 a CA-11 e CA-13 verdes; voltar `sem_assinatura` a `TUDO` faz falhar `politica`, `painel` e `reserva-publica` (registrar e desfazer) |
| **T-3** Varredura (depende de T-2) | só testes achados pela triagem | todas as áreas verdes; lista e classe (a, b, c) de cada um em `dev.md` |
| **T-4** E2E (depende de T-3) | os 3 specs da seção 4 | `npm run test:e2e` completo verde, incluindo `publico-*.spec.ts` (CA-12, CA-14) |
| **T-5** Documentos e gates (depende de T-4) | seção 5 e `docs/demandas/D-059/dev.md` | CA-15; `lint`, `typecheck`, `build` e `test:coverage` (≥ 90%) verdes; estabilidade ×10 de `reservas/concorrencia` e `reserva-publica/concorrencia` |

Cobertura: a produção ganha um único ramo (`aviso.ts`), coberto na unidade.
