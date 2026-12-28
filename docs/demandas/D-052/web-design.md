# D-052 — Web design: logo, favicon e nova página inicial

Autor: web-designer. Data: 28/12/2026. Base: `spec.md` (S-1 a S-4 aprovadas).
Protótipo de referência, verificado em 320, 375, 768 e 1280 px: `/tmp/logo/proto/index.html` (CSS em `pagina.css`, geometria em `simbolo.json`, ícones `icone-16.svg` e `icone-apple.svg`, capturas `p-*.png`, `dobra-375.png`, `icones.png`). Ele é temporário. Em divergência, vale este documento.

## 1. Diagnóstico

| Problema | Evidência |
|---|---|
| A marca não aparece como marca: o nome é o `h1`, sem símbolo nem cabeçalho | `src/app/page.tsx:30`; `antes-375.png` |
| O maior texto da tela não diz o que o produto faz nem para quem | `page.tsx:30-33` |
| Nada mostra o produto. Barbearias e studios não se reconhecem | `page.tsx:32`, `RECURSOS` |
| Três cartões iguais dão o mesmo peso a tudo e, em 1280 px, deixam caixas meio vazias | `page.module.css` `.recursos li`; `antes-1280.png` |
| Todas as seções têm a mesma largura, fundo e tamanho de título: não há ritmo | `antes-1280.png` |
| A oferta de teste omite o meio de pagamento, e a ação não se repete junto do preço | `page.tsx:60-69` |

## 2. Direção: a barra é a reserva

A travessa do A é uma barra terracota que passa do contorno da letra. Na `/`, a mesma barra é o horário reservado na folha de agenda: ela também passa da borda da folha. É a única forma chamativa da página; o resto é papel, linha fina e texto.

- Mantém fontes, tons e respiro. Muda a escala do título, entra uma faixa escura, e linhas de separação substituem os cartões.
- Descartados: grade com uma coluna por profissional (em 375 px, colunas de cerca de 100 px cortam o nome do serviço); captura do painel (ilegível no celular); fotos e ícones por recurso.
- A folha é uma ilustração com o tempo na horizontal. A agenda do painel é vertical. Por isso o texto a chama de "exemplo", nunca de "tela do sistema".

## 3. Sistema

### 3.1 Tokens novos (dois, no `:root`)

| Token | Valor | Uso |
|---|---|---|
| `--cor-marca-clara` | `#e0a075` | só a barra sobre fundo escuro (ícones, faixa escura). Nunca em texto nem sobre fundo claro |
| `--texto-4xl` | `3.5rem` | `h1` e `h2` da faixa escura a partir de 48rem; preço em qualquer largura |

Por que a cor é necessária: `--cor-primaria` sobre `--cor-texto` dá só 3,08:1, e no ícone a barra precisa se distinguir do A claro.

### 3.2 Contraste

| Par | Razão |
|---|---|
| `texto` / `superficie` (A, folha) | 15,47 |
| `primaria` / `superficie` (barra da marca) | 5,02 |
| `sobre-primaria` / `primaria` (botão, reserva) | 4,92 |
| `sobre-primaria` / `texto` (faixa escura) | 15,14 |
| `marca-clara` / `texto` (marcadores) | 7,07 |
| `marca-clara` / `primaria-forte` (barra do ícone) | 3,56 |
| `sobre-primaria` / `primaria-forte` (A do ícone) | 7,62 |
| `texto` / `superficie-alt` (blocos, preço) | 13,29 |
| `texto-suave` / `fundo`, `superficie`, `superficie-alt` | 6,82; 7,22; 6,21 |

Acrescentar a `globals.test.ts`: `marca-clara` / `texto` ≥ 3, `marca-clara` / `primaria-forte` ≥ 3, `sobre-primaria` / `texto` ≥ 4,5.

### 3.3 Tipografia

| Elemento | 375 px | ≥ 48rem |
|---|---|---|
| `h1` | `--texto-3xl`, 500, entrelinha 1,1, espaço entre letras −0,015em | `clamp(2.25rem, 4.4vw, var(--texto-4xl))` |
| `h2` da faixa escura | `--texto-3xl` | igual ao `h1` |
| Demais `h2` | `--texto-2xl` | `--texto-3xl` |
| `h3` e `dt` da seção 2 | `--texto-xl`, Fraunces 500 | igual |
| Texto de abertura | `--texto-lg`, 1,5, `--cor-texto-suave` | igual |
| Folha: legenda e horas | `--texto-sm` | igual |
| Folha: nomes | `--texto-sm` | `--texto-base` |
| Folha: serviços | `--texto-sm` | `clamp(var(--texto-sm), 1.25vw, var(--texto-base))` |

`text-wrap: balance` em `h1` e `h2`.

### 3.4 Grid e espaços

- Conteúdo: `max-width: var(--largura-conteudo)`, laterais de `--espaco-4` (celular) e `--espaco-8` (≥ 48rem). Fundos da faixa escura e do preço ocupam a largura toda.
- Respiro vertical das seções: `--espaco-12` no celular, `5rem` a partir de 48rem. Abertura: `--espaco-6` / `--espaco-12` no celular, `--espaco-16` a partir de 48rem.
- Raios: folha e botão `--raio`; blocos da agenda `0.25rem`; barra totalmente arredondada (`999px`). Sem sombras.

## 4. Marca

### 4.1 Geometria (fonte única)

Um módulo guarda dois desenhos, `padrao` e `pequeno`, cada um com caminho da letra, retângulo da barra e `viewBox`. O vão ao redor da barra já está no caminho: não há máscara, `clip-path`, `id` nem retângulo da cor do fundo, e o símbolo funciona sobre qualquer cor.

**`padrao`** — A da Fraunces (peso 600, óptico 72), sem a travessa fina original. `viewBox="7 5.5 54 54"`.
Barra: `x=23 y=37.5 width=37 height=7.5 rx=3.75`. Letra:

```
M21.91 56.79Q21.91 57.24 21.59 57.51Q21.27 57.8 20.59 57.8H9.16Q8.48 57.8 8.16 57.52Q7.83 57.24 7.83 56.79Q7.83 56.42 8.05 56.19Q8.26 55.95 8.74 55.73L10 55.28Q11.13 54.81 11.98 53.76Q12.83 52.72 13.55 50.31L25.18 12.96Q25.64 11.47 25.34 10.7Q25.03 9.93 23.82 9.48Q23.1 9.15 22.79 8.88Q22.48 8.6 22.48 8.2Q22.48 7.72 22.81 7.45Q23.16 7.2 23.86 7.2H39.89Q40.58 7.2 40.91 7.45Q41.25 7.72 41.25 8.19Q41.25 8.61 40.95 8.9Q40.65 9.2 39.96 9.43Q39.03 9.65 38.84 10.11Q38.66 10.56 39 11.66L46.6 35H35.46L27.86 11.29L28.91 10.05L16.49 50.06Q16.03 51.54 16.22 52.56Q16.41 53.56 17.2 54.22Q17.99 54.88 19.34 55.36L20.93 55.75Q21.42 55.93 21.66 56.16Q21.91 56.37 21.91 56.79ZM50.66 47.5L52.33 52.63Q52.77 53.98 53.37 54.65Q53.98 55.32 55.01 55.57Q55.7 55.82 55.94 56.09Q56.17 56.34 56.17 56.79Q56.17 57.24 55.84 57.51Q55.51 57.8 54.8 57.8H38.87Q38.18 57.8 37.84 57.51Q37.51 57.24 37.51 56.79Q37.51 56.37 37.76 56.14Q38.01 55.9 38.54 55.73L40.46 55.36Q41.37 55.11 41.45 54.53Q41.53 53.97 41.15 52.79L39.46 47.5Z
```

**`pequeno`** — A sem serifa, traço grosso, barra alinhada à grade de pixels. `viewBox="0 0 16 16"`.
Barra: `x=6.5 y=9 width=8.5 height=2 rx=1`. Letra: `M5 2H10L11.8 8H8.6L7.3 4L4.4 14H1.5ZM9.8 12H13L13.6 14H10.4Z`.

### 4.2 Componente `Marca` (novo, `src/components/layout/`)

- Estrutura: `<span>` com `<svg aria-hidden="true" focusable="false">` (desenho `padrao`) e `<span>{siteConfig.name}</span>`. Sem `<title>`. O link, quando houver, fica fora do componente.
- Símbolo: `1.75rem` no celular, `2rem` a partir de 48rem, `flex: none`. Espaço até o nome: `0.375rem` e `--espaco-2`.
- Nome: Fraunces 500, `--texto-xl`, entrelinha 1,2, espaço entre letras −0,01em, `white-space: nowrap`. Símbolo e nome centralizados na vertical.
- Cores: letra do símbolo e nome `--cor-texto`; barra `--cor-primaria`. Só existe a versão clara: nenhuma tela põe a marca sobre fundo escuro.
- Link da marca: foco global, alvo de `--alvo-minimo`, sem sublinhado, como hoje.
- Painel, admin e salão: a marca substitui o nome em texto; nome do salão ou rótulo da área segue na linha de baixo, alinhado à esquerda do símbolo, quebrando linha se for longo.

### 4.3 Ícones

| Arquivo | Desenho | Composição |
|---|---|---|
| `icon.svg` | `pequeno` | fundo 16×16, raio 3 |
| `favicon.ico` (16 e 32) | `pequeno` | igual, cantos transparentes |
| `apple-icon.png` (180×180) | `padrao` | fundo opaco até a borda, sem raio (o iOS recorta); em base 64, `translate(9.5 9.5) scale(.703)` |

Cores: fundo `#74462d` (`--cor-primaria-forte`), letra `#fffaf5` (`--cor-sobre-primaria`), barra `#e0a075` (`--cor-marca-clara`). O `icon.svg` usa o desenho `pequeno` porque os navegadores o exibem na aba a 16 px, onde o traço fino do `padrao` some (`icones.png`). Em aba escura (`#202124`) o fundo do ícone tem 2,04:1; o reconhecimento vem do A claro.

## 5. Página `/`

Usa `PublicLayout` (plataforma): link de pular, marca, "Entrar", "Criar conta", rodapé legal. O layout precisa de uma opção de **conteúdo em largura total**: `main` sem `max-width` nem `padding`, com cabeçalho e rodapé alinhados à coluna de conteúdo: `padding-inline: max(var(--espaco-8), calc((100% - var(--largura-conteudo)) / 2 + var(--espaco-8)))` a partir de 48rem. As outras telas não mudam.

`{preço}` e `{dias}` vêm de `plano.ts` e `format.ts`.

### 5.1 Abertura

- **h1:** Agenda aberta para reservas no seu salão, barbearia ou studio
- **Texto:** Clientes escolhem serviço, profissional e horário pelo celular, sem criar conta. A reserva entra direto na agenda da equipe.
- **Botão primário** (link para `/cadastro`): Criar conta do negócio
- **Ao lado do botão:** {dias} dias grátis. O meio de pagamento é pedido ao iniciar o teste.

Celular: uma coluna nesta ordem, depois a folha. Em 375×812, o botão termina em 416 px e a folha começa em 508 px. A partir de 48rem: duas colunas iguais, `gap --espaco-12`, centralizadas na vertical, folha à direita. "Entrar" fica só no cabeçalho.

O botão tem altura mínima de `3rem`, lateral de `--espaco-6`, peso 600; hover em `--cor-primaria-forte`, sem trocar o fundo quando em foco (regra de `Button.module.css`).

### 5.2 Folha de agenda (`<figure>`)

- `figcaption`, no topo: **Uma manhã de exemplo, com nomes fictícios**
- Eixo de 9h a 12h (`aria-hidden`), com linhas verticais de 1 px em `--cor-borda-sutil` nas quatro horas. São a régua da agenda, não enfeite.
- Três linhas, em lista. O nome em peso 600, com fundo `--cor-superficie` para interromper a régua; o tipo de negócio em `--cor-texto-suave`:

| Linha | Horários |
|---|---|
| **Lia**, salão | 9h–10h Escova; 10h30–12h Coloração |
| **Davi**, barbearia | 9h15–10h Barba; **10h45–12h15 Corte e barba (reserva)** |
| **Nina**, studio | 9h–10h15 Unhas em gel; 10h45–11h45 Sobrancelha |

- Legenda, com uma barra de `1.25rem × 0.375rem` à esquerda: **Reserva feita pelo celular: corte e barba com Davi, às 10h45.**
- Posição pelo tempo: `left = minutos desde 9h / 180`, `width = duração / 180 − 2px`. Altura da faixa: `2.25rem` (celular) e `3rem`.
- Blocos comuns: `--cor-superficie-alt`, `--cor-texto`. Reserva: `--cor-primaria`, `--cor-sobre-primaria`, peso 600, lateral `0.875rem`.
- A reserva termina às 12h15 e por isso passa da borda da folha (cerca de 7 px em 375, 12 px em 1280). A folha não pode ter `overflow: hidden`; a barra nunca encosta na borda da tela.
- Folha: `--cor-superficie`, borda `--cor-borda-sutil`, `padding` de `--espaco-4` / `--espaco-6`.
- Leitor de tela: cada bloco é item de lista com o horário em texto oculto antes do serviço ("9h às 10h, Escova"); na reserva, "10h45 às 12h15, Corte e barba, reservado". Nada recebe foco nem parece clicável.

### 5.3 Página do negócio

**h2:** Uma página do seu negócio que recebe reservas

`dl` com linhas separadas por `--cor-borda-sutil`:

- **Apresentação** — Perfil, fotos, serviços com preço e duração e horário de funcionamento, em um endereço só seu.
- **Reserva** — Corte com uma pessoa e unhas com outra cabem na mesma reserva. Para cada serviço, clientes escolhem quem atende e a que horas.
- **Reputação** — As avaliações verificadas só podem ser escritas por quem teve o atendimento concluído.

≥ 48rem: colunas 5fr / 7fr; na `dl`, termo em `10rem` e descrição ao lado.

### 5.4 Faixa escura (fundo `--cor-texto`, texto `--cor-sobre-primaria`)

**h2:** Dois pedidos para o mesmo horário. Só um vira reserva.

**Texto** (`--texto-lg`): O horário de cada profissional é reservado uma única vez, venha o pedido da página ou da equipe.

Lista, cada item com a barra pequena em `--cor-marca-clara` (via CSS):

- Cada profissional tem sua jornada semanal, com pausas e folgas.
- Almoço, curso ou feriado viram bloqueio e somem dos horários oferecidos.
- Quando precisar atender fora da jornada, a equipe registra um encaixe.
- Cada profissional entra com o próprio acesso e vê a própria agenda.

≥ 48rem: título grande ocupando as duas colunas (máximo `44rem`); abaixo, texto (5fr) e lista (7fr). Sem links aqui: `--cor-foco` não aparece sobre este fundo.

### 5.5 WhatsApp

**h2:** Mudou o horário? O WhatsApp avisa.
**Texto:** Mensagens automáticas para quem autorizou receber.

`dl`, termo em Source Sans 600:

- **Ao reservar** — Confirmação com data, horário, serviço e profissional
- **Ao remarcar** — Mensagem de remarcação com o novo horário
- **Ao cancelar** — Mensagem de cancelamento

Composição igual à 5.3.

### 5.6 Preço e começo (fundo `--cor-superficie-alt`)

**h2:** Um plano para a equipe inteira
**Preço** (`--texto-4xl`, Fraunces 500; "/mês" em `--texto-lg`, corpo): {preço}/mês
**Textos:**
- Sem limite de profissionais. O preço é por estabelecimento, seja salão, barbearia ou studio.
- São {dias} dias grátis. O meio de pagamento é pedido ao iniciar o teste; se você cancelar durante esse período, nada é cobrado. Depois dele, a cobrança é mensal.

**Botão:** Criar conta do negócio

**h3:** Como começar — `<ol>`, numerada porque a ordem é real:

1. Crie a conta e confirme seu e-mail.
2. Cadastre serviços, profissionais e jornadas.
3. Informe o meio de pagamento para iniciar o teste.
4. Divulgue o endereço da sua página.

≥ 48rem: preço (7fr) e passos (5fr). Celular: preço, botão, passos. Números em Fraunces, `--cor-primaria-forte`; linhas em `--cor-borda-controle`.

### 5.7 Metadata

Título "Agenda Beleza". Descrição: **Agenda online para salões de beleza, barbearias e studios receberem reservas pelo celular.**

## 6. Estados e interação

Página estática: não há vazio, carregamento, erro nem sucesso. Sem animação; a única transição é a cor do botão (`--duracao`), desligada em movimento reduzido. Tudo funciona sem JavaScript.
Tabulação: pular, marca, Entrar, Criar conta, botão da abertura, botão do preço, Termos, Privacidade.
Em 320 px, o cabeçalho quebra em duas linhas, como já acontece hoje.

## 7. Arquivos afetados

- Novos: fonte da geometria, `Marca` (tsx, css, teste), folha de agenda ao lado da página, `src/app/icon.svg`, `src/app/favicon.ico`, `src/app/apple-icon.png`, procedimento de geração.
- Alterados: `src/app/{globals.css,page.tsx,page.module.css}`, `src/lib/site.ts`, `src/components/layout/{Estrutura,PublicLayout,PanelLayout,AdminLayout}.tsx` e `Layout.module.css`, `/dev/componentes`.
- Testes: `globals.test.ts`, `page.test.tsx`, `layout.test.tsx`, `Layouts.test.tsx`, `e2e/smoke.spec.ts`, `e2e/landing.spec.ts`.
- Atenção: "{dias} dias grátis" e "Criar conta do negócio" aparecem duas vezes, e "Criar conta" é parte do segundo nome. Os testes devem usar nome exato e região.

## 8. Critérios de revisão visual

- V-1: em 375×812, `h1` e botão inteiros e as linhas de Lia e Davi da folha visíveis sem rolar.
- V-2: sem rolagem horizontal em 320, 375, 768 e 1280 px; nenhum nome de serviço da folha é cortado.
- V-3: a borda direita da reserva passa da borda da folha e fica dentro da tela nas quatro larguras.
- V-4: `h1` com 36 px em 375 e 56 px em 1280.
- V-5: o SVG da marca não tem `mask`, `clip-path` nem elemento com a cor do fundo; o vão da barra mostra o que está atrás.
- V-6: símbolo com 28×28 px em 375 e 32×32 px em 1280, nos quatro cabeçalhos, inclusive com nome de salão longo.
- V-7: a 16 px, em aba clara e escura, distinguem-se perna esquerda, topo e barra do A.
- V-8: nenhum cartão além da folha; nenhum gradiente além da régua dela; nenhum texto em caixa alta, emoji ou foto.
- V-9: `--cor-marca-clara` só aparece sobre fundo escuro; nenhuma cor literal fora do `:root` e dos arquivos de ícone.
- V-10: o botão primário aparece duas vezes, com o mesmo texto e destino.
- V-11: cabeçalho, conteúdo e rodapé da `/` começam na mesma linha vertical em 1280 px.
- V-12: ordem de tabulação da §6, com foco visível; axe sem violações nas quatro larguras.

## 9. Conflitos e dúvidas

- **Largura do layout:** `Estrutura` limita o `main` a 72rem; a faixa escura exige a opção da §5. Alternativa, se for recusada: faixa escura e preço como blocos com `--raio-grande` dentro da coluna.
- **Troca do símbolo:** se vencer o pente ou o espelho, a ligação com a barra da agenda enfraquece, mas a página continua válida. A opção vencedora precisará do seu desenho `pequeno`.
- **Dúvidas bloqueantes:** nenhuma.
