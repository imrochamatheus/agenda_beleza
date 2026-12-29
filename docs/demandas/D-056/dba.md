# D-056: parecer do DBA (lembrete)

**Parecer:** favorável. Duas migrações aditivas, sem reescrita de tabela e sem mudar dados.

## 1. Migrações
| Arquivo | O que faz | Impacto |
|---|---|---|
| `20261229000000_tipo_mensagem_lembrete` | `ALTER TYPE tipo_mensagem ADD VALUE IF NOT EXISTS 'lembrete'`, sozinho | trava breve no catálogo |
| `20261229000100_reserva_confirmada_inicio` | `reserva_confirmada_inicio_idx ON reserva (inicio) WHERE status = 'confirmado'` | `SHARE` em `reserva` (bloqueia escrita) por ~20 ms com 104 mil reservas; 368 kB |

- Em `schema.prisma` entra só o valor do enum. O índice parcial fica em SQL bruto, com comentário no model (regra do cabeçalho); `migrate diff` responde "No difference detected".
- `mensagem_revisao_chk`, `mensagem_item_tipo_chk` e `UNIQUE (reserva_id, tipo, revisao)` já servem ao lembrete.
- O índice não piora o HOT de `reserva`: `atualizado_em`, que muda em todo UPDATE, já é indexado.

## 2. Varredura
Um só fragmento, usado na listagem e na reavaliação (F-1). Status, tipo e `'confirmado'` são **literais**, nunca parâmetros.

```sql
SELECT r.salao_id::text AS salao_id, r.id::text AS reserva_id, i.revisao
  FROM reserva r
 CROSS JOIN LATERAL (
       SELECT max(ri.revisao)::int AS revisao, max(ri.atualizado_em) AS atualizado_em
         FROM reserva_item ri
        WHERE ri.salao_id = r.salao_id AND ri.reserva_id = r.id AND ri.status = 'confirmado') i
 WHERE r.status = 'confirmado'
   AND r.inicio > $de::timestamptz AND r.inicio <= $ate::timestamptz
   AND i.atualizado_em <= r.inicio - make_interval(hours => $corte::int)
   AND NOT EXISTS (SELECT 1 FROM mensagem l
                    WHERE l.reserva_id = r.id AND l.tipo = 'lembrete' AND l.revisao >= i.revisao)
-- listagem:     ORDER BY r.inicio, r.id LIMIT 500
-- reavaliação:  AND r.salao_id = $salao::uuid AND r.id = $reserva::uuid
```
`de = max(agora, agora + A - 3h)`, `ate = agora + A`, `corte = A + 3`. `r.inicio` é o primeiro item não cancelado (F-3). Sem item confirmado, `max` é nulo e a linha sai.

- **A revisão gravada tem de ser a devolvida pela reavaliação**, não uma segunda leitura. Se uma remarcação confirmar entre a reavaliação e o INSERT, a mensagem fica com revisão menor e o T1 a encerra; a revisão nova continua livre para a data nova. Reler a revisão reabre o furo F-1.
- Não precisa de trava em `reserva`. `mensagem` continua a última na ordem canônica.

### Medição
PostgreSQL 16, base temporária: 100 salões, 104.000 reservas (37.600 confirmadas, inclusive passadas nunca concluídas), 208.000 itens, 176.509 mensagens; só `VACUUM ANALYZE`. Janela de 3 h com 100 reservas; A = 24.

| Cenário | Sem índice | Com índice parcial |
|---|---|---|
| Regime (todas já lembradas) | 1,6 ms; percorre **todo** o `reserva_cliente_confirmada_idx` | 0,7 ms |
| 100 a lembrar | 2,3 ms | 0,8 ms |
| Lote cheio de 500 (janela de 10 dias) | 33,6 ms, **Seq Scan** | 3,9 ms |
| 100 a lembrar, plano genérico | 7,0 ms, **Parallel Seq Scan** | 0,5 ms |
| Reavaliação de uma reserva | não medida | 0,07 ms (`reserva_salao_id_id_key`) |

Neste volume, a cada 5 min, o ganho em tempo é pequeno. O índice se justifica porque sem ele o custo cresce com o total de reservas e o CA-28 (sem varredura completa) não passa no lote cheio nem no plano genérico. O índice completo em `inicio` teve tempo parecido e quase o triplo do tamanho (976 kB).

Conferido em SQL na mesma base: 27 h exatas entra e 27 h menos 1 ms não; `inicio = de` não e `inicio = ate` sim; `nao_enviada` na mesma revisão exclui; cancelar um item (rev. 1) não gera outro; remarcar o confirmado (rev. 2) gera.

## 3. Reversão
- Índice: `DROP INDEX reserva_confirmada_inicio_idx;`
- Enum: sem linhas `lembrete`, reverter o código basta. Com linhas, o código antigo não conhece o tipo e a reconciliação ainda pegaria as `pendente`: com o worker parado, encerrá-las antes (`UPDATE mensagem SET estado = 'substituida', atualizado_em = now() WHERE tipo = 'lembrete' AND estado IN ('pendente','enviando')`). As já finalizadas ainda apareceriam sem rótulo nas telas antigas.
- Para remover o valor, app e worker parados e **nenhuma** linha `lembrete` (apagar linhas fora do banco local ou de teste exige autorização do usuário):

```sql
BEGIN;
ALTER TABLE mensagem DROP CONSTRAINT mensagem_item_tipo_chk;
ALTER TYPE tipo_mensagem RENAME TO tipo_mensagem_old;
CREATE TYPE tipo_mensagem AS ENUM ('confirmacao', 'remarcacao', 'cancelamento', 'convite_avaliacao');
ALTER TABLE mensagem ALTER COLUMN tipo TYPE tipo_mensagem USING tipo::text::tipo_mensagem;
DROP TYPE tipo_mensagem_old;
ALTER TABLE mensagem ADD CONSTRAINT mensagem_item_tipo_chk
  CHECK (reserva_item_id IS NULL OR tipo IN ('remarcacao', 'cancelamento'));
COMMIT;
```
Executada numa base com seed, junto com o `DROP INDEX`; o seed não cria mensagens, então a conversão de linhas existentes não foi exercitada.

## 4. `PREDICADO_VIGENTE`
Acrescentar o ramo, com literais, e o caso equivalente em `conferirVigencia`:

```sql
OR (m.tipo = 'lembrete' AND r.status = 'confirmado' AND NOT EXISTS (SELECT 1 FROM reserva_item vi
      WHERE vi.salao_id = m.salao_id AND vi.reserva_id = m.reserva_id
        AND vi.status = 'confirmado' AND vi.revisao > m.revisao))
```
- Conferido em SQL: rev. 0 segue vigente com um item cancelado na rev. 1 e deixa de ser com o confirmado na rev. 2.
- `r.status = 'confirmado'` é necessário: sem itens confirmados, o `NOT EXISTS` sozinho seria verdadeiro.
- O fragmento também alimenta o aviso de falha da agenda (D-043): lembrete `falhou` vigente passa a marcar o bloco. Rodar de novo os testes de plano da agenda.

## 5. Para o desenvolvedor
- **Limite do T1:** usar `agora >= inicio - A + 3h` (CA-16). O `>` de `lider.md` (F-2) deixaria passar as 21 h exatas, que a listagem exclui.
- **`criarItens`** (`src/server/repos/reserva.ts:211`) não grava `atualizado_em`; gravar o `agora` injetado, senão L-5 compara o relógio do banco com o do teste.
- **Consentimento:** no `LATERAL` já existente dos dois contextos, sem consulta nem índice novos: `bool_or(k.finalidade = 'mensagens_reserva' AND k.versao_termos ~ '^\d{4}-\d{2}-\d{2}' AND k.versao_termos COLLATE "C" >= $versao)`. Em template do Prisma, escrever `\\d` ou `[0-9]`.
- **Publicação:** migrações antes de app e worker novos (o compose já faz assim).
- **Testes a atualizar:** `drift.test.ts` (enum, `INDICES_SQL_BRUTO`, lista de migrações do CA-22) e `mensagem-reconciliacao.test.ts` ("recusa tipo desconhecido" usa justamente `'lembrete'`: trocar por `'inexistente'`). `mensagens/migracao.test.ts` passa quando `MODELOS_WHATSAPP` ganhar `lembrete` por último.
- **Testes a criar:** plano da listagem (CA-28, custom e genérico, esperando `reserva_confirmada_inicio_idx`), paridade (CA-30) e 10 varreduras simultâneas (CA-26).

## 6. Evidências
- `migrate deploy` ok em base limpa e em base com seed migrada só com o esquema anterior (17 reservas mantidas).
- `tests/integration/db` + `mensagens/migracao`: 307 passam, 5 falham: as 4 de lista citadas no §5 e `planos-itens` Q8, que já falhava no PostgreSQL 16 (`lider.md`).
- `typecheck`: 2 erros esperados até o código ganhar o tipo (`mensagens/tipos.ts:25`, `repos/tipos.ts:257`).

# Segunda parte: canal da mensagem (C-2 a C-4)

**Parecer:** favorável. Uma migração, `20261229000200_mensagem_canal`; **sem índice novo**. Não depende de `cliente.email` (D-057): pode vir antes ou depois dela.

## 7. O que muda em `mensagem`
| Objeto | Regra |
|---|---|
| `canal canal_mensagem NOT NULL` (`whatsapp`, `email`) | linhas antigas viram `whatsapp`; sem DEFAULT no fim, quem insere sempre diz o canal |
| `destinatario_email text` | nulo nas antigas |
| `mensagem_destinatario_canal_chk` | cada canal só usa a sua coluna; as duas nulas é válido |
| `mensagem_canal_tipo_chk` | não existe `confirmacao` por e-mail |
| `mensagem_destinatario_email_chk` | `algo@algo.algo`, sem espaço nem quebra de linha, até 254 |

O CHECK do e-mail é mais frouxo que a validação do projeto (`z.email()`, 254): endereço aceito no cadastro não falha no envio. Ele **não** exige minúsculas. A D-057 só precisa aceitar um subconjunto disso.

**Linhas antigas:** nenhuma muda de estado. As `pendente` que não são lembrete terminam em `canal_desativado` no envio (E-1), ou seja, a cliente não recebe aquele aviso. Para não perder avisos, esvaziar a fila antes de publicar.

**Publicação:** app e worker antigos **parados** antes da migração. O código anterior insere sem canal (23502), e isso desfaz junto a criação, a remarcação ou o cancelamento da reserva.

## 8. Contagem dos 300: sem índice
Base com 300 mil mensagens em 12 meses; salão medido com 4.930 no mês, 986 lembretes, 257 contados. PostgreSQL 16, dados em memória.

| | Execução no `EXPLAIN` | 500 seguidas, média |
|---|---|---|
| `mensagem_salao_id_criado_em_idx` (já existe) | 2,3 ms (genérico: 1,9 ms) | 0,8 a 1,0 ms |
| Com parcial `(salao_id, criado_em) WHERE tipo = 'lembrete' AND canal = 'whatsapp'` | 0,2 ms | 0,1 a 0,2 ms |

Fica abaixo do limite de 5 ms do design-2: um lote de 500 gasta cerca de 0,5 s, a cada 5 min. O parcial custaria escrita e espaço sem ganho visível. Reavaliar se um salão passar de ~10 mil mensagens por mês.

Usar o SQL do design-2 §3.1 como está (tipo, canal e estados literais). O lembrete em registro ainda não existe na contagem: `lembretesNoMes >= 300` vai para e-mail.

## 9. Reversão
**Rápida, só do código** (mantém as colunas, não perde o canal), com app e worker parados:
```sql
UPDATE mensagem SET estado = 'substituida', erro_codigo = 'substituida', destinatario_email = NULL, parametros = NULL, atualizado_em = now()
 WHERE canal = 'email' AND estado = 'pendente';
ALTER TABLE mensagem ALTER COLUMN canal SET DEFAULT 'whatsapp';
```
O `UPDATE` é necessário: o código antigo gravaria telefone numa linha `email` (23514). Pelo mesmo motivo, não reenviar pelo admin mensagens de e-mail que falharam. Antes de publicar de novo o código novo, `ALTER COLUMN canal DROP DEFAULT`.

**Completa** (antes da reversão do §3): o mesmo `UPDATE` e, na mesma transação:
```sql
ALTER TABLE mensagem
  DROP CONSTRAINT mensagem_destinatario_canal_chk,
  DROP CONSTRAINT mensagem_canal_tipo_chk,
  DROP CONSTRAINT mensagem_destinatario_email_chk,
  DROP COLUMN canal,
  DROP COLUMN destinatario_email;
DROP TYPE canal_mensagem;
```
- As linhas ficam, mas perdem o canal e o endereço: a tela antiga mostraria os avisos de e-mail como se fossem de WhatsApp, e um reenvio pelo admin sairia por WhatsApp.
- Para reaplicar depois, apagar a linha da migração em `_prisma_migrations`.
- Fora do banco local ou de teste, as duas exigem autorização do usuário.

## 10. Para o desenvolvedor
- `inserir` com `canal` e um só destinatário. No T1, gravar só a coluna do canal da linha.
- `anonimizarDaCliente`: `destinatario_email = NULL` no SET **e** `OR m.destinatario_email IS NOT NULL` no filtro; sem o filtro, o endereço das já enviadas ficaria guardado.
- **Quebram até serem ajustados:** `src/server/repos/mensagem.ts:266`; `tests/support/mensagens.ts:235` (único erro de `typecheck`); os INSERTs diretos em `tests/integration/{db,mensagens,admin,agenda,clientes}`. `migracao-itens.test.ts` insere no esquema antigo e **não** deve ganhar `canal` sem conferir. `drift.test.ts`: enum, 3 CHECKs e a lista do CA-22.
- **Testes a criar:** os casos de CHECK do §11, plano da contagem (sem Seq Scan) e `anonimizarDaCliente` nos dois canais.

## 11. Evidências
- `migrate deploy` em base limpa: ok; `migrate diff`: "No difference detected"; seed ok.
- Base no esquema anterior com 300 mil mensagens, os 35 pares tipo × estado: aplicada em ~33 ms, sem reescrita (mesmo arquivo em disco), hash das colunas antigas idêntico, todas `whatsapp`.
- CHECKs: recusados sem canal, e-mail com telefone, WhatsApp com e-mail, confirmação por e-mail, 255 caracteres, sem ponto no domínio, com quebra de linha, vazio. Aceitos: 254 caracteres, e-mail sem destinatário, confirmação por WhatsApp.
- As duas reversões executadas com 116 mil linhas de e-mail; a completa volta ao `schema.prisma` anterior sem diferença e a migração reaplica.
- `tests/integration/db` + `mensagens/migracao`: 283 passam, 13 falham e 16 são pulados (`planos-itens` cai na preparação). As falhas são INSERT sem `canal` e as listas do `drift.test.ts`.
