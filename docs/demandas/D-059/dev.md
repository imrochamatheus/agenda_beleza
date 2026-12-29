# D-059: implementação

## 1. Tarefas

| Tarefa | Resultado |
|---|---|
| T-1 Apoio | `substituirAssinatura`; `aplicarSituacao` e `definirAssinatura` substituem a assinatura (`sem_assinatura` apaga a linha); `criarCenarioReserva` nasce `em_teste` (opção `assinatura`, `null` = sem linha); complemento do E2E em `em_teste` |
| T-2 Regra e textos | `capacidades.ts` (`CONFIGURAVEL` em `pendente` e `sem_assinatura`), `aviso.ts`, `_inicio/textos.ts`, `painel/assinatura/textos.ts` e o comentário de `passos.ts`. Política, página pública e `montagem.ts` não mudaram |
| T-3 Varredura | seção 3 |
| T-4 E2E | `aviso-plano`, `painel-inicio` e `assinatura` com os textos novos |
| T-5 Documentos | README, CLAUDE.md (D-026, D-038 e D-040 com "superseded by D-059", mais o registro da D-059) e notas em `D-054/spec.md` |

**Neutralidade do apoio (T-1, com a regra antiga):** nas 11 áreas do desenho, 1.483 testes passaram e 3 falharam, todos já falhos na base por data fixa.

**Mutação (T-2):** com `sem_assinatura` de volta a `TUDO`, 13 testes falham (`politica` 6, `painel` 3, `reserva-publica` 2, `assinatura` 2). Desfeita em seguida.

## 2. Testes por critério

| CA | Onde |
|---|---|
| 1 | `domain/assinatura/estado-efetivo.test.ts` (tabela inteira escrita no teste), `integration/assinatura/estado-efetivo.test.ts` |
| 2, 3 | `reserva-publica/pagina.test.ts` (sem query, com `s` e `data`, e com `h0`) e `servico.test.ts` |
| 4, 5, 13 | `politica/reservas.test.ts` (gestor e profissional; cancelar item, cancelar todos e status, com as mensagens) |
| 6 | `politica/varredura.test.ts`, `politica-operacao.test.ts` |
| 7 | `assinatura/libera-reservas.test.ts` (novo: serviços reais e provedor simulado, sem gravar estado à mão) |
| 8 | `aviso.test.ts`, `politica/paginas.test.ts` |
| 9, 10 | `passos.test.ts`, `montagem.test.ts`, `painel/{pagina,tester-d054}.test.ts` |
| 11 | `painel/assinatura/textos.test.ts`, `e2e/assinatura.spec.ts` |
| 12 | `dev/{aviso-plano,painel}/page.test.tsx` e os 3 specs de E2E |
| 14 | `seed/fixtures-e2e.test.ts`, `e2e/publico-*.spec.ts` |

## 3. Triagem (testes fora da lista do desenho)

| Teste | Classe | Ajuste |
|---|---|---|
| `tenant/define-acao.test.ts`, "a política padrão permite todas as capacidades" | a | o salão do arquivo declara `em_teste` |
| `politica/paginas.test.ts`, "com sessão de outro salão, só o estado do próprio" | a | o salão B declara `em_teste` (segue sem faixa) |
| `painel/pagina.test.ts`, CA-18 da D-054 | a | declara `em_teste`: a faixa usa o mesmo `role="status"` que o teste procura |

Nenhum caso (b); nenhuma asserção afrouxada nem `politica` injetada.

## 4. Gates

| Gate | Resultado |
|---|---|
| `lint`, `typecheck`, `build` | passaram |
| `test:coverage` (com `reportOnFailure`) | **99,06%** de linhas; 7.523 testes passaram e 6 falharam (saída 1) |
| E2E completo | 426 passaram, nenhuma falha (Chromium local, configuração temporária já apagada) |
| Estabilidade ×10 de `reservas/concorrencia` e `reserva-publica/concorrencia` | 10 rodadas de 21 testes, sem falha |

As 6 falhas são as já conhecidas da base: `convites/paginas` (2), `protecao/pagina-limite` (2) e `alteracao/permissoes-itens` (1), por data fixa, corrigidas na D-053; e `db/planos-itens` Q8, só no PostgreSQL 16 local. Enquanto a D-053 não entrar, `test:coverage` sai com 1 também na CI. Não houve teste em Docker (indisponível na máquina).

## 5. Riscos e desvios

- R-1 do desenho continua aberto: validar a ativação no Mercado Pago real **antes de publicar**.
- R-2: contar, só leitura, os salões sem assinatura antes do deploy.
- Desvios do desenho: nenhum na produção.
