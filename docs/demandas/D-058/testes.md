# D-058: Remarcar pelo link (tester)

## Rodada 1
Ambiente: ramo `claude/project-thread-j3tvd6` em `e86596e` (com o PR 115), Node 24, PostgreSQL 16, adaptadores simulados, Chromium 1243 com Playwright (que pede a revisão 1255). `.next` apagado antes do build.

### Gates
| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram |
| Vitest completo com cobertura | 630 arquivos, 7.555 testes, 0 falhas; linhas **99,04%** |
| `npm run test:e2e` (suíte inteira, `--trace off`) | 449 de 449, sem reexecução |
| `reservas/visita/concorrencia` + `tester-d058`, 10 vezes | 10 de 10 |
| Testes da demanda em UTC e America/Sao_Paulo | 110 e 110 |

As falhas citadas no `dev.md` (`permissoes-itens`, `pagina-limite`, `convites/paginas`) sumiram com o PR 115. `db/planos-itens` (Q8), falha conhecida no PostgreSQL 16, passou nesta rodada.

### Testes do tester
`tests/integration/remarcacao-publica/tester-d058.test.ts` (10 testes): 384 bits do token invertidos um a um; token de outro salão, de avaliação e assinado para reserva alheia; bloqueio, vínculo, passado, grade, janela e datas extremas (nada muda e nunca vira `falha`); mudanças entre a conferência e o envio; rodízio de três serviços com intervalo e dois profissionais; duração do cadastro menor e maior que a gravada; prazo exato e 1 ms depois; dois envios simultâneos diferentes; anonimização; HTML e DTO sem nome, telefone nem id da pessoa, sem escrita no GET.

### Critérios de aceitação
| CA | Estado | Evidência |
|---|---|---|
| 1 | passou | `token.test.ts`, `pagina.test.ts`, `tester-d058` |
| 2 | passou | `link.test.ts` |
| 3, 4, 5 | passou | `http.test.ts`, `pagina.test.ts`, `envio.test.ts`, `tester-d058` |
| 6, 20 | passou | `pagina.test.ts`, `paginas.test.ts`, `tester-d058` |
| 7, 8, 9, 10, 11 | passou | `visita/remarcar.test.ts`, `mover-itens.test.ts`, `ajuste.test.ts`, `tester-d058` |
| 12, 14, 17 | passou | `envio.test.ts`, `e2e/publico-remarcar.spec.ts` (com e sem JavaScript) |
| 13, 15 | passou | `visita/concorrencia.test.ts`, 10 vezes |
| 16 | passou | `visita/limite.test.ts` |
| 18 | passou | `aviso.test.ts` (pg-boss real, e-mail simulado) |
| 19 | passou | `agenda/remarcacao-link.test.ts`, `e2e/agenda.spec.ts`, `e2e/publico-remarcar.spec.ts` |
| 21 | passou | `http.test.ts`, `envio.test.ts`, `aviso.test.ts`; nenhum token na saída de erro do servidor durante o E2E |
| 22 | passou | `e2e/remarcar*.spec.ts` |
| 23 | passou | suíte completa e dois fusos |

### Revisão visual
Quinze vistas de `/dev/remarcar` em 375, 768 e 1280 px, mais a escolha de horário, e a agenda e o detalhe do painel. Critérios 1 a 13 do `web-design.md` atendidos: sem rolagem horizontal, um `h1` por tela, conteúdo até 640 px, nenhum link ou botão abaixo de 44 px, `invalido` e `limitado` sem o salão no cabeçalho, `so_consulta` sem formulário, nenhum token de cor novo. Na agenda, a seta fica à esquerda do triângulo de falha sem encostar; o detalhe mostra "Remarcado pelo link em … às …". O único travessão visível é o decorativo do `RoteiroDoDia`, já previsto.

### Defeitos
Nenhum.

### Não validado
- PostgreSQL 17 (CI e compose) e SMTP real.
- Envio do link por mensagem: fora do escopo, fica para a D-056.

### Veredito
**APROVADO**
