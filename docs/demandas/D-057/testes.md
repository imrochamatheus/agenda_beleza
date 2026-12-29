# D-057: relatório de testes

## Rodada 1 (29/12/2026)

**Veredito: APROVADO.** CA-1 a CA-26 atendidos, nenhum defeito aberto. Duas ressalvas de ambiente: Q8 falha no PostgreSQL 16 local e o smoke do Docker não foi executado (ver "Gates").

Ambiente: HEAD `6180b10` (D-057 em `a0b4d1e`, já com o merge da D-053), Node 24, PostgreSQL 16.16, Chromium 1243 por configuração local temporária (apagada), 375×812, adaptadores simulados.

### Gates

| Gate | Resultado |
|---|---|
| `npm run typecheck`, `npm run lint`, `npm run build` | passaram |
| `npm run test:coverage -- --coverage.reportOnFailure` | 7477 passaram, 1 falhou (Q8); linhas **99,03%** (11075/11183). O comando sai com erro por causa do Q8 |
| E2E completo (banco recriado, `--trace off`) | **419 de 419** |
| Testes acrescentados pelo tester, rodados depois da suíte | 10 novos e o arquivo alterado passam |
| Concorrência (`clientes/concorrencia` + `tester-d057`) | 10 de 10 repetições |
| Migrações em banco limpo | aplicaram no harness e na base do E2E |
| Smoke do Docker | não executado (sem Docker aqui); fica para a CI |

**Q8** (`tests/integration/db/planos-itens.test.ts`, "todos os profissionais"): o planejador não usa o índice esperado. Rodei o mesmo teste no commit base `d634b0c`, sem a D-057, e ele falha igual. O teste, a migração de itens e a consulta não mudaram. Não é defeito desta demanda, mas o gate só fica verde na CI, que usa PostgreSQL 17.

A cobertura não ganhou exclusões e o limiar não mudou.

### Critérios de aceitação

| CA | Situação | Evidência |
|---|---|---|
| 1 | passou | `reserva-publica/email.test.ts`, `e2e/publico-reserva.spec.ts` |
| 2 | passou | idem e `clientes/tester-d057.test.ts` (POST adulterado, limite de 254/255) |
| 3 | passou | `reserva-publica/{email,acao}.test.ts` |
| 4 | passou | `e2e/publico-reserva.spec.ts` (sem JS, com banco) |
| 5 | passou | `reserva-publica/acao.test.ts`, `e2e/publico-conflito-captcha.spec.ts` (com e sem JS) |
| 6 | passou | `reserva-publica/email.test.ts` compara as respostas inteiras |
| 7 | passou | `e2e/reserva-publica.spec.ts`, `e2e/publico-reserva-teclado.spec.ts` e captura |
| 8, 9, 10 | passou | `clientes/email.test.ts`, `db/cliente-email.test.ts` |
| 11 | passou | `clientes/concorrencia.test.ts` |
| 12 | passou | `reserva-publica/email.test.ts` |
| 13, 14 | passou | `reservas/equipe/email.test.ts`, `e2e/reserva-nova*.spec.ts` |
| 15, 16, 17 | passou | `clientes/{email,paginas-permissoes}.test.ts`, `e2e/clientes*.spec.ts` |
| 18 | passou | `clientes/{email-privacidade,contato}.test.ts` |
| 19 | passou | `e2e/clientes*.spec.ts`, `e2e/reserva-nova*.spec.ts` |
| 20 | passou | `clientes/email.test.ts`; aviso da página em `anonimizacao-paginas.test.ts` (reforçado) |
| 21 | passou | `db/cliente-email.test.ts` |
| 22 | passou | `clientes/email.test.ts` |
| 23 | passou | `clientes/email-privacidade.test.ts` varre todas as tabelas, os logs e a fila |
| 24 | passou | `db/migracao-cliente-email.test.ts` |
| 25 | passou | `config/termos.test.ts`, `e2e/termos-privacidade.spec.ts` |
| 26 | passou | `seed/seed.test.ts` |

CA-18, limite da prova: das telas do super admin, o teste abre o detalhe do salão, mensagens e auditoria. As demais foram conferidas só por leitura do código: nenhuma consulta delas lê `cliente.email`.

### Testes acrescentados

- `tests/integration/clientes/tester-d057.test.ts`: e-mail ausente, arquivo, valor duplicado, quebra de linha e caractere nulo no POST público; `criarReserva` chamada direto no contexto público; limite exato de 254; equipe sem o campo mantém o guardado; corrida exclusão × reserva pública, 10 vezes.
- `anonimizacao-paginas.test.ts`: uma asserção com o texto literal. O teste comparava a página com a própria constante, então tirar o e-mail do aviso (CA-20) não o fazia falhar.

### Mutações (em cópia fora do repositório)

Doze de 13 regras quebradas de propósito fizeram os testes existentes falhar:
exigência no público; `COALESCE` removido; `COALESCE` invertido; anonimização sem limpar o e-mail; campo ausente apagando (serviço e formulário); comparação de "nada mudou" sem o e-mail; erro perdido no estado (público e equipe); e-mail na lista; e-mail no log; valor digitado não devolvido. A 13ª, o texto da exclusão, sobreviveu e motivou a asserção acima.

### Capturas (375×812, escala 2)

`capturas/publico-375.png` (passo final com e-mail inválido) e `capturas/cliente-375.png` (edição). Nas duas telas: sem rolagem horizontal, axe sem violações. O e-mail inválido voltou no campo e não foi à URL.

### Defeitos

Nenhum. A pendência P-1 (texto "nome e celular" na página inicial) já não existe depois do merge da D-053.
