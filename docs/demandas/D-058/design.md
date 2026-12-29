# D-058: Remarcar pelo link (design)
Autor: arquiteto-software. Entradas: `spec.md`, `web-design.md`, código em `d67c253`. Sem ferramenta, dependência ou variável nova.

## 1. Resumo
Um link determinístico (HMAC, sem tabela) dá a uma pessoa acesso a **uma** reserva. A página usa os passos do fluxo público (D-050/D-051) com os serviços fixados pela reserva. O envio chama uma operação nova, irmã de `remarcar.ts`, que move a visita inteira numa transação e grava uma linha em `reserva_remarcacao_cliente`. Essa linha serve à marca do painel, ao limite diário e ao e-mail.

### Decisões
| # | Decisão | Motivo |
|---|---|---|
| DD-1 | Tabela `reserva_remarcacao_cliente` com `antes` **e `depois`**, cada item com `{itemId, servicoId, profissionalId, inicio, fim}`. | **Ajuste à decisão A do líder.** Se só houvesse `antes`, o "depois" viria do estado atual, que pode já ser de outra mudança (segunda remarcação ou equipe) quando o job rodar; a CA-18 falharia. `servicoId` e `fim` entram porque a equipe pode trocar o serviço do item depois. Só ids e instantes. |
| DD-2 | Mover em dois comandos na mesma transação (§4.2). | As exclusions são imediatas; um só UPDATE com troca de lugar falha (provado no §4.3). |
| DD-3 | `carregarPasso` e a reescolha do fluxo público são reaproveitados com um `ajuste` opcional; os serviços vêm do snapshot dos itens. | Nenhuma segunda regra de disponibilidade, de régua ou de passo. |
| DD-4 | Um único view-model serializável, `VisaoRemarcacao`, sai do GET e também da ação. | Todas as respostas do POST (§4.7 do web-design) usam o mesmo renderizador, com e sem JavaScript. |
| DD-5 | "Hoje" do limite diário é contado em TypeScript (`partesLocais`) sobre instantes lidos por SQL. | `tempo/fuso.ts` continua sendo a única conversão de fuso. |
| DD-6 | O e-mail não ganha coluna de "enviado" nem cron. | Uma linha gera um job (`singletonKey` = id da linha). A marca no painel cobre a perda na fila. |
| DD-7 | Fora de `reserva_item`, o conflito com a equipe é decidido só pela `revisao`. | Marcar status não sobe a revisão, mas é pego pela reconferência da situação. |

Descartados: exclusions `DEFERRABLE` (recriação com trava, e o 23P01 só apareceria no commit, fora do ponto que já o traduz); ordenar UPDATEs item a item (não resolve ciclo); apagar e reinserir itens (quebra a FK de `mensagem` e o D-050); payload com o "antes" (contrato das filas); `rate_limit_janela` (a limpeza apaga).

## 2. Componentes
**Novos**
- `src/config/remarcacao.ts`: `ANTECEDENCIA_REMARCACAO_MS` (2 h), `LIMITE_REMARCACOES_POR_DIA` (5). Client-safe; o texto "2 horas" e "5 vezes" saem daqui.
- `src/server/remarcacao-publica/` (sem `next/*`, sem `'use server'`): `tipos.ts` (client-safe: visões, textos, `TEXTO_CONFIRMACAO = 'Plim, marcado!'` com comentário "trocar por `siteConfig.confirmacao` quando o PR 115 entrar"), `token.ts`, `link.ts`, `situacao.ts` (pura), `passos.ts` (puro: leitura dos parâmetros e hrefs sem `s`), `visao.ts` (monta a `VisaoRemarcacao`), `servico.ts` (GET e envio), `email.ts` (puro: assunto e texto), `aviso.ts` (envio pelo worker).
- `src/server/reservas/remarcar-visita.ts`: a operação transacional.
- `src/server/repos/remarcacao-cliente.ts`: `Repos.remarcacoesCliente`.
- `src/worker/handlers/aviso-remarcacao.ts`.
- `src/app/(publico)/[slug]/remarcar/[token]/`: `page.tsx`, `acoes.ts`, `formulario.ts`, `TelaRemarcar.tsx` (cliente) e partes, `faixa.ts`, `Remarcar.module.css`.
- `src/app/dev/remarcar/` (`page.tsx`, `demonstracao.ts`).
- `prisma/migrations/20261230120000_reserva_remarcacao_cliente/`.

**Alterados (mudança pequena)**: `prisma/schema.prisma`; `repos/index.ts`; `repos/reserva-alteracao.ts` (`moverItens`); `repos/disponibilidade.ts`; `disponibilidade/{tipos,validacao,servico}.ts`; `reserva-publica/{pagina,reescolha}.ts`; `reservas/alteracao-comum.ts` (tipos); `queue/filas.ts`; `worker/handlers/registry.ts`; `repos/agenda.ts`, `agenda/{tipos,montagem}.ts`; `painel/agenda/_componentes/{Eventos,ListaDaSemana,DetalheDaReserva}.tsx` e `Agenda.module.css`; `dev/agenda`; `config/navegacao.ts`; `next.config.ts`; `e2e/suporte/preparar-banco.ts`.

**Não tocar**: `LinkBotao`, `RoteiroDoDia`, `reserva-publica/passos.ts` (PR 117), `FormularioDados.tsx` e `src/lib/site.ts` (PR 115), `mensagens/**` e `whatsapp-reserva.ts` (D-056), `/avaliar`. O telefone de `so_consulta` e "Escolher outro dia" são `<a>` com classe em `Remarcar.module.css` usando só tokens.

## 3. Interfaces
### 3.1 Token e link
```ts
gerarTokenRemarcacao(segredo, salaoId, reservaId): string          // base64url( uuid[16] || HMAC-SHA256[32] ) = 64 caracteres
// mensagem do HMAC: `remarcacao-publica:${salaoId}:${reservaId}` (ids em minúsculas); segredo: segredoDeAvaliacao()
lerTokenRemarcacao(t: unknown): { reservaId: string; mac: Buffer } | null   // só formato /^[A-Za-z0-9_-]{64}$/
conferirTokenRemarcacao(segredo, salaoId, lido): boolean           // timingSafeEqual
gerarLinkRemarcacao(ctx: SistemaContext, reservaId: string, deps?: { agora?; segredo?; appUrl?; politica? }): Promise<string | null>
```
Ordem no GET e no POST: limite por IP → formato do token → `slugPlausivel` + `resolverSalaoPorSlug` (histórico aceito, sem redirecionar) → HMAC → leitura da reserva. O token de avaliação tem 43 caracteres e outro prefixo: nunca vale aqui.

`ROTAS.remarcar(slug, token)`, excluída de `SEGMENTOS_RESERVADOS` como `avaliar`. `next.config.ts`: `/:slug/remarcar/:token` com os três cabeçalhos da entrada de `avaliar`.

### 3.2 Leitura e situação
```ts
// repos/remarcacao-cliente.ts (todos com exigirEscopo)
lerEstado(ctx, reservaId, agora): Promise<EstadoDaVisita | null>   // UMA instrução; null = não existe no salão
travarCliente: usa o de reservasAlteracao (FOR KEY SHARE)
registrar(ctx, { reservaId, revisao, antes, depois, agora }): Promise<{ id: string }>   // criado_em = agora
lerAviso(ctx, remarcacaoId): Promise<DadosDoAviso | null>          // linha + salão (nome, fuso) + gestor (nome, e-mail se confirmado) + nomes por id

type EstadoDaVisita = { reservaId; clienteId; status; revisao; clienteAnonimizada: boolean; fuso: string;
  itens: ItemDaVisita[];            // todos, por (inicio, id); servicoNome/Ativo, profissionalNome/Ativo, vinculado, snapshot
  remarcacoesRecentes: Date[] };    // criado_em > agora - 2 dias

// situacao.ts (pura)
type Causa = 'prazo' | 'status_dos_itens' | 'salao' | 'oferta' | 'limite_diario';
avaliarSituacao(e: EstadoDaVisita | null, d: { agora: Date; podeAgendar: boolean }):
  { situacao: 'invalido' } | { situacao: 'so_consulta'; causa: Causa } | { situacao: 'alteravel' }
```
- `invalido`: nulo, anonimizada, `status <> 'confirmado'` (derivado) ou `agora >= início` da visita. `prazo`: `agora > início − 2 h`. As causas são testadas na ordem do tipo; o texto genérico cobre `status_dos_itens`, `salao` e `oferta`.
- `gerarLinkRemarcacao` devolve a URL em `alteravel`, `oferta` e `limite_diario`, e `null` nos demais (RN-2). É a mesma função, sem segunda regra.
- `lerEstado` não projeta nome nem telefone da pessoa. Página, envio e gerador usam `contextoDeSistema(salaoId, 'remarcacao_publica')`.
- `podeAgendar` = `politicaDeOperacao(ctx, 'agendar', agora)` (falha fechada).
- Telefone do salão: `lerPerfilPublico` (`telefoneE164`, senão `whatsappE164`, senão nenhum).

### 3.3 Disponibilidade (compatível)
```ts
// EntradaDisponibilidadePorServico ganha:
ignorarReservaId?: string;                                  // itens dessa reserva não ocupam
duracaoMinPorServico?: Readonly<Record<string, number>>;    // snapshot; inteiro 1..1440, chaves em servicoIds
// RepoDisponibilidade.ocupacoes(ctx, ids, periodo, ignorarReservaId?: string)
// consultaOcupacoes(salaoId, ids, periodo, ignorarReservaId?: string)
```
- Em `consultarDisponibilidadePorServico`, a duração é trocada **uma vez**, logo após `servicosOfertaveis`; `escolhidos`, cálculo e DTO usam o valor trocado. Valor inválido: `calculo_invalido`.
- Em `consultaOcupacoes`, o filtro `AND i.reserva_id <> …::uuid` é um fragmento concatenado ao fim da linha do `tstzrange`, `Prisma.empty` quando ausente. O texto e os valores padrão ficam **idênticos** (teste compara `.sql` e `.values` com o texto congelado). Literais e expressão da exclusion não mudam. Continuam 6 instruções.
- `carregarPasso` (campo opcional `ajuste?: { ignorarReservaId; duracaoMinPorServico }` do `Contexto`) repassa o ajuste às suas três chamadas (passo, dados e `carregarFaixa`). Em `reescolha.ts`, o miolo depois do limite vira `calcularReescolha(ctx, selecao, agora, { reabrir?, ajuste? })`; `reescolhaDosItens` passa a chamá-lo, com o mesmo contrato.

### 3.4 Visão (GET)
`remarcacao-publica/passos.ts` monta os parâmetros para `lerPasso`: `s` = serviços dos itens não cancelados por `(inicio, id)`, ignorando `s`, `aviso` e `alterar=servicos` da URL. `de` ausente recebe a data atual da visita; se ela passar da janela, fica ausente (semana de hoje). Depois `carregarPasso(ctxPublico, passo, { servicos: snapshot, equipe, regras, agora, ajuste })`. Conversões:
- `'dia'` e `'servico'` → telas 4.1 e 4.2. Pré-seleção do horário atual (2+ serviços, mesmo dia, ainda oferecido, sem escolha na URL) é um pós-processamento puro.
- `'dados'` → conferência (4.3), ou `sem_mudanca` se igual ao atual. `'servicos'` (oferta mudou no meio) → `so_consulta`.
- Hrefs: os de `reserva-publica/passos.ts` com `s` omitido (`montarHref(base, { ...q, s: undefined })`) e âncora `#remarcar`. `faixa.ts` parte de `propsDaFaixa` e troca hrefs e textos.

O DTO enviado ao cliente não leva preço nem duração (RN-7, critério 6). Fim só no roteiro da reserva atual e do sucesso.

SQL por GET alterável: limite 1, slug 1, estado 1, política 1, perfil 1, regras 1, equipe 1 + disponibilidade (dia 6; serviço 0 com dia 12; serviço k ≥ 1 e conferência 6). Nenhuma escrita além de `rate_limit_janela`. Limitado: 1 instrução.

### 3.5 Envio
Campos: `slug`, `token`, `revisao`, `i<k>` = id do item e `h<k>` = `<profissionalId>_<isoUTC>`. **O id do item vai junto** porque a ordem por início muda depois de remarcar; comparar por índice erraria o duplo envio. `servico.ts#enviarRemarcacao` consome `limitarPorIp(ip, 'reserva')`, confere token e chama:
```ts
remarcarVisita(ctx: SistemaContext, e: { reservaId; revisaoVista: number; itens: { itemId; profissionalId; inicio: Date }[] }, agora: Date,
  deps?: { politica?; enfileirar?; aposTravas?; aposRevalidar? }): Promise<ResultadoRemarcarVisita>
type ResultadoRemarcarVisita =
  | { resultado: 'remarcada'; remarcacaoId: string; revisao: number }
  | { resultado: 'repetida' } | { resultado: 'mudou' } | { resultado: 'sem_mudanca' }
  | { resultado: 'invalido' } | { resultado: 'so_consulta'; causa: Causa }
  | { resultado: 'horario_indisponivel'; causa: 'revalidacao' | 'entre_itens' | 'oferta' | '23P01' };
```
A casca `acoes.ts` só converte `FormData` e chama o serviço, que relê o estado e devolve a `VisaoRemarcacao` (sucesso para `remarcada` e `repetida`; reescolha para `horario_indisponivel`; tela atual com aviso para `mudou`). Pedido malformado ou com conjunto de itens diferente dos não cancelados: `mudou`. A visão da ação não consome outra cota. Erro inesperado: log só com `salaoId` e código fixo, tela `falha`.

## 4. Gravação
### 4.1 Transação (ordem canônica de `repos/servico.ts`)
0. Fora dela: prévia (`lerEstado`; nula → `invalido`) e política `agendar`, como nas operações da equipe. Negada não encerra: vira `podeAgendar = false` no passo 5, para `invalido` e duplo envio terem precedência.
1. `saloes.travarParaLeitura` (`FOR SHARE`).
2. `profissionais.travarVariosParaReserva` com a união {atuais da prévia, pedidos} (`FOR NO KEY UPDATE`, ordem de id).
3. `servicos.travarParaItens` (`FOR SHARE`, ordem de id, pares pedidos). `aposTravas`.
4. `reservasAlteracao.travarCliente` (`FOR KEY SHARE`) → `travarParaAlterar` (reserva `FOR UPDATE`).
5. `lerEstado` com `r` (comando novo, enxerga o que foi confirmado). Decide **nesta ordem**:
   - situação `invalido` → `invalido`;
   - `revisao <> revisaoVista`: atual igual ao pedido → `repetida`; senão → `mudou`. Vem antes de prazo e limite: o duplo envio da 5ª remarcação ainda é sucesso;
   - `so_consulta` → causa; profissional atual fora do conjunto travado → `mudou` (defesa);
   - pedido igual ao atual → `sem_mudanca`.
6. Alvo inativo, sem vínculo ou inexistente → `oferta`. Monta posições: `fim = inicio + duracao_min` do item, `ocupado_ate = fim + intervalo` atual. `conferirItens` antes de qualquer UPDATE.
7. Uma `consultarDisponibilidadePorServico` com `r.disponibilidade`, `escolhidos`, `profissionalPorServico`, `ignorarReservaId` e `duracaoMinPorServico`; todos precisam de `horarioOferecido`. `aposRevalidar`.
8. `reservasAlteracao.moverItens` → `remarcacoesCliente.registrar` → `fecharAlteracao(revisao + 1, [{ tipo: 'remarcacao', reservaItemId: null }])`, que deriva a reserva, registra a mensagem e substitui as que perderam a vigência.
9. Fora: `DesfazerAlteracao` e 23P01 (`ehConflitoDeSobreposicao`) traduzidos. Depois do commit: `enfileirarMensagens`, depois o job do e-mail num `try` que só registra `remarcacao.fila_indisponivel` com ids.

**Contexto de sistema.** Verificado no código: `registrarMensagem`, `politicaDeOperacao`, `travar*`, `reservasAlteracao.*` e `mensagens.*` já aceitam `ContextoEscopado`. Só `aplicarPolitica` e `fecharAlteracao` têm o tipo `TenantContext`; apenas `fecharAlteracao` precisa ser alargada, e ela não confere permissão. `localizarItem`, `itemTravado`, `localizarReservaParaCancelarTodos` e `remarcarItem` ficam só com `TenantContext`: a matriz da equipe não muda.

### 4.2 `moverItens(ctx, reservaId, posicoes, { revisao, agora })`
```sql
-- 1: sai do predicado das duas exclusions (provisório, invisível fora da transação)
UPDATE reserva_item SET status = 'cancelado'
 WHERE salao_id = $ AND reserva_id = $ AND id = ANY($::uuid[]) AND status = 'confirmado';
-- 2: posição final, com o literal
UPDATE reserva_item i SET profissional_id = n.profissional_id, inicio = n.inicio, fim = n.fim, ocupado_ate = n.ocupado_ate,
       encaixe = false, revisao = $::int, status = 'confirmado', atualizado_em = $agora
  FROM unnest($::uuid[], $::uuid[], $::timestamptz[], $::timestamptz[], $::timestamptz[]) AS n(id, profissional_id, inicio, fim, ocupado_ate)
 WHERE i.id = n.id AND i.salao_id = $ AND i.reserva_id = $ AND i.status = 'cancelado';
```
Os dois comandos ficam no mesmo método (o estado provisório nunca vaza para outra função) e precisam afetar exatamente N linhas cada; senão, `Error`, com rollback. Itens cancelados de verdade não estão em `posicoes`. Preço, duração e serviço não são tocados.

### 4.3 Experimento (PostgreSQL 16.16, base descartável com todas as migrações)
| Caso | Resultado |
|---|---|
| Troca de lugar num só UPDATE, mesmo profissional | 23P01 `reserva_item_sem_sobreposicao` (confirma o problema) |
| Dois comandos, troca com o mesmo profissional | 2 + 2 linhas, posições trocadas |
| Dois comandos, um item para outro profissional, cruzando posições antigas | aceito |
| Destino ocupado por outra reserva | 23P01 `reserva_item_sem_sobreposicao`; após rollback, tudo como antes |
| Destinos que se cruzam entre si, profissionais diferentes | 23P01 `reserva_item_mesma_reserva_sem_sobreposicao` (por isso `conferirItens` vem antes) |
| Leitor durante o passo 1 | vê 2 `confirmado` |
| INSERT concorrente no lugar antigo, sem a trava do profissional, durante o passo 1 | **espera** o commit e só então decide |

`reserva_item` não tem trigger; nenhum CHECK envolve `status`; as duas exclusions têm `condeferrable = false`. Nada impede a técnica.

## 5. Dados (DBA)
```sql
CREATE TABLE reserva_remarcacao_cliente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salao_id uuid NOT NULL REFERENCES salao(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  reserva_id uuid NOT NULL,
  revisao integer NOT NULL,          -- reserva.revisao depois da mudança
  antes jsonb NOT NULL, depois jsonb NOT NULL,
  criado_em timestamptz(6) NOT NULL, -- relógio injetado, sem DEFAULT
  FOREIGN KEY (salao_id, reserva_id) REFERENCES reserva(salao_id, id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE (salao_id, reserva_id, revisao),
  CHECK (revisao >= 1),
  CHECK (jsonb_typeof(antes) = 'array' AND jsonb_typeof(depois) = 'array')
);
```
Só criação, sem trava em tabela existente além da breve do ADD FK. Reversão: `DROP TABLE` (perde marcas e histórico). Sem dado pessoal: a anonimização não precisa tocá-la.

Leituras: a marca é `(SELECT max(x.criado_em) FROM reserva_remarcacao_cliente x WHERE x.salao_id = r.salao_id AND x.reserva_id = r.id)` na **mesma** instrução de `consultaAgenda` e de `detalhe` (seguem 6 na agenda). DTO: `remarcadaPeloLinkEm: Date | null`; o profissional só recebe reservas que já via.

**Perguntas ao DBA**
1. A técnica de dois comandos (§4.2/4.3) tem algum risco que o experimento não cobriu, em especial no PostgreSQL 17 do compose e no custo de versões mortas nos dois índices GiST?
2. O UNIQUE `(salao_id, reserva_id, revisao)` basta para a FK, o `max(criado_em)` por linha da agenda (até 201) e a contagem do dia, sem outro índice? Medir com 60 mil reservas.
3. O filtro `reserva_id <> $` em `consultaOcupacoes` mantém o plano com `reserva_item_sem_sobreposicao`, custom e genérico?
4. `antes`/`depois` em jsonb sem FK interna (ids nunca são apagados) é aceitável, com CHECK só de tipo? Vale limitar a 10 itens?
5. A tabela deve ser somente inserção por trigger, como `assinatura_transicao`, ou isso atrapalha a reversão e a limpeza de testes?
6. O nome e o prefixo `20261230120000` convivem com as migrações da D-056, em qualquer ordem de merge?
7. `lerEstado` (reserva + itens + serviço + profissional + vínculo + remarcações recentes) em uma instrução com `json_agg`: há ressalva de plano?

## 6. E-mail e fila
- `FILA.avisoRemarcacao = 'aviso-remarcacao'`: `exclusive`, chave obrigatória (`remarcacaoId`), payload estrito `{ salaoId: uuid, remarcacaoId: uuid }`. O salão no payload permite `contextoDeSistema` e leitura escopada.
- Handler: `lerAviso` → sem linha, sem gestor ou e-mail não confirmado: termina com log `aviso_remarcacao.sem_destino`; senão monta com `email.ts` e chama `integracoes().email.enviar`. `ErroEnvioEmail` temporário ou erro desconhecido: lança erro fixo, sem causa, para o backoff do pg-boss. Permanente ou `ErroValidacaoEmail`: log com código e conclusão. Nada de nome, e-mail, assunto nem texto em log.
- Assunto e corpo do §8 do web-design; nomes sem quebra de linha. Nomes de serviço e profissional são os atuais. Link: `APP_URL` + `ROTAS` do detalhe.
- O e-mail pode repetir se o processo cair entre o aceite do SMTP e o fim do job (mesma natureza do WhatsApp).
- Worker e app já recebem `APP_URL`, `EMAIL_*` e `AVALIACAO_SEGREDO`. **DevOps dispensado**: sem env, compose nem CI; a fila é criada pelo laço de início do worker. Em deploy, a app pode subir antes do worker: o envio falha com log e a marca cobre.

## 7. Invariantes
| Invariante | Situação |
|---|---|
| Escopo por salão | O salão vem do slug, entra no HMAC e em todo predicado; reserva de outro salão = `invalido`. |
| Sem sobreposição no banco | Exclusions intactas; o passo 2 grava o literal `'confirmado'` e é conferido por elas. |
| UTC e fuso | Instantes em UTC; "hoje", limite e textos no fuso do salão; teste em dois fusos. |
| Vários serviços | Uma data local, `conferirItens`, snapshot mantido, derivados por `derivarReserva`. |
| Adaptadores | E-mail só por `integracoes()`; nenhum adaptador novo. |
| Soft delete e anonimização | Inativos → `so_consulta`; anonimizada → `invalido`, reconferida sob a trava da cliente. |
| Suspenso | Consulta permitida, remarcação negada pela política `agendar`. |
| Idempotência | Revisão sob `reserva FOR UPDATE`, UNIQUE da tabela, chave `reserva:remarcacao:revisao` da mensagem, `singletonKey` do e-mail. |
| Auditoria do super admin | Não se aplica: nenhuma ação de admin. |

## 8. Riscos
| # | Risco | Mitigação |
|---|---|---|
| R-1 | Merge com 115/116/117/D-056 em `navegacao.ts`, `next.config.ts`, `agenda/{tipos,montagem}.ts`, `filas.ts`, `registry.ts`, `schema.prisma`, `CLAUDE.md`, `README.md`. | Mudanças de poucas linhas, em bloco próprio. Rebase antes do PR. |
| R-2 | O fluxo público depende das peças estendidas. | `ajuste` opcional; testes atuais sem edição; `.sql` congelado. |
| R-3 | Com JavaScript, se o envio termina em `invalido` ou `limitado`, o cabeçalho já aberto ainda mostra o salão. | Aceito: a pessoa já o viu; nada novo é revelado. No GET e sem JavaScript o critério 7 vale. |
| R-4 | Bloqueio criado entre a revalidação e o commit não é pego (R-10 da D-050). | Herdado e aceito. |
| R-5 | Confirmação ainda `pendente` continua vigente e sai já com o horário novo, além da `remarcacao`. | Comportamento atual da D-050. |
| R-6 | Segredo compartilhado: trocá-lo invalida também estes links. | README e comentário do `.env.example`. |

## 9. Tarefas (um desenvolvedor, em sequência)
Nenhuma roda em paralelo. Critério comum: `lint`, `typecheck` e testes da tarefa verdes. T-1 só começa com o parecer do DBA.

**T-1 Migração e repositório.** (DBA revisa.) Migração, `schema.prisma`, `repos/remarcacao-cliente.ts`, `repos/index.ts`, `moverItens`.
Testes: `db/reserva-remarcacao-cliente.test.ts` (FK entre salões, UNIQUE, CHECKs), `db/drift.test.ts` (nova tabela), `repos/remarcacao-cliente.test.ts`, `repos/mover-itens.test.ts` (troca com o mesmo e com outro profissional, destino ocupado, item cancelado intocado, contagem divergente desfaz).

**T-2 Disponibilidade.** Depende de nada além de T-1. `repos/disponibilidade.ts`, `disponibilidade/*`, `reserva-publica/{pagina,reescolha}.ts`.
Testes: unidade da validação; `.sql`/`.values` padrão congelados; integração `disponibilidade/ajuste.test.ts` (9h30 sobre a própria 9h às 10h, duração 60 contra cadastro 90, outra reserva ainda ocupa, 6 instruções, plano com o filtro). Suítes de `disponibilidade` e `reserva-publica` atuais sem edição.

**T-3 Token, situação e link.** Depende de T-1. `config/remarcacao.ts`, `token.ts`, `situacao.ts`, `link.ts`, `ROTAS.remarcar`.
Testes: unidade (prefixo, um caractere trocado em cada posição, 43 caracteres, exatamente 2 h e 1 ms a menos, cada causa, dia civil em dois fusos); integração `remarcacao-publica/link.test.ts` (CA-2).

**T-4 Operação.** Depende de T-1 a T-3. `reservas/remarcar-visita.ts`, tipo de `fecharAlteracao`, `queue/filas.ts` (contrato).
Testes em `reservas/visita/`: `remarcar.test.ts` (três serviços com um cancelado, troca de lugar, snapshot, encaixe vira `false`, recusas da CA-8, só N linhas, `conferirDerivados`), `limite.test.ts` (6ª recusada após `limparJanelasExpiradas`, dia seguinte aceito, equipe não conta), `travas.test.ts` (`pg_stat_activity`/`NOWAIT`: ordem profissional → cliente → reserva), `concorrencia.test.ts` ×10 (10 envios iguais; contra nova reserva, equipe, cancelamento, anonimização e outra visita cruzada; sem 40P01), `fuso.test.ts`. Suíte `reservas/alteracao` atual sem edição.

**T-5 E-mail e worker.** Depende de T-4. `email.ts`, `aviso.ts`, handler, `registry.ts`.
Testes: unidade do texto (dois serviços, sem quebra de linha) e do handler (temporário, permanente, sem destino); listas de filas em `filas.test.ts`, `handlers.test.ts`, `iniciar.test.ts`; integração `remarcacao-publica/aviso.test.ts` com pg-boss real (um e-mail, nova tentativa, fila fora do ar, duas remarcações seguidas com o próprio antes e depois mesmo processadas tarde, gestor sem e-mail confirmado, varredura de logs, job e `email_log`).

**T-6 Visão e serviço público.** Depende de T-2 a T-5. `remarcacao-publica/{tipos,passos,visao,servico}.ts`.
Testes: unidade de `passos` (URL com `s` forjado, `alterar=servicos`, `de` padrão, data além da janela, hrefs sem `s` e com `#remarcar`) e de estrutura (sem `next/*`); integração `remarcacao-publica/pagina.test.ts` (cada `invalido` com DTO idêntico, cada `so_consulta`, instruções SQL constantes por passo, 10 GETs sem escrita, limite antes do token, token malformado sem leitura de reserva, nenhum dado da pessoa no DTO) e `envio.test.ts` (todos os desfechos, reescolha com horários atualizados, envio forjado).

**T-7 Página e vitrine.** Depende de T-6. Rota pública, CSS, `next.config.ts`, `/dev/remarcar`.
`TelaRemarcar`: um único `useActionState`; estado da ação prevalece; foco no contêiner após o POST. GET e POST da reescolha conforme web-design §4.7.
Testes: componentes (jsdom) por vista; `remarcacao-publica/http.test.ts` (três cabeçalhos em todas as situações, status e corpo iguais em `invalido`, 200 em todas); E2E `remarcar.spec.ts` e `remarcar-sem-js.spec.ts` na vitrine (todas as vistas do §9 do web-design, axe, 375 e 1280 px, teclado, alvos de 44 px, régua até 640 px, um `h1`).

**T-8 Painel.** Depende de T-1. `repos/agenda.ts`, `agenda/{tipos,montagem}.ts`, componentes, CSS, `/dev/agenda`.
Testes: `agenda/remarcacao-link.test.ts` (aparece, continua após a equipe, não aparece só com equipe, 6 instruções, escopo do profissional); unidade de montagem; E2E `agenda*.spec.ts` (altura e topo iguais, sem sobrepor o triângulo, texto de leitor).

**T-9 E2E com banco.** Depende de T-5 a T-8. `preparar-banco.ts` (salão `e2e-remarcar`, uma reserva por cenário), `e2e/suporte/link-remarcacao.ts`, `e2e/publico-remarcar.spec.ts`: um serviço em quatro ações até "Plim, marcado!" e link reaberto; dois serviços; tomado entre escolha e envio, com e sem JavaScript; duplo envio; aba antiga; suspenso; marca no painel.

**T-10 Documentação e gates.** `CLAUDE.md` (parágrafo curto D-058, contagem de repos/filas e duas linhas de comando: estabilidade ×10 e dois fusos), `README.md` e comentário do `.env.example` (`AVALIACAO_SEGREDO` também assina os links de remarcação; trocá-lo os invalida), `PLAN.md` 46 (a pessoa remarca pelo link individual; cancelar e mudar serviços seguem com o salão; sem portal) e 93 (inclui a remarcação pelo link). Rodar build, lint, typecheck, `test:coverage` ≥ 90% e `test:e2e`.

## 10. Critérios × tarefas
| CA | Tarefa | Teste |
|---|---|---|
| 1 | T-3, T-6 | unidade, integração |
| 2 | T-3 | integração |
| 3, 4 | T-6, T-7 | integração, HTTP, E2E |
| 5 | T-3, T-4 | unidade, integração |
| 6 | T-6, T-7 | integração, HTTP |
| 7, 8 | T-4 | integração |
| 9, 10 | T-2, T-4 | integração |
| 11 | T-1, T-4 | integração |
| 12 | T-4, T-6, T-9 | integração, E2E com e sem JS |
| 13, 15 | T-4 (13: também T-5) | concorrência ×10 |
| 14 | T-4, T-9 | integração, E2E |
| 16 | T-4 | integração |
| 17 | T-6, T-9 | integração, E2E |
| 18 | T-5 | integração com pg-boss |
| 19 | T-8, T-9 | integração, E2E |
| 20 | T-6 | integração |
| 21 | T-5, T-6, T-7 | integração, HTTP |
| 22 | T-7, T-9 | E2E, axe |
| 23 | todas; T-10 | suítes atuais, dois fusos, cobertura |
