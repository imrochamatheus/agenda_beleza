-- D-056 — Valor 'lembrete' no enum tipo_mensagem. Parecer: docs/demandas/D-056/dba.md.
-- Um único comando, de propósito: o valor novo não pode ser usado na transação em que nasce, e nada
-- (nem a migração seguinte) o referencia. Congelada depois do merge.
--
-- Impacto: aditiva e instantânea; sem reescrita de tabela. Lock breve no catálogo do tipo.
--
-- Reversão: o PostgreSQL não remove valor de enum. Sem linhas 'lembrete', o valor é inofensivo e basta reverter
-- o código. Com linhas, ou para remover o valor, seguir docs/demandas/D-056/dba.md §3 (recria o tipo; exige
-- soltar e recriar mensagem_item_tipo_chk, que o referencia).

ALTER TYPE "tipo_mensagem" ADD VALUE IF NOT EXISTS 'lembrete';
