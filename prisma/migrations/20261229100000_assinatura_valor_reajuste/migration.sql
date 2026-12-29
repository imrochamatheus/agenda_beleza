-- D-055: valor contratado, promoção e aviso de reajuste na assinatura.
--
-- Linhas existentes: 7900 sem promoção (RN-23). O DEFAULT constante só preenche o que já existe (sem
-- reescrever a tabela) e sai em seguida: a aplicação sempre informa o valor (src/config/plano.ts).
-- Trava: ACCESS EXCLUSIVE em "assinatura", com uma leitura da tabela para validar as CHECKs.
-- Uma versão ANTERIOR da aplicação falha ao inserir assinatura (23502) depois desta migração.
--
-- Reversão manual (perde os valores contratados e os avisos; fora de banco local ou de teste, só com
-- autorização explícita do usuário). As CHECKs caem junto com as colunas:
--   ALTER TABLE "assinatura"
--     DROP COLUMN "valor_centavos", DROP COLUMN "promocao_valor_centavos", DROP COLUMN "promocao_meses",
--     DROP COLUMN "reajuste_valor_centavos", DROP COLUMN "reajuste_em", DROP COLUMN "reajuste_avisado_em";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261229100000_assinatura_valor_reajuste';

ALTER TABLE "assinatura"
  ADD COLUMN "valor_centavos" INTEGER NOT NULL DEFAULT 7900,
  ADD COLUMN "promocao_valor_centavos" INTEGER,
  ADD COLUMN "promocao_meses" INTEGER,
  ADD COLUMN "reajuste_valor_centavos" INTEGER,
  ADD COLUMN "reajuste_em" TIMESTAMPTZ(6),
  ADD COLUMN "reajuste_avisado_em" TIMESTAMPTZ(6);

ALTER TABLE "assinatura" ALTER COLUMN "valor_centavos" DROP DEFAULT;

-- Toda condição abaixo resulta em verdadeiro ou falso, nunca em NULL (que uma CHECK aceitaria).
ALTER TABLE "assinatura"
  ADD CONSTRAINT "assinatura_valor_chk" CHECK ("valor_centavos" > 0),
  ADD CONSTRAINT "assinatura_promocao_chk" CHECK (
    num_nonnulls("promocao_valor_centavos", "promocao_meses") = 0
    OR (
      num_nonnulls("promocao_valor_centavos", "promocao_meses") = 2
      AND "promocao_valor_centavos" > 0
      AND "promocao_meses" BETWEEN 1 AND 120
    )
  ),
  -- Só há aviso em assinatura com promoção, para um valor maior e com vigência futura.
  ADD CONSTRAINT "assinatura_reajuste_chk" CHECK (
    num_nonnulls("reajuste_valor_centavos", "reajuste_em", "reajuste_avisado_em") = 0
    OR (
      num_nonnulls("reajuste_valor_centavos", "reajuste_em", "reajuste_avisado_em") = 3
      AND "promocao_valor_centavos" IS NOT NULL
      AND "reajuste_valor_centavos" > "promocao_valor_centavos"
      AND "reajuste_em" > "reajuste_avisado_em"
    )
  ),
  -- Com promoção, o valor atual é o promocional ou o avisado: sem aviso gravado não há aumento.
  ADD CONSTRAINT "assinatura_valor_contratado_chk" CHECK (
    "promocao_valor_centavos" IS NULL
    OR "valor_centavos" = "promocao_valor_centavos"
    OR ("reajuste_valor_centavos" IS NOT NULL AND "valor_centavos" = "reajuste_valor_centavos")
  );
