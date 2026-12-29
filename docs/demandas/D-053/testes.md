# D-053: testes da página inicial `/`

## Rodada 1 (29/12/2026)

**Veredito: REPROVADO, só pelo gate de testes (CA-29).** A página atende a todos os outros critérios. As falhas do gate existem também no `HEAD` (`df2d578`), sem as mudanças desta demanda.

Ambiente: `HEAD` `df2d578` com as alterações não commitadas, Node 24.24.0, PostgreSQL 16.16 local (o projeto usa o 17), adaptadores simulados, Chromium em `/tmp/d053-browsers`, `E2E_PORT=3210`.

### Gates

| Comando | Resultado |
|---|---|
| `npm run lint` | passou |
| `npm run typecheck` | passou |
| `npm run test:coverage` | **saiu com 1**: 7 falhas em 7.393 na 1ª execução, 6 na 2ª |
| cobertura (2ª execução, com `--coverage.reportOnFailure`) | 99,04% de linhas; 100% nos arquivos de `(inicio)/` |
| `npm run test:e2e -- --trace off` | 401 passaram; build com `/` estática (`○`) |

### Critérios

| Critério | Resultado | Evidência |
|---|---|---|
| CA-17 a CA-20, CA-25, CA-27, R2-CA-5, R2-10 | passou | `page.test.tsx` |
| CA-21 a CA-23, V-2, V-6, V-7, V-12, V-16, V-17 | passou | `landing.spec.ts` nas quatro larguras |
| CA-24, V-5, R2-CA-2 | passou | `globals.test.ts` (duas paletas) e axe com a alternativa |
| CA-26, R2-CA-3 | passou | `landing-sem-js.spec.ts`, `landing.spec.ts`, saída do build |
| R2-CA-1, V-15 | passou | `varredura.test.ts`, `conformidade.test.ts` |
| R2-CA-4 | passou | `/cadastro` baixa as fontes da `/` menos uma |
| V-4, V-13, V-14 | passou | varredura do DOM: amarelo em 5 pontos (2 botões, 3 da reserva do Rafael); sem sombra, imagem ou caixa alta; um só gradiente |
| CA-29 | **falhou** | DEF-1 |

Título em 375 px: 48 px, duas linhas, botão termina em 416 px. Em 1280 px: 79 px, duas linhas. Capturas em `/tmp/d053/` (temporárias): `p320`, `p375`, `p768`, `p1280`, `t375`, `t1280`, `alt1280`.

### Afirmações da página (RN-8, RN-9)

Conferidas contra o código e as regras registradas: teste, cobrança e acesso após cancelar (`maquina-estados.ts`), aviso de horário perdido (`reservas/tipos.ts`), modelos do WhatsApp, regras de agenda, encaixe, bloqueio e avaliações. Todas verdadeiras, com uma ressalva: a confirmação "Plim, marcado!" ainda não é o texto que o produto envia ou mostra (DEF-2).

### Defeitos

**DEF-1: testes antigos falham na data de hoje e neste PostgreSQL.** Severidade: alta (gate). Estado: aberto. Anterior à demanda.
- Reproduzir: `npx vitest run tests/integration/convites/paginas.test.ts tests/integration/protecao/pagina-limite.test.ts tests/integration/reservas/alteracao/permissoes-itens.test.ts tests/integration/db/planos-itens.test.ts`. As mesmas 6 falhas ocorrem num `git worktree` do `HEAD`.
- Cinco casos (`convites/paginas` 2, `pagina-limite` 2, `permissoes-itens` 1) usam datas fixas de novembro e início de dezembro de 2026 contra o relógio real. Devem falhar também na CI.
- Um caso (`planos-itens`, Q8) espera o índice GiST, e o banco escolheu outro. Causa provável, não comprovada: PostgreSQL 16 em vez de 17.
- Classe de falha: teste dependente do relógio e do ambiente.

**DEF-2: a mensagem "Marcou" mostra um texto que o produto ainda não envia.** Severidade: baixa. Estado: aceito pela R2-10. O modelo real começa com "Olá! Seu horário no … está confirmado para" e traz a data com o ano. Resolver na demanda do nome, de preferência antes de publicar a página.

**DEF-3: a tabela "o que trocar" do README não cita `siteConfig.inicio.confirmacao`.** Severidade: baixa. Estado: aberto. O `dev.md` também não registra a R2-10.

### Observações
- `protecao/reserva-publica.test.ts` (CA-9) falhou uma vez e passou nas execuções seguintes: procura "5511" dentro de um hash hexadecimal, onde a sequência pode aparecer por acaso. Anterior à demanda.
- Em 320 e 375 px o nome "Agenda Beleza" ocupa duas linhas no cabeçalho. Risco já registrado no `dev.md`.
