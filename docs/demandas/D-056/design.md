# D-056: lembrete de horário por WhatsApp (desenho técnico)

Bases: `lider.md` (última seção prevalece), `spec.md`, `dba.md` (migrações, índice, plano: não repetidos aqui).

## 1. Solução
Cron `lembretes` (5 min) lista reservas na janela; para cada uma, **uma transação** reavalia com o mesmo SQL e registra pelo outbox existente (`registrarMensagem`), e só depois do commit enfileira em `whatsapp-reserva`. T1 revalida vigência, prazo e consentimento. Sem rota, ação ou tela nova.

Descartadas: job futuro ao marcar (exigiria reagendar em cada operação); INSERT em lote pela varredura (duplicaria elegibilidade e chave); trava na reserva (F-1 já resolvido, §3.2).

**Dispensas.** web-designer: só muda texto de rótulo em componentes existentes. DevOps: as variáveis chegam a app e worker por `env_file`; compose, imagem e CI não mudam. **DBA acionado**: migrações `20261229000000_tipo_mensagem_lembrete` e `20261229000100_reserva_confirmada_inicio` (índice parcial `reserva_confirmada_inicio_idx`).

## 2. Decisões de desenho
- **D-1, limite do prazo:** o lembrete vale enquanto `agora < inicio` **e** `agora < inicio − A + T`. É o complemento exato da janela de criação (`inicio > agora + A − T`), como pede a CA-16. O `lider.md` escreveu `agora > …` para encerrar; difere só no instante de igualdade.
- **D-2, revisão vem da reavaliação:** `registrarMensagem` recebe `revisao` pronta para `lembrete`, lida no MESMO comando que reavaliou. Se ela fosse relida depois, uma remarcação entre os dois comandos reabriria o F-1.
- **D-3:** `VERSAO_COM_LEMBRETE = '2026-12-30'` (sem sufixo): aceita `2026-12-30-provisorio` e posteriores, recusa `2026-12-29-provisorio`. Não muda quando `VERSAO_TERMOS` mudar.
- **D-4:** a referência é `reserva.inicio` em todo lugar. Com `inicio > agora` nenhum item pode estar concluído, então ela é o primeiro item confirmado.
- **D-5:** sem consentimento, o lembrete usa sempre `sem_consentimento_lembrete` (vale para quem nunca aceitou e para quem aceitou a versão antiga).
- **D-6:** reenvio do super admin não muda: devolve a `pendente` e o T1 encerra em `fora_do_prazo`. A tela diz "Reenvio solicitado" e a situação muda em seguida (aceito).

## 3. Interfaces e SQL
### 3.1 Janela (pura) — `src/server/mensagens/prazo-lembrete.ts` (novo) e `config.ts`
```ts
// config.ts
export const TOLERANCIA_LEMBRETE_MS = 10_800_000; // 3 h (L-4, L-5, F-2)
export const LOTE_LEMBRETES = 500;
// prazo-lembrete.ts (JanelaLembrete é declarado em repos/tipos.ts: repos não importa mensagens)
export type JanelaLembrete = { depoisDe: Date; ate: Date; carenciaMs: number };
export function janelaDoLembrete(agora: Date, antecedenciaMs: number): JanelaLembrete;
//   depoisDe = max(agora, agora + A − T); ate = agora + A; carenciaMs = A + T
export function lembreteForaDoPrazo(inicio: Date, agora: Date, antecedenciaMs: number): boolean; // D-1
```

### 3.2 Varredura — fragmento único em `src/server/repos/mensagem.ts`
```ts
/** Aliases fixos r e li. Literais 'confirmado'/'lembrete' nunca viram parâmetro (índice parcial). */
export const candidatasALembrete = (j: JanelaLembrete): Prisma.Sql => Prisma.sql`
  FROM reserva r
  CROSS JOIN LATERAL (
    SELECT max(i.revisao)::int AS revisao, max(i.atualizado_em) AS atualizado_em
      FROM reserva_item i
     WHERE i.salao_id = r.salao_id AND i.reserva_id = r.id AND i.status = 'confirmado') li
 WHERE r.status = 'confirmado' AND r.inicio > ${j.depoisDe}::timestamptz AND r.inicio <= ${j.ate}::timestamptz
   AND li.atualizado_em <= r.inicio - ${j.carenciaMs}::int * interval '1 millisecond'
   AND NOT EXISTS (SELECT 1 FROM mensagem m
                    WHERE m.salao_id = r.salao_id AND m.reserva_id = r.id
                      AND m.tipo = 'lembrete' AND m.revisao >= li.revisao)`;
```
- `RepoMensagemSistema.listarCandidatasALembrete(j, limite): Promise<{ salaoId; reservaId }[]>`: `SELECT r.salao_id, r.id <fragmento> ORDER BY r.inicio, r.id LIMIT ${limite}::int`.
- `RepoMensagem.revisaoParaLembrete(ctx, reservaId, j): Promise<number | null>`: `SELECT li.revisao <fragmento> AND r.id = $ AND r.salao_id = $`. `null` = deixou de ser candidata. Id que não é UUID → `NaoEncontrado`. Outro salão → `null`.

### 3.3 Serviço — `src/server/mensagens/lembretes.ts` (novo)
```ts
export type ResumoLembretes = { examinadas: number; registradas: number; ignoradas: number; falhas: number };
export function varrerLembretes(agora: Date, deps: {
  antecedenciaMs: number; sistema?: RepoMensagemSistema; enfileirar?: DependenciasEnfileirar['enfileirar'];
  log?: (evento: string, campos: Record<string, string | number>) => void; sinal?: AbortSignal;
  aposListar?: (reservaId: string) => Promise<void>; // só testes (CA-11, CA-14)
}): Promise<ResumoLembretes>;
```
Por reserva: `aposListar` → `emTransacao(r => { revisao = revisaoParaLembrete; null ⇒ ignorada; registrarMensagem(contextoDeSistema(salaoId, 'worker-lembretes'), { reservaId, tipo: 'lembrete', revisao }, agora, r) })` → `enfileirarMensagens([registro])`. `criada = false` conta como ignorada. Erro: `lembrete.registro_falhou { salaoId, reservaId }` (nunca a causa) e segue. `sinal.aborted` interrompe o laço. Ao fim, `lembrete.varredura` com as contagens.

### 3.4 Ordem de travas (cabeçalho de `repos/servico.ts`)
Listagem e reavaliação: nenhuma trava. Registro: cliente `FOR KEY SHARE` → `INSERT mensagem` (a FK toma `FOR KEY SHARE` na reserva). É subconjunto da ordem canônica, sem ciclo. Se uma remarcação já segura a reserva, o INSERT espera e grava a revisão antiga; essa linha fica `pendente` obsoleta e o T1 a encerra (`substituida/obsoleta`); a revisão nova terá o seu lembrete.

### 3.5 Mudanças no pipeline
| Arquivo | Mudança |
|---|---|
| `integrations/whatsapp/port.ts`, `repos/tipos.ts` | 5º valor, `'lembrete'` **no fim** (ordem do enum) |
| `mensagens/tipos.ts` | `CODIGOS_ERRO`: `foraDoPrazo: 'fora_do_prazo'`, `semConsentimentoLembrete: 'sem_consentimento_lembrete'` |
| `mensagens/registrar.ts` | entrada ganha `revisao?: number`: obrigatória (inteiro ≥ 0) para `lembrete` e proibida nos demais, senão `RangeError` antes do banco; `reservaItemId` segue proibido |
| `mensagens/elegibilidade.ts` | entrada ganha `consentimentoLembrete: boolean`; vigência: `r.status === 'confirmado' && !itens.some(i => i.status === 'confirmado' && i.revisao > m.revisao)` |
| `repos/mensagem.ts` | `PREDICADO_VIGENTE` ganha `OR (m.tipo = 'lembrete' AND r.status = 'confirmado' AND NOT EXISTS (… vi.status = 'confirmado' AND vi.revisao > m.revisao))`. A falha na agenda (D-043) e `substituirNaoVigentes` herdam |
| `repos/mensagem.ts` e `mensagem-sistema.ts` | os dois LATERAL de consentimento projetam `consentimento_lembrete` pelo fragmento único `CONSENTIU_LEMBRETE` (alias `k`): `bool_or(k.finalidade = 'mensagens_reserva' AND k.versao_termos ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' AND k.versao_termos COLLATE "C" >= ${VERSAO_COM_LEMBRETE}::text COLLATE "C")` |
| `repos/tipos.ts`, `mensagem-sistema.ts` | `ContextoDeRegistroDTO` e `ContextoDeEnvio` ganham `consentimentoLembrete`; `ContextoDeEnvio.reserva` ganha `inicio: Date` |
| `mensagens/envio.ts` | `decidirNoEnvio(c, { agora, antecedenciaMs })`: anonimizada → vigência → (`lembrete` e fora do prazo ⇒ `nao_enviada/fora_do_prazo`) → consentimento. `DependenciasEnvio` ganha `antecedenciaLembreteMs: () => number`. O mesmo `agora` vai a `iniciarEnvio` e à decisão, por closure |
| `mensagens/parametros.ts` | `lembrete` → `{ salao, data, itens }`, mesmo formato da confirmação, mas só itens `confirmado` |
| `mensagens/rotulos.ts` | `Lembrete` (masculino, sem número); motivos `sem_consentimento_lembrete`: "A cliente ainda não autorizou lembretes." e `fora_do_prazo`: "O prazo do lembrete já tinha passado."; os dois só em `nao_enviada` |
| `admin/rotulos-admin.ts` | `TIPOS_MENSAGEM` e `TIPOS` (o filtro da fila deriva daí) |
| `repos/reserva.ts` `criarItens` | 4º parâmetro `agora: Date`, gravado em `atualizado_em`; `criar-reserva.ts` passa `entrada.agora` (premissa da L-5) |
| `config/termos.ts`, `termos-documentos.ts` (l. 48 e 85) | nova versão e vigência, `VERSAO_COM_LEMBRETE`; "confirmação, lembrete, remarcação e cancelamento" nos três trechos |
| `integrations/whatsapp/ambiente.ts`, `mapeamento.ts` | `WHATSAPP_TEMPLATE_LEMBRETE` em `CHAVES`, `ModeloConfigurado` e `VARIAVEL_DO_MODELO`; `ORDEM_PARAMETROS.lembrete = ['salao','data','itens']`. `real.ts` e `simulado.ts` não mudam (`sim_whatsapp_chamada.modelo` é texto) |
| `server/env.ts` | `LEMBRETE_ANTECEDENCIA_HORAS: inteiroEntre(1, 72).default(24)` e `lerAntecedenciaLembreteMs(fonte)`, no molde de `lerProtecao` |

### 3.6 Worker
- `queue/filas.ts`: `lembretes: 'lembretes'`, `exclusive`, chave opcional, payload `{}`.
- `worker/antecedencia-lembrete.ts` (novo): lê `process.env` por `lerAntecedenciaLembreteMs`. Fica fora de `mensagens/` e dos handlers porque `estrutura.test.ts` proíbe `process.env` neles.
- `worker/handlers/lembretes.ts` (novo): `criarLembretes(deps)`, cron `*/5 * * * *`, chama `varrerLembretes` com `ctx.sinal` e `ctx.log`. `registry.ts`: entra **por último** (o teste de início fixa a ordem). `whatsapp-reserva.ts`: passa `antecedenciaLembreteMs`.

## 4. Invariantes
- **Escopo por salão:** a listagem é de sistema e só devolve ids; o resto usa `contextoDeSistema(salaoId)` da linha.
- **Exclusion, soft delete, auditoria do admin, webhook:** não afetados. O lembrete nunca escreve em `reserva`/`reserva_item`; o reenvio já é auditado (D-045).
- **UTC e fuso:** a varredura compara instantes; o fuso do salão só entra no texto, por `format.ts`.
- **Adaptadores:** só pela porta. **Idempotência:** `reserva:lembrete:revisao`, `ON CONFLICT DO NOTHING`.
- **Anonimização:** `anonimizarDaCliente` já cobre qualquer tipo; anonimizada antes do registro nasce `cancelada_anonimizacao`.
- **Salão suspenso:** lembra (L-12); o pipeline não consulta `politicaDeOperacao`.

## 5. Riscos
- **R-1:** em modo real, app e worker não sobem sem `WHATSAPP_TEMPLATE_LEMBRETE`. Aprovar o modelo na Meta antes de publicar (README).
- **R-2:** na estreia, quase toda reserva gera uma linha `nao_enviada` (aceite antigo). Esperado; não volta a ser candidata.
- **R-3:** o worker novo antes da migração falha o job e tenta no ciclo seguinte; só a app migra.
- **R-4:** duplicata por timeout na Meta (D-047) vale também aqui. **R-5:** `A` fora de 24/48/72 pode avisar de madrugada (documentar, F-6).

## 6. O que quebra com o 5º tipo
**Tipagem** (`Record` por modelo ou contexto): `whatsapp/{mapeamento,real,tester-d047,ambiente}.test.ts`, `integrations/registry.test.ts` (l. 170, 203, 217), `env.test.ts` (l. 27, 36, 218), `mensagens/{envio,registrar,elegibilidade,rotulos}.test.ts`, `worker/handlers/whatsapp-reserva.test.ts`, `tests/integration/mensagens/{repos,migracao}.test.ts`, `integracoes/whatsapp-real.test.ts`, `tests/support/mensagens.ts` (`TipoMsg`).
**Listas de modelos e tipos:** `port.test.ts:22`; `mensagens/{elegibilidade,rotulos}.test.ts` (`TIPOS` e tupla de 4); `tests/integration/mensagens/{vigencia,isolamento,registro}.test.ts`; `agenda/falha-mensagem.test.ts:171`; `db/drift.test.ts:83`; `src/app/dev/mensagens-reserva/page.tsx:28`; `src/app/dev/admin-mensagens/demonstracao.ts:17`.
**`'lembrete'` usado hoje como tipo INVÁLIDO** (trocar por `'promocao'`): `port.test.ts:43`, `whatsapp-simulado.test.ts:158`, `db/mensagem-reconciliacao.test.ts:57`.
**Variáveis exigidas no modo real:** `check-env.test.ts:77`, `env.test.ts:227`, `registry.test.ts:203`, `worker/iniciar.test.ts:341`, `ambiente.test.ts:40`, `tester-d047.test.ts:103`, `documentacao.test.ts:157`.
**Filas (de 5 para 6):** `queue/filas.test.ts:21`, `worker/iniciar.test.ts:133,169-213`, `worker/handlers/handlers.test.ts:22`, `tests/integration/worker/{ponta-a-ponta:69,75,agendamentos:48-85}.test.ts`.
**Contagens da vitrine (28 → 35):** `dev/mensagens-reserva/page.test.tsx:34`, `e2e/mensagens-situacao.spec.ts:57`, `e2e/mensagens-situacao-sem-js.spec.ts:31`. Em `/dev/admin-mensagens` o total segue 47; reconferir os filtros.
**Contratos alterados:** `envio.test.ts:105` (passa a `expect.any(Function)`) e `:237-262`; `criarItens` em `tests/integration/tenant/{contextos,transacao,isolamento}.test.ts` e `repos/reserva-itens.test.ts`; `mensagens/estrutura.test.ts` (incluir `lembretes.ts` nas listas de handlers; o `.env.example` não pode conter "mensagem" no singular).
**Migrações:** `harness/template.test.ts:35`, `drift.test.ts` (l. 160-185 índices, 475-491 migrações); `migracao-itens.test.ts:209` seleciona "anteriores" por `!== MIGRACAO`: trocar por `n < MIGRACAO`. As cópias do predicado ali são retrato da D-050 e não mudam; a de `planos-itens.test.ts:175` acompanha o predicado novo.
**Versão dos termos:** `termos.test.ts` (entrada nova; antigas intactas; "lembrete" nos termos exigidos). `versao-de-teste` (`factories.ts:301`, `support/mensagens.ts:113`) continua para os outros tipos; `criarCenarioMensagem` ganha `versaoTermos?`.
**Documentação:** `documentacao.test.ts:148` ("4 templates aprovados"), `:167`, `:172` e a paridade README × `.env.example`.
Não muda: a página inicial, cujo teste proíbe a palavra "lembrete" (L-14).

## 7. Testes por CA
- **Unidade:** CA-3, 16 (limites), 17, 21 (regra pura), 23, 29, 31, 32; `prazo-lembrete` × janela em propriedade (candidata ⇔ não fora do prazo).
- **Integração (PostgreSQL):** `tests/integration/mensagens/lembretes.test.ts` (CA-1, 2, 4 a 14, 19 a 22, 24, 25, 27); `lembretes-envio.test.ts` (CA-10, 12, 14 a 18, 22, com pg-boss real e simulado); `lembretes-concorrencia.test.ts` (CA-26, 10 rodadas; anonimização × registro; remarcação × registro com `pg_stat_activity`); `vigencia.test.ts` (CA-30); CA-28 no teste de plano indicado em `dba.md`.
- **E2E (vitrines, axe):** CA-31. **Documentação:** CA-33.
- CA-24 em `TZ=UTC` e `TZ=America/Sao_Paulo`. Arquivos novos nascem com teste próprio (cobertura ≥ 90%).

## 8. Tarefas (um desenvolvedor, em sequência)
Depende do DBA concluir as duas migrações e `dba.md`. O schema já tem o valor, então o typecheck fica vermelho até a T-1.

| T | Entrega | Arquivos | CA | Pronto quando |
|---|---|---|---|---|
| **T-1** | Tipo, porta, adaptador, env, termos | `port`, `ambiente`, `mapeamento`, `env.ts`, `.env.example`, `config/termos*`, `repos/tipos.ts`, `mensagens/tipos.ts`, rótulos, `rotulos-admin.ts`, `tests/support/mensagens.ts` e os testes do §6 desses módulos | 3, 21, 23, 29 | unidade desses módulos verde |
| **T-2** | Pipeline: vigência, elegibilidade, parâmetros, registro, T1, `criarItens` | `mensagens/{config,prazo-lembrete,elegibilidade,parametros,registrar,envio}.ts`, `repos/{mensagem,mensagem-sistema,reserva}.ts`, `criar-reserva.ts`, `worker/antecedencia-lembrete.ts`, `handlers/whatsapp-reserva.ts`, testes | 10, 12, 15 a 17, 19, 21, 22, 30, 32 | typecheck verde; `mensagens/` e `reservas/` verdes |
| **T-3** | Varredura e worker | `mensagens/lembretes.ts`, `queue/filas.ts`, `handlers/{lembretes,registry}.ts`, cabeçalho de `repos/servico.ts`, testes de fila e worker | 1, 2, 4 a 9, 11 a 14, 18, 20, 24 a 28 | testes novos verdes; concorrência 10 de 10 |
| **T-4** | Vitrines e E2E | `src/app/dev/{mensagens-reserva,admin-mensagens}/**`, E2E do §6 | 31 | E2E e axe verdes |
| **T-5** | Documentação | `README.md`, `PLAN.md`, `CLAUDE.md`, `docs/{whatsapp-templates,trinks-alinhamento,GUIA_TESTES_LOCAIS}.md`, `documentacao.test.ts` | 33 | `documentacao.test.ts` verde |
| **T-6** | Fecho | só correções | todos | lint, typecheck, build, `test:coverage` e E2E completo; `dev.md` escrito |

T-1 e T-2 fecham juntas o typecheck: não rodar o gate completo entre elas. Testes de migração, drift e plano que o DBA não tiver ajustado (conferir em `dba.md`) entram na T-3.
