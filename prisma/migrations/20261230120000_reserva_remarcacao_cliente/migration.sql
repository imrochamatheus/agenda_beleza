-- D-058 — Remarcação pelo link: uma linha por remarcação que a própria pessoa gravou.
-- Serve à marca do painel, ao limite diário e ao "antes e depois" do e-mail ao gestor.
-- Parecer: docs/demandas/D-058/dba.md. Congelada depois do merge (mudanças futuras = migração nova).
--
-- Impacto: aditiva; nenhuma linha existente é lida ou alterada. Os dois ADD FOREIGN KEY pegam
-- SHARE ROW EXCLUSIVE breve em "reserva" e "salao" (tabela nova vazia: sem validação demorada).
-- "antes"/"depois": [{ itemId, servicoId, profissionalId, inicio, fim }], só ids e instantes. Sem dado
-- pessoal, por isso a anonimização da cliente não toca esta tabela.
-- "criado_em": a aplicação sempre grava o relógio injetado; o DEFAULT só segue a regra do projeto (D-004 RN-3).
--
-- Reversão (manual; perde as marcas, a contagem do dia e os e-mails ainda na fila; as reservas não mudam):
--   DROP TABLE "reserva_remarcacao_cliente";
--   DELETE FROM "_prisma_migrations" WHERE migration_name = '20261230120000_reserva_remarcacao_cliente';

CREATE TABLE "reserva_remarcacao_cliente" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "salao_id" UUID NOT NULL,
  "reserva_id" UUID NOT NULL,
  "revisao" INTEGER NOT NULL,
  "antes" JSONB NOT NULL,
  "depois" JSONB NOT NULL,
  "criado_em" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "reserva_remarcacao_cliente_pkey" PRIMARY KEY ("id")
);

-- Também é o índice de todas as leituras por reserva (prefixo salao_id, reserva_id) e o da FK.
CREATE UNIQUE INDEX "reserva_remarcacao_cliente_salao_id_reserva_id_revisao_key"
  ON "reserva_remarcacao_cliente"("salao_id", "reserva_id", "revisao");

ALTER TABLE "reserva_remarcacao_cliente" ADD CONSTRAINT "reserva_remarcacao_cliente_salao_id_fkey"
  FOREIGN KEY ("salao_id") REFERENCES "salao"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "reserva_remarcacao_cliente" ADD CONSTRAINT "reserva_remarcacao_cliente_salao_id_reserva_id_fkey"
  FOREIGN KEY ("salao_id", "reserva_id") REFERENCES "reserva"("salao_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- SQL bruto (invisível ao Prisma).
ALTER TABLE "reserva_remarcacao_cliente" ADD CONSTRAINT "reserva_remarcacao_cliente_revisao_chk" CHECK ("revisao" >= 1);
-- Listas não vazias e do mesmo tamanho. CASE: jsonb_array_length só roda depois de conferido o tipo.
ALTER TABLE "reserva_remarcacao_cliente" ADD CONSTRAINT "reserva_remarcacao_cliente_itens_chk" CHECK (
  CASE WHEN jsonb_typeof("antes") = 'array' AND jsonb_typeof("depois") = 'array'
       THEN jsonb_array_length("antes") >= 1 AND jsonb_array_length("depois") = jsonb_array_length("antes")
       ELSE false END
);
