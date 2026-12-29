# D-059: testes (tester)

## Rodada 1 — veredito: **APROVADO**

Base validada: `52f8b94` (D-059) e `c82be48` (primeiro passo, D-054). Node 24, PostgreSQL 16 local, adaptadores simulados, Chromium local em 375×812. Sem Docker.

### Gates (reexecutados)

| Gate | Resultado |
|---|---|
| `lint`, `typecheck`, `next build`, `build:node` | passaram |
| Cobertura (Vitest completo, com `reportOnFailure`) | **99,06%** de linhas; 7.523 passaram, 6 falharam (as conhecidas da base, abaixo) |
| E2E completo | **433 passaram**, nenhuma falha (426 da entrega + 7 novos) |
| Mutação `sem_assinatura` = `TUDO` | 21 testes falham (unidade e integração); desfeita |
| Migrações num banco limpo | aplicadas pelo preparo do E2E; a demanda não tem migração |

**As 6 falhas:** 5 por data fixa (`convites/paginas` 2, `protecao/pagina-limite` 2, `alteracao/permissoes-itens` 1). Com o relógio do processo 35 dias atrás, os três arquivos passam inteiros (26 de 26): a causa é a data, não a regra nova. A sexta é `db/planos-itens` Q8, plano de consulta no PostgreSQL 16. Enquanto a D-053 não entrar, `npm run test:coverage` sai com 1.

### Critérios

| CA | Status | Evidência |
|---|---|---|
| 1 | passou | `domain/assinatura/estado-efetivo.test.ts` (tabela escrita no teste) |
| 2, 3 | passou | `reserva-publica/{pagina,servico}.test.ts`; no navegador, assinatura apagada com o passo de dados aberto: o envio mostra "Agendamento indisponível" e nada é gravado |
| 4 | passou | `politica/reservas.test.ts`; `tester-d059.test.ts` com ações reais, sessão real e entradas válidas (gestor e profissional: nova, encaixe, remarcar) |
| 5 | passou | os mesmos; também LGPD, e a impressão digital do salão não muda até a equipe agir |
| 6 | passou | `politica/varredura.test.ts` |
| 7 | passou | `libera-reservas.test.ts` (retorno), `tester-d059.test.ts` (webhook; aviso antes da autorização não libera) e o fluxo no navegador |
| 8 | passou | `aviso.test.ts`, `politica/paginas.test.ts`; no navegador, o profissional vê o texto sem link. Ver OBS-1 |
| 9, 10 | passou | `painel/{pagina,tester-d054}.test.ts`, `montagem.test.ts` |
| 11 | passou | `textos.test.ts`, `e2e/assinatura.spec.ts`; no navegador, o profissional recebe "Acesso negado" |
| 12 | passou | `e2e/pagamento-antes-das-reservas.spec.ts` (novo): axe, 375 e 320 px, teclado com foco visível, sem JavaScript |
| 13 | passou | `politica/reservas.test.ts` |
| 14 | passou | `seed/fixtures-e2e.test.ts` e os E2E públicos |
| 15 | passou | README (tabela, faixa, página pública), CLAUDE.md e `.env.example` conferidos. Ver OBS-2 |

Primeiros passos (D-054, RN-16 a RN-24): sempre 4, pagamento primeiro, causa própria em `pendente`, opcional "teste" removido.

### Diff dos testes contra `1bed8e7`

Lido por inteiro. Nenhuma asserção foi afrouxada, nenhum teste foi pulado e nenhuma `politica` foi injetada; as inversões seguem a regra nova. `aplicarSituacao('sem_assinatura')` agora apaga a linha. Três testes passaram a declarar `em_teste` (`define-acao`, `politica/paginas`, `painel/pagina` CA-18) e um cenário inteiro (`criarCenarioReserva`) nasce assim: legítimo, porque não tratam de assinatura.

### Fluxo real no navegador (spec temporário, apagado)

Salão do seed com a linha de assinatura apagada; gestora **sem JavaScript**: `/painel` ("3 de 4") → "Ir para Assinatura" → "Assinar" → autorizar no checkout simulado → retorno → página "aberta para reservas" → reserva pública confirmada.

### Observações (não bloqueiam)

- **OBS-1, média, anterior à D-059 (D-038): sem JavaScript, a faixa do plano não aparece nas páginas reais do painel.** Causa: `PanelLayout.tsx:49` a envolve em `Suspense` com `fallback={null}`, e o conteúdo transmitido depois só é revelado por script. As vitrines passam o aviso pronto e por isso não mostram o problema. Passos: apagar a assinatura, entrar com JavaScript desligado, abrir `/painel`. Esperado: faixa com "Assinar agora". Observado: sem faixa. Contorno: o passo 1 e o menu levam à assinatura. Pesa mais agora porque todo salão novo depende desse aviso, e o profissional sem JavaScript fica sem explicação. Sugestão: demanda própria.
- **OBS-2, baixa, anterior:** `README.md:698` ainda diz que `deps.politica` é "hoje `permitirTudo`"; desde a D-038 é a política real.
- **R-1 continua aberto:** a ativação no Mercado Pago real não foi validada. Fazer antes de publicar.

### Defeitos abertos da D-059

Nenhum.
