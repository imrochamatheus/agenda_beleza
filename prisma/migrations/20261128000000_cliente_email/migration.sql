-- D-057: e-mail da cliente. Parecer: docs/demandas/D-057/dba.md.
-- Congelada depois do merge (mudanças futuras = migração nova).
--
-- Aditiva: coluna nula, sem DEFAULT, sem UNIQUE, sem índice e sem preenchimento retroativo. O e-mail NÃO é
-- identidade (RN-1): a cliente continua identificada por (salao_id, telefone_e164).
-- cliente_anonimizacao_chk não é recriada: a regra do e-mail tem CHECK próprio, para que remover a coluna
-- (reversão) não derrube junto a garantia de nome e telefone.
--
-- Impacto: ACCESS EXCLUSIVE em "cliente", numa só instrução: ADD COLUMN só no catálogo (sem reescrita) e uma
-- leitura sequencial para validar os CHECKs. Nenhuma linha muda; as existentes têm email NULL e passam.
--
-- Reversão (manual; PERDE os e-mails coletados; pare a app e o worker antes). Remover a coluna remove os
-- três CHECKs dela:
--   ALTER TABLE cliente DROP COLUMN email;
--   DELETE FROM _prisma_migrations WHERE migration_name = '20261128000000_cliente_email';

ALTER TABLE cliente
  ADD COLUMN email TEXT,
  ADD CONSTRAINT cliente_email_anonimizacao_chk CHECK (anonimizada_em IS NULL OR email IS NULL),
  ADD CONSTRAINT cliente_email_minusculo_chk CHECK (email = lower(email)),
  ADD CONSTRAINT cliente_email_tamanho_chk CHECK (char_length(email) BETWEEN 1 AND 254);
