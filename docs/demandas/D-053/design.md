# D-053: desenho técnico da página inicial `/`

Base: `revisao-2.md` (prevalece), `web-design.md` §3 e §5, CA-17 a CA-27 e CA-29 de `spec.md`. DBA e DevOps dispensados: sem dados, env, compose ou CI. Um desenvolvedor, tarefas em sequência.

## 1. Solução

Página estática em servidor, HTML e CSS, sem componente cliente. Tudo o que é só da `/` fica numa pasta, o grupo de rotas `src/app/(inicio)/` (a URL continua `/`). Isso isola a fonte e o CSS e dá ao teste estático um alvo único.

| Arquivo | Conteúdo |
|---|---|
| `src/app/(inicio)/page.tsx` (de `src/app/page.tsx`, com `git mv`) | `metadata`, link de pular, `header`, `main`, `footer` e seções |
| `(inicio)/Marca.tsx` | link para `/` com `siteConfig.name` em texto, peso 600, `1.5rem`, tinta; usado no cabeçalho e no rodapé. O desenho futuro entra só aqui |
| `(inicio)/Ilustracoes.tsx` | `AgendaDeExemplo` e `EscolhaDeExemplo` (`role="img"`, um `aria-label`) |
| `(inicio)/Duvidas.tsx` | as oito dúvidas e a seção `#duvidas` |
| `(inicio)/inicio.module.css` (de `src/app/page.module.css`) | todo o CSS |
| `(inicio)/fonte.ts` | `fonteInicio`, `next/font/local` |
| `src/app/_fontes/outfit-latin-wght-normal.woff2`, `OFL-Outfit.txt` | cópias de `/tmp/outfit/package/files/` e `LICENSE`; sha256 `9e30df840c5a2a5d9a6f5f5b543bb39828711b2639efa4cbeaab36d2ed998ccc` |
| `src/lib/site.ts` | acrescenta `inicio: { titulo, descricao }`; `name`, `locale` e `description` não mudam |
| `src/app/globals.css` | só os tokens da §2 no `:root` |
| `README.md` | linha da Outfit na tabela de fontes; "As duas têm licença" vira "As três"; onde trocar nome, título, cores, fonte e logo |

Decisões:
- **D-1, links com `<a href={ROTAS.x}>`**, como em `PublicLayout`. `next/link` é componente cliente e faz prefetch.
- **D-2, metadados:** `title: siteConfig.name`, `description: siteConfig.inicio.descricao`. `descricao`: "Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular, sem choque de horário." O layout raiz não muda.
- **D-3, `h1`: `clamp(3rem, 6.2vw, 5.25rem)`**, no lugar de `7.4vw, 6.25rem` da §3.3. O título novo é mais longo: medido com a Outfit no protótipo, o valor antigo dá três linhas de 768 a 1600 px; o novo dá duas linhas de 375 a 1600 px e três em 320 px. Fim do botão: 416 px em 375×812, 560 px em 1280. Substitui a V-3.
- **D-4, `h1`–`h3`:** o contêiner define `--fonte-titulo: var(--fonte-inicio)` e `font-family: var(--fonte-inicio), system-ui, sans-serif`. Títulos com peso 600; `a` herda a cor (o global é terroso).
- **D-5, dúvidas:** `<details>` sem `name` e sem `open`; o `summary` contém o texto direto (sem `h3`), `display: flex`, `min-height: 2.75rem`, marcador nativo removido (`list-style: none` e `::-webkit-details-marker`). O sinal é `::after` com `content: ''` e bordas `currentColor`, girado em `[open]`: não é lido em voz alta. Comentário no ponto abaixo do `h2`: "lugar reservado ao mascote". Rodapé: "Dúvidas" (`#duvidas`), Termos e Privacidade; o `nav` passa a se chamar "Rodapé".
- **D-6, ordem do código igual à de leitura:** texto antes da ilustração; a §5.2 inverte só com `order` no desktop (a ilustração não tem foco).
- **D-7, reuso do protótipo:** aproveitar medidas e CSS de `/tmp/plim_proto/gen.py`, trocando as variáveis curtas pelos tokens. Não aproveitar o SVG da marca, os textos com "plim" nem `h4`. No passo 1 do protótipo o "e-mail" cai fora da coluna, porque o `li` em grade trata o `span` como outra célula: envolver o texto num único elemento.

Descartado: manter tudo solto em `src/app/` (varredura por lista de arquivos, fácil de esquecer um) e declarar a Outfit em `fontes.ts` (seria carregada em todas as telas e quebraria o teste de duas chamadas).

## 2. Tokens `--cor-inicio-*`

| Papel | Atual | Alternativo | Uso |
|---|---|---|---|
| `fundo` | `#eef1fc` | `#fff4ec` | página |
| `superficie` | `#ffffff` | `#ffffff` | seções brancas, molduras, mensagens |
| `tinta` | `#161d42` | `#3b0f2b` | texto e foco em fundo claro |
| `realce` | `#3a53b8` | `#a63a10` * | números dos passos (texto) |
| `contorno` | `#4a66d4` | `#c2481a` * | contorno dos horários e do bloqueio |
| `principal` | `#4a66d4` | `#ff6f3c` | faixas, molduras, "Criar conta", bloco cheio, dia escolhido, pontos |
| `principal-forte` | `#3a53b8` | `#ff8a5e` * | hover de "Criar conta" |
| `sobre-principal` | `#ffffff` | `#3b0f2b` | texto, contorno e foco sobre `principal` |
| `destaque` | `#ffe14a` | `#ffe14a` * | botão principal e reserva do Rafael |
| `destaque-forte` | `#ffd21f` | `#ffd21f` * | hover do botão principal |
| `sobre-destaque` | `#161d42` | `#3b0f2b` | texto sobre `destaque`, contorno do 10:00 |
| `suave` | `#ccd5f5` | `#ffd3bd` | blocos comuns, linhas finas |
| `sobre-suave` | `#161d42` | `#3b0f2b` | texto sobre `suave` |
| `escura` | `#161d42` | `#3b0f2b` | faixa do WhatsApp |
| `sobre-escura` | `#ffffff` | `#ffffff` | texto sobre `escura` |

`*` valor escolhido aqui, porque a revisão não o define; os demais vêm da R2-CA-2. `realce` e `contorno` existem à parte porque o laranja `#ff6f3c` tem só 2,77:1 sobre branco.

Pares do teste (atual / alternativo), nas duas paletas:

| Par | Mínimo | Razão |
|---|---|---|
| tinta / fundo; superficie | 4,5 | 14,45 / 15,05; 16,30 / 16,29 |
| realce / fundo | 4,5 | 5,99 / 6,00 |
| sobre-principal / principal; principal-forte | 4,5 | 5,07 / 5,89; 6,75 / 7,02 |
| sobre-destaque / destaque; destaque-forte | 4,5 | 12,51 / 12,50; 11,25 / 11,24 |
| sobre-suave / suave | 4,5 | 11,18 / 11,87 |
| sobre-escura / escura | 4,5 | 16,30 / 16,29 |
| contorno / superficie | 3 | 5,07 / 4,96 |

O foco usa `tinta` nos fundos claros e `sobre-principal` nas faixas `principal`, já cobertos. `principal` nunca é cor de texto nem único limite de controle. Regra do CSS: todo seletor com `background` `principal`, `destaque`, `suave` ou `escura` declara `color` com o `sobre-*` correspondente.

**Conflito encontrado:** `globals.test.ts` recusa qualquer `--cor-*` com matiz entre 290° e 360° (regra "sem rosa"). A tinta alternativa `#3b0f2b` tem matiz 322° e reprovaria a troca. A regra passa a ignorar `--cor-inicio-*` e continua inteira para o tema interno.

## 3. Fonte

`(inicio)/fonte.ts` chama `localFont` com `src: '../_fontes/outfit-latin-wght-normal.woff2'`, `weight: '100 900'`, `display: 'swap'`, `variable: '--fonte-inicio'`, `fallback: ['system-ui', 'sans-serif']`, `adjustFontFallback: 'Arial'`. Só `page.tsx` o importa. `fontes.ts` e `fontes.test.ts` não mudam. A classe `fonteInicio.variable` vai no contêiner da página, não no `<html>`.

## 4. Tarefas (todas do desenvolvedor, em ordem)

| T | Entrega | Pronto quando |
|---|---|---|
| T-1 | tokens, `globals.test.ts`, `site.ts` e `site.test.ts` | pares passam nas duas paletas; tokens antigos com os mesmos valores |
| T-2 | arquivos da Outfit, `fonte.ts` e `fonte.test.ts` | opções, sha256, `wOF2` e OFL conferidos; `fontes.test.ts` intacto |
| T-3 | mover a página; `Marca`, `Ilustracoes`, `Duvidas`, `page.tsx`, CSS | §5 do web-design com as mudanças da revisão; `/` sai `○` no build |
| T-4 | testes unitários e varredura (§5) | todos passam; cada regra da varredura provada com um caso que ela recusa |
| T-5 | E2E (§5) | passam em 320, 375, 768 e 1280 px |
| T-6 | README, capturas nas quatro larguras e `dev.md` | lint, typecheck, build, cobertura ≥ 90% e E2E completos |

## 5. Testes

**Unidade**
- `src/app/globals.test.ts`: tabela da §2 com as duas paletas (a alternativa é uma constante do teste) e o ajuste da regra do rosa. CA-24, R2-CA-2.
- `src/lib/site.test.ts`: `inicio.titulo` exato e `descricao` com os três públicos.
- `(inicio)/fonte.test.ts`: como `fontes.test.ts`, com o mesmo dublê de `next/font/local`.
- `(inicio)/page.test.tsx` (movido; precisa do dublê de `next/font/local`): `h1` exato; um `h1`, um `main`, níveis sem salto; CA-17 no texto sem os nós de `Marca`; três eventos do WhatsApp; preço, dias, "Sem limite de profissionais" e meio de pagamento; perfil, fotos e avaliações verificadas; links por região; ilustrações com "exemplo" e nada focável; oito `details` fechados e sem `name`, com preço e dias de `plano.ts`.
- `(inicio)/varredura.test.ts`: nos arquivos da pasta que não são teste, sem "plim", nome da marca, `'use client'`, `next/link`, `<img` ou `79`/`30 dias` literais (não proibir `30` sozinho: há horários como 09:30). Fora da pasta e de `globals.css`, nenhum `--cor-inicio-` nem `--fonte-inicio`. Todo fundo colorido declara o `sobre-*` par. R2-CA-1.
- `src/components/conformidade.test.ts`: incluir `app/(inicio)` em `PASTAS_DE_UI` (cor literal, `@/server`, `tabIndex`).

**E2E**
- `smoke.spec.ts`: `h1` = `siteConfig.inicio.titulo`; título da aba continua "Agenda Beleza".
- `landing.spec.ts`, reescrito:
  - em 320, 375, 768 e 1280 px: sem rolagem horizontal; nenhum texto das ilustrações cortado (`scrollWidth ≤ clientWidth`) nem nome ou serviço em duas linhas; axe com as dúvidas fechadas e abertas; bordas da marca e do `h1` com diferença ≤ 1 px;
  - 375×812: `h1` em até três linhas e botão inteiro dentro da tela;
  - teclado: ordem do Tab, foco visível, cadastro por Enter, dúvidas abertas por Enter e Espaço; usar `tabAte`, porque `marcarInterativos` não conhece `summary`;
  - alvos ≥ 44 px;
  - paleta alternativa injetada em `:root` com `addStyleTag`: axe sem violações;
  - R2-CA-4: as URLs `.woff2` de `/cadastro` são as de `/` menos exatamente uma; fontes calculadas e cabeçalho de `/cadastro` como hoje. O nome do arquivo não serve de critério, pois o build pode mudá-lo.
- `landing-sem-js.spec.ts` (novo, `javaScriptEnabled: false`): conteúdo visível, dúvida abre por clique e por teclado, links funcionam.

## 6. Riscos

- **Fraunces e Source Sans também são baixadas na `/`** (cerca de 96 KB, contra 32 KB da Outfit), porque o layout raiz as pré-carrega. Evitar exigiria outro layout raiz e mexer nas telas internas. Aceito.
- **Fundo do `body` continua nude:** pode aparecer ao puxar a página além do limite. O contêiner usa `min-height: 100dvh`. Aceito.
- **Listras do bloqueio:** o axe não calcula contraste sobre gradiente. As duas cores são `fundo` e `superficie`, ambas testadas com `tinta`.
- **Nome da marca mais longo:** se quebrar o cabeçalho em 320 px, ajustar em `Marca`; o E2E dessa largura acusa.
- **Paleta alternativa:** amarelo sobre laranja tem 2,12:1. O botão continua identificado pelo texto (12,50), mas se destaca menos; ao escolher a paleta, rever o valor de `destaque`.
