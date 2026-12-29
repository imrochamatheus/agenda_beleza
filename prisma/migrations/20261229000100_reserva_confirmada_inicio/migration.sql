-- D-056 — Índice parcial da varredura global de lembretes. Parecer e medições: docs/demandas/D-056/dba.md.
-- Congelada depois do merge (mudanças futuras = migração nova).
--
-- Impacto: aditiva. CREATE INDEX (não CONCURRENTLY, pois a migração não pode depender de sair de transação)
-- toma SHARE sobre "reserva" durante a construção: bloqueia escritas, não leituras; ~20 ms com 104 mil reservas.
--
-- Consulta atendida (o literal 'confirmado' nunca vira parâmetro, para o plano parcial valer):
--   WHERE r.status = 'confirmado' AND r.inicio > $1 AND r.inicio <= $2 ORDER BY r.inicio, r.id LIMIT 500
-- Os outros índices de "reserva" por inicio começam por salao_id e não servem a uma busca entre salões.
--
-- Reversão:
--   DROP INDEX "reserva_confirmada_inicio_idx";

CREATE INDEX "reserva_confirmada_inicio_idx" ON "reserva" ("inicio") WHERE "status" = 'confirmado';
