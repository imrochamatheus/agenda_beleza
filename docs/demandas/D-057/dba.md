# D-057: parecer do DBA (e-mail da cliente)

## 1. Migração

`prisma/migrations/20261128000000_cliente_email/migration.sql`, uma só instrução `ALTER TABLE cliente`:

- `email TEXT` nulo, sem DEFAULT, UNIQUE, índice ou preenchimento retroativo (RN-1, RN-3). Nenhuma consulta filtra por e-mail (RN-13).
- `cliente_email_anonimizacao_chk`: `anonimizada_em IS NULL OR email IS NULL` (RN-15).
- `cliente_email_minusculo_chk`: `email = lower(email)`, igual a `usuario` e `convite`.
- `cliente_email_tamanho_chk`: `char_length(email) BETWEEN 1 AND 254`. Impede `''` (RN-2) e tem o mesmo teto de `esquemaEmail`.

Decisões:
- `cliente_anonimizacao_chk` não foi recriada. No PostgreSQL, `DROP COLUMN` remove os CHECKs que citam a coluna; com um CHECK único, a reversão apagaria também a garantia de nome e telefone.
- Não há CHECK de formato: a regra é do servidor, e uma segunda regra poderia divergir e virar erro 500. Os CHECKs atuais não são mais rígidos que `esquemaEmail`.

## 2. Impacto e compatibilidade

- Trava `ACCESS EXCLUSIVE` em `cliente` durante a instrução. A coluna entra só no catálogo, sem reescrita (`pg_relation_filenode` igual antes e depois); os CHECKs exigem uma leitura da tabela. Medido: 14 ms com 200 mil clientes (PostgreSQL 16 local).
- A espera pela trava pode ser maior que o ALTER se houver transação longa em `cliente`. A app aplica as migrações ao iniciar; nada a mudar.
- Nenhuma linha muda. As antigas ficam com e-mail nulo e passam nos CHECKs.
- Versão anterior da app com este banco: funciona enquanto não houver e-mails. Se a app voltar à versão antiga depois de coletar e-mails, a exclusão de cliente com e-mail falha com `23514`, porque o UPDATE antigo não limpa a coluna. Nesse caso, reverta também o banco (§3).

## 3. Reversão (manual)

Perde os e-mails coletados. Fora do banco local ou de teste, exige autorização explícita do usuário e backup. Com app e worker parados:

```sql
ALTER TABLE cliente DROP COLUMN email;  -- remove junto os três CHECKs cliente_email_*
DELETE FROM _prisma_migrations WHERE migration_name = '20261128000000_cliente_email';
```

Testado: restam `cliente_anonimizacao_chk` e `cliente_telefone_e164_chk`, e a migração reaplica.

## 4. Verificações

- `migrate deploy` do zero e sobre base com 100 mil ativas e 100 mil anonimizadas: 200 mil linhas, 0 diferenças, 0 e-mails.
- Upsert com `COALESCE(EXCLUDED.email, cliente.email)`: preenche, mantém com `NULL` e troca. A trava de linha do `ON CONFLICT` faz o `COALESCE` ler o valor já confirmado (CA-11). Sem EXPLAIN: o plano não muda.
- Testes: `tests/integration/db/cliente-email.test.ts` (novo), `drift.test.ts` e `harness/template.test.ts` (atualizados).

## 5. Obrigações do desenvolvedor

1. `RepoCliente.anonimizar` (`src/server/repos/cliente.ts:249`): incluir `email = NULL` no mesmo UPDATE.
2. Upsert: `email = COALESCE(EXCLUDED.email, cliente.email)`; passar `null`, nunca `''`.
3. `atualizar`: comparar e-mail com `IS DISTINCT FROM`; na edição, `NULL` apaga (sem `COALESCE`).
4. Não capturar `23514`: é defeito. O `DETAIL` do erro traz a linha inteira, com nome, telefone e e-mail; nunca registrar a mensagem ou o `detail` do erro do driver (RN-16).
5. Testes que anonimizam por SQL direto devem incluir `email = NULL` se a cliente tiver e-mail. Nunca afrouxar o CHECK.
6. Teste de integração do CA-24 (base antiga → migração), se o arquiteto quiser cobertura automática; aqui a prova foi manual.
