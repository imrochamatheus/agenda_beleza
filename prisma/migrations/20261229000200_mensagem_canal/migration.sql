-- D-056, segunda parte (C-2 a C-4): canal da mensagem e destinatário de e-mail, no mesmo outbox.
-- Parecer e medições: docs/demandas/D-056/dba.md, "Segunda parte". Congelada depois do merge.
--
-- Linhas antigas: canal 'whatsapp' e destinatario_email nulo; estado e demais colunas não mudam (quem encerra as
-- pendentes antigas é o envio, com 'canal_desativado'). O DEFAULT existe só para preenchê-las e é retirado: quem
-- insere sempre diz o canal. Por isso a versão ANTERIOR da aplicação não consegue mais inserir mensagem
-- (23502, e a operação na reserva é desfeita junto): aplicar com app e worker antigos parados.
--
-- Impacto: ACCESS EXCLUSIVE em mensagem até o COMMIT. Sem reescrita da tabela (DEFAULT constante); a validação
-- dos CHECKs percorre as linhas uma vez.
--
-- CHECKs novos (23514):
--   mensagem_destinatario_canal_chk: cada canal só usa a sua coluna; as duas nulas é válido (sem contato, anonimizada)
--   mensagem_canal_tipo_chk: não existe confirmação por e-mail (WhatsApp nos outros tipos existe nas linhas antigas)
--   mensagem_destinatario_email_chk: formato básico e até 254 caracteres. É de propósito mais frouxo que a validação
--     da aplicação: um endereço aceito no cadastro nunca pode falhar aqui, no meio do envio
--
-- Reversão: ver dba.md, "Segunda parte" (com app e worker parados e as mensagens de e-mail em aberto encerradas antes).

CREATE TYPE "canal_mensagem" AS ENUM ('whatsapp', 'email');

ALTER TABLE "mensagem"
  ADD COLUMN "canal" "canal_mensagem" NOT NULL DEFAULT 'whatsapp',
  ADD COLUMN "destinatario_email" TEXT;

ALTER TABLE "mensagem" ALTER COLUMN "canal" DROP DEFAULT;

ALTER TABLE "mensagem"
  ADD CONSTRAINT "mensagem_destinatario_canal_chk" CHECK (
    ("canal" = 'whatsapp' AND "destinatario_email" IS NULL)
    OR ("canal" = 'email' AND "destinatario_e164" IS NULL)
  ),
  ADD CONSTRAINT "mensagem_canal_tipo_chk" CHECK ("canal" = 'whatsapp' OR "tipo" <> 'confirmacao'),
  ADD CONSTRAINT "mensagem_destinatario_email_chk" CHECK (
    char_length("destinatario_email") <= 254
    AND "destinatario_email" ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  );
