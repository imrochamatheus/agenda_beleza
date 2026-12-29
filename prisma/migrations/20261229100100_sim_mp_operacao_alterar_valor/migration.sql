-- D-055: operação simulada para mudar o valor da assinatura no provedor. Sozinha no arquivo: um valor
-- novo de enum não pode ser usado na mesma transação que o cria.
--
-- Reversão: não há DROP VALUE no PostgreSQL. O valor sem uso é inofensivo e pode ficar.
ALTER TYPE "sim_mp_operacao" ADD VALUE IF NOT EXISTS 'alterarValor';
