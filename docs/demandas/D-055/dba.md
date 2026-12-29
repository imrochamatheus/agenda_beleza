# D-055 — Parecer do DBA

Desenho §4 aprovado, com três mudanças nas CHECKs (item 2). Sem índice novo.

## 1. Impacto

- `20261229100000_assinatura_valor_reajuste`: linhas existentes ficam com 7900, sem promoção nem aviso. O `DEFAULT` constante não reescreve a tabela (mesmo `relfilenode` antes e depois) e sai em seguida. Trava `ACCESS EXCLUSIVE` em `assinatura`; com 50 mil linhas, os três comandos levaram cerca de 7 ms.
- `20261229100100_sim_mp_operacao_alterar_valor`: comando único; só afeta o simulador.
- **Janela de versões:** depois da migração, uma app antiga falha ao inserir assinatura (23502). É o desejado: melhor falhar do que gravar 7900 sem ninguém ter contratado. Leituras e UPDATEs antigos continuam funcionando.
- **Ordem:** vêm depois de todas as migrações existentes nos branches remotos conhecidos localmente em 29/12/2026 (a última é `20261127000000`).

## 2. CHECKs

| Constraint | Garante | Em relação ao desenho |
|---|---|---|
| `assinatura_valor_chk` | valor > 0 | igual |
| `assinatura_promocao_chk` | valor e meses juntos ou nenhum; 1 a 120 meses | igual |
| `assinatura_reajuste_chk` | os três campos do aviso juntos, só com promoção, vigência depois do aviso | **mais:** valor novo > valor promocional |
| `assinatura_valor_contratado_chk` | com promoção, o valor atual é o promocional ou o avisado | **nova:** o banco impede aumento sem aviso gravado |

Os 30 dias de antecedência continuam só no domínio.

## 3. Varreduras (50 mil assinaturas, 70% `ativa`/`em_carencia`, lote de 100, PostgreSQL 16)

| Varredura | Nenhuma no prazo (lê tudo) | Lote cheio |
|---|---|---|
| Aviso (com `salao` e gestor) | 26 ms | 1 a 2 ms |
| Aplicação | 5 ms | 0,8 ms |

**Índice dispensado:** as consultas rodam uma vez por hora, percorrem a chave primária pelo cursor (ou a tabela inteira, quando ninguém está no prazo) e o gestor vem de `usuario_gestor_por_salao_uniq`. Um índice parcial custaria escrita em toda mudança de estado para economizar milissegundos.

`make_interval` em meses depende do fuso da sessão. A diferença é de horas e cabe na folga de 40 dias; o domínio decide a data.

## 4. Reversão

No cabeçalho da primeira migração: remove as seis colunas (as CHECKs caem junto) e o registro em `_prisma_migrations`. **Perde os valores contratados e os avisos.** Fora de banco local ou de teste, só com autorização explícita do usuário. O valor do enum fica, inofensivo.

## 5. Testes

`tests/integration/db/assinatura-valor.test.ts`: executa a reversão, grava uma assinatura no formato antigo, reaplica com `prisma migrate deploy` real e confere a linha, a falta de default e cada CHECK (casos aceitos e recusados).

## 6. Para o desenvolvedor

- `trocarProvedor` deve gravar `valor_centavos`, `promocao_valor_centavos` e `promocao_meses` no **mesmo** UPDATE. Mudar só o valor numa linha com promoção dá 23514.
- Fábricas com promoção precisam de valor igual ao promocional ou de aviso completo com o valor novo.
- Um 23514 dessas CHECKs é defeito: não capturar.
- Atualizar os testes que listam migrações e operações: `harness/template.test.ts`, `db/drift.test.ts` e `db/sim-mp-operacao.test.ts` (o último valor passa a ser `alterarValor`); e informar o valor nos INSERTs de `db/unicidade.test.ts` e `db/append-only.test.ts`.
