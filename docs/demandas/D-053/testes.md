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

## Rodada 2 (29/12/2026): marca Plim (`revisao-3.md`)

**Veredito: REPROVADO, só pelo gate de testes (DEF-4).** Todos os itens R3-1 a R3-8 e R3-10 e os critérios da marca passaram. A R3-9 também passou. Falta atualizar uma linha de um teste antigo, que a CI também acusaria.

Ambiente: `616e76a` com as alterações não commitadas, Node 24.24.0, PostgreSQL 16 local, adaptadores simulados, Chromium 1243 em `/tmp/d053-browsers`, `E2E_PORT=3210`.

### Gates

| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck` | passaram |
| `npm run test:coverage` (com `--coverage.reportOnFailure`) | **saiu com erro**: 7.401 de 7.404 passaram |
| cobertura | 99,04% de linhas |
| `npm run test:e2e -- --trace off` | 419 de 419 passaram, inclusive o "ciclo de foco" |

As três falhas da suíte:
- `reserva-publica/http.test.ts`: DEF-4, repete sempre.
- `db/planos-itens.test.ts`, Q8: conhecida, do PostgreSQL 16 local.
- `auditoria/auditoria.test.ts`, CA-8: falhou uma vez e passou em 6 reexecuções. Observação abaixo.

### Critérios

| Critério | Resultado | Evidência |
|---|---|---|
| CA-1, CA-8 | passou | `marca.test.ts` e busca própria em `src` e `prisma` |
| CA-2 a CA-4 | passou | testes de e-mail, TOTP, mapeamento e checkout. O TOTP antigo vale: o nome só entra na URI, e os vetores do RFC 6238 passam |
| CA-5 | passou | hash novo confere, entrada de 21/11 intacta, texto no masculino, vigência 29/12/2026 |
| CA-6 | passou | `consentimento/versao.test.ts` |
| CA-7 | passou | README, `.env.example` e guia. Cookies, banco, pacote, Docker, CI e migrações sem mudança |
| CA-9, CA-10, CA-12, CA-15 | passou | `Layouts.test.tsx`, `marca.test.ts` |
| CA-11, CA-14, V-8, V-9 | passou | `marca.spec.ts`; nome longo em 320 px conferido em captura |
| CA-13, V-11 | passou | captura a 16 e 32 px em fundo claro e escuro |
| CA-16, com o título da R3-2 | passou | aba "Plim, marcou!", `h1` "Tocou, plim, marcou." |
| R3-6 | passou | reserva real com banco (`publico-reserva.spec.ts`); exemplos iguais aos modelos (`page.test.tsx`) |
| R3-7, R3-8 | passou | `landing.spec.ts`, `varredura.test.ts`, capturas |
| R3-9 | passou | só o relógio mudou; nenhuma asserção saiu, exceto a troca de "5511" e "91234" pelo número inteiro, que o formato exigido da chave (hash) complementa |

Medidas da `/`: `h1` em duas linhas em todas as larguras; o botão termina em 446 px (320), 416 px (375) e 560 px (1280); sem rolagem horizontal. Capturas em `/tmp/d053/` (temporárias).

### Defeitos

**DEF-4: teste antigo espera 404 em `/favicon.ico`, que agora existe.** Severidade: alta (gate). Estado: aberto. Causado por esta demanda; o produto está certo.
- Reproduzir: `npx vitest run --project integration tests/integration/reserva-publica/http.test.ts`.
- Esperado pelo teste: 404. Observado: 200, como pede o CA-11.
- Correção sugerida: na linha 80, trocar `/favicon.ico` por outro endereço com ponto que não exista, como `/nao-existe.ico`, para manter o caso de segmento malformado.
- Classe de falha: teste desatualizado.

DEF-1: verificado (resta só o Q8, do ambiente). DEF-2: verificado. DEF-3: verificado.

### Observações
- `auditoria.test.ts` (CA-8) ordena por `ocorrido_em, id`. Dois registros no mesmo instante podem sair trocados. É a causa provável, não comprovada. O arquivo não foi tocado por esta demanda.
- A imagem Docker não foi construída nesta rodada.

## Encerramento do líder (29/12/2026)

DEF-4 corrigido: `http.test.ts` passou a pedir `/nao-existe.ico`, porque `/favicon.ico` agora existe. O arquivo foi reexecutado e passou (3 de 3). Os outros testes não foram repetidos, pois nada mais mudou. Falta a confirmação da CI, que usa PostgreSQL 17 e constrói a imagem Docker.
