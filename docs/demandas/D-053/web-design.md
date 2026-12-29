# D-053 — Web design: Plim (marca, ícones, cabeçalhos e página inicial)

Autor: web-designer. Revisto em 29/12/2026, com a marca definitiva. Base: `spec.md` revista, conceito aprovado pelo dono (`/tmp/ref_plim/PlimSite.png` e `PlimSite-cel.png`) e geometrias de `referencia/`.

Protótipo medido em 320, 375, 768 e 1280 px: `/tmp/plim_proto/` (`gen.py` gera `i.html` e `h.html`; capturas `p*.png` e `h*.png`). É temporário. Em divergência, vale este documento.

## 1. Diagnóstico da `/` atual

| Problema | Evidência |
|---|---|
| O maior texto é o nome, não a proposta. Não há cabeçalho nem logo | `src/app/page.tsx:30` |
| Só fala com salão e no feminino | `page.tsx:32`, `:36` |
| Três cartões iguais, sem mostrar o produto | `RECURSOS`; `page.module.css` `.recursos li` |
| Seções com a mesma largura, o mesmo fundo e o mesmo peso | `page.module.css` `.pagina` |
| A oferta de teste omite o meio de pagamento | `page.tsx:67` |

## 2. Direção: a mesma reserva, vista de vários lados

A página acompanha uma reserva, a barba do Rafael com Davi às 10:00. Ela é o bloco amarelo na agenda da equipe, o horário escolhido na tela de quem marca e o pedido que ficou com a vaga. As mensagens de WhatsApp falam dela também.

- **Amarelo só tem dois usos:** a reserva do Rafael e o botão "Criar minha conta". Nunca em título, fundo de seção ou enfeite.
- **O produto é a imagem.** Agenda, semana com horários, roteiro do dia e blocos aparecem em HTML e CSS. Não há ícones por recurso, fotos, gradientes, sombras nem cartões repetidos.
- **Fundos em faixas de largura total** dão o ritmo: névoa, branco, névoa, azul, branco, noite, névoa, azul, névoa.
- **"Plim" aparece no `h1` e na logo, e em nenhum outro texto** (RN-2). Ele nunca descreve som ou aviso (RN-9).
- As ilustrações usam a paleta Plim, embora as telas reais sigam no tema terroso. São exemplos, não capturas.

Descartados: moldura de celular (enfeite), imitação da tela do WhatsApp (marca de terceiro) e animação de entrada do bloco amarelo (sugeriria alerta em tempo real).

## 3. Sistema

### 3.1 Tokens novos no `:root`

| Token | Valor | Uso |
|---|---|---|
| `--cor-plim-azul` | `#4a66d4` | palavra, moldura, faixas, "Criar conta", bloco cheio, dia escolhido |
| `--cor-plim-azul-forte` | `#3a53b8` | hover de "Criar conta"; números dos passos |
| `--cor-plim-amarelo` | `#ffe14a` | botão principal e reserva do Rafael |
| `--cor-plim-amarelo-forte` | `#ffd21f` | hover do botão principal |
| `--cor-plim-noite` | `#161d42` | todo texto sobre fundo claro ou amarelo; faixa do WhatsApp |
| `--cor-plim-nevoa` | `#eef1fc` | fundo da página |
| `--cor-plim-azul-claro` | `#ccd5f5` | blocos comuns e linhas finas |
| `--cor-plim-branco` | `#ffffff` | painéis; texto sobre azul e noite |

Nenhum token existente muda. Os novos só são usados pela `/` e pela demonstração em `/dev/componentes`.

### 3.2 Contraste

| Texto ou elemento / fundo | Razão | Regra |
|---|---|---|
| noite / névoa, branco | 14,45; 16,30 | texto |
| noite / amarelo, amarelo-forte | 12,51; 11,25 | texto |
| noite / azul-claro | 11,18 | texto |
| branco / azul, azul-forte | 5,07; 6,75 | texto |
| branco / noite | 16,30 | texto |
| azul-forte / névoa | 5,99 | texto |
| azul / névoa | 4,49 | **só a palavra e formas** (≥ 3); nunca texto |
| azul / branco | 5,07 | contorno dos horários |

Proibidos: branco sobre amarelo (1,30) e amarelo como texto, foco ou contorno sobre fundo claro. O botão amarelo sobre névoa é identificado pelo texto (12,51).

**Foco:** contorno de `--foco-largura`, afastado `--foco-afastamento`. Noite sobre névoa e branco; **branco nas faixas azuis**, inclusive em volta do botão amarelo (o contorno cai sobre o azul). Não há elemento focável na faixa noite.

### 3.3 Tipografia

Só Outfit, variável, subconjunto latino, arquivo local com a licença OFL ao lado (pacote de origem sugerido: `@fontsource-variable/outfit`). Variável `--fonte-plim`, `display: swap`, reserva `system-ui, sans-serif`. Deve ficar em módulo próprio, importado só pela `/`, para as telas internas não a baixarem (CA-28). No contêiner da página: `--fonte-titulo: var(--fonte-plim)` e `font-family: var(--fonte-plim), system-ui, sans-serif`, porque o `globals.css` aplica Fraunces a `h1`–`h3`.

| Papel | Tamanho | Peso | Entrelinha | Espaço entre letras |
|---|---|---|---|---|
| `h1` | `clamp(3rem, 7.4vw, 6.25rem)` (48 px em 375; 94,7 px em 1280) | 600 | 0,96 | −0,035em |
| `h2` | `clamp(2rem, 4.4vw, 3.5rem)` | 600 | 1,05 | −0,025em |
| Preço | `clamp(3rem, 7vw, 5rem)` | 600 | 1 | −0,03em |
| Título de ilustração | `1.375rem` | 600 | 1,25 | 0 |
| `h3`, destaques, botão, passos | `1.25rem` | 600 (passos 400) | 1,3 | 0 |
| Texto de abertura da seção | `1.25rem` | 400 | 1,5 | 0 |
| Texto | `1.0625rem` | 400 | 1,5 | 0 |
| Agenda: nome / serviço e hora | `1rem` / `0.875rem` | 600 / 400 | 1,2 | 0 / −0,01em |

`text-wrap: balance` nos títulos. Parágrafos com no máximo `34rem`.

### 3.4 Grade, espaços e formas

- Lateral: `max(1.25rem, calc((100% - 72rem) / 2))`; a partir de 48rem, `max(2.5rem, …)`. O fundo ocupa a largura toda.
- Celular: uma coluna, texto antes da ilustração, `gap` 2rem, `padding-block` 4rem.
- A partir de 48rem: duas colunas iguais, `gap` 3.5rem, `padding-block` 6rem.
- Entre os elementos de um bloco de texto: 1.25rem.
- Raios: moldura 1.75rem / 2.25rem; botão principal e "Criar conta" 1rem e 0.875rem; blocos e horários 0.75rem; mensagens 1.25rem com o canto inferior esquerdo de 0.375rem.
- **Moldura** (agenda e escolha de horário): fundo branco, borda azul de 0.5rem / 0.875rem, `padding` 0.625rem / `clamp(.875rem, 1.6vw, 1.5rem)`.

## 4. Marca

### 4.1 Componente da palavra

- Um só componente, com a geometria de `referencia/plim-palavra.svg`, em `currentColor` (letras e estrela).
- **Recortar o `viewBox` para `20 0 227 144`.** O original tem 20 unidades vazias à esquerda, que desalinhariam a palavra do título. Os caminhos não mudam.
- `<svg role="img" aria-label={siteConfig.name}>`. Dentro de link, o nome acessível do link é só "Plim". Sem `<title>`, para não anunciar duas vezes.
- Só a altura é definida; a largura segue a proporção 227/144. Nunca encolhe (`flex: none`).

| Onde | Altura no celular | ≥ 48rem | Cor |
|---|---|---|---|
| `/`, cabeçalho e rodapé | 3rem | 4.25rem | `--cor-plim-azul` |
| Cabeçalhos internos | 2.25rem | 2.5rem | `--cor-texto` |

### 4.2 Cabeçalhos internos (público, salão, painel e admin)

O tema atual continua. Só muda o bloco da marca:

- A palavra e o nome do salão (ou o rótulo da área) ficam **na mesma linha**, em vez de um sobre o outro. Assim o descendente do p não encosta no nome. `.marca`: `display: flex; align-items: baseline; gap: var(--espaco-3); min-width: 0`.
- **O descendente:** a linha de base das letras está a 44/144 do pé do desenho. Colocar o SVG em um `<span>` com `line-height: 1` e, no SVG, `vertical-align: calc(var(--altura) * -0.3056)`. A base das letras coincide com a da primeira linha do nome, e o p desce abaixo dela. Margem negativa não funciona aqui.
- Nome do salão: `1rem`, `--cor-texto-suave`, `min-width: 0`, quebra em várias linhas. Não é truncado.
- Em 320 px, "Espaço de Beleza e Bem-Estar Maria Aparecida dos Santos Filhas" ocupa três linhas ao lado da palavra, que mantém 57×36 px. A área do usuário desce para a linha seguinte, como hoje.
- Público da plataforma: o link da marca mantém alvo mínimo de 44 px nos dois eixos; "Entrar" e "Criar conta" não mudam.

### 4.3 Ícones

| Arquivo | Composição do desenho de `plim-icone.svg` |
|---|---|
| `/icon.svg` | fundo com raio 23; letra em `translate(9.5 9.5) scale(.81)` |
| `/favicon.ico`, 16 e 32 px | igual ao `icon.svg`, cantos transparentes |
| `/apple-icon.png`, 180×180 | fundo azul até as bordas, sem raio; letra em `translate(16 16) scale(.68)`, como na referência |

Os caminhos são os mesmos. O que muda é a margem: a 16 px, com a escala 0,68 da referência, o traço tem 1,4 px e a estrela se mistura com o p; com 0,81 as duas partes se distinguem (`/tmp/plim_proto/ic6.png`). Cores: `#4a66d4`, `#ffffff`, `#ffe14a`.

## 5. Página `/`

A página monta o próprio cabeçalho e rodapé, sem `PublicLayout` (que tem o tema e a largura das telas internas). Estrutura: link "Pular para o conteúdo", `header`, `main id="conteudo" tabindex="-1"`, `footer`. O link de pular, quando focado, tem fundo branco e texto noite.

`{preço}` e `{dias}` vêm de `plano.ts` e `format.ts`. Dados das ilustrações também usam `format.ts` quando houver moeda.

### 5.0 Cabeçalho (névoa)

Palavra (link para `/`) à esquerda; à direita, `nav` "Acesso": **Entrar** (texto noite, peso 600, sem sublinhado; sublinha no hover) e **Criar conta** (fundo azul, texto branco, lateral de 1rem). `gap` 0.75rem, alvos de 44 px. Cabe em uma linha em 320 px. Altura: 80 px no celular e 116 px no desktop.

### 5.1 Primeira dobra (névoa)

- **h1:** Tocou, plim, marcou.
- **Texto:** Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular e o horário aparece na sua tela, sem choque com outro.
- **Botão** (link para `/cadastro`): Criar minha conta
- **Nota:** {preço} por mês, com {dias} dias de teste. O teste pede um meio de pagamento.

Botão: altura 3.75rem, lateral 2rem, fundo amarelo, texto noite. Não ocupa a largura toda no celular. `padding-block` da seção: 1.5rem / 4rem no celular, 2rem / 6rem no desktop; `gap` 3rem e `clamp(2rem, 4.4vw, 3.5rem)`.

**Agenda** (`role="img"` na moldura, sem nada focável):
- `aria-label`: **Exemplo de agenda com nomes fictícios: terça, 12 de janeiro, com horários de Ana, Davi e Nina. A barba de Rafael com Davi, às 10:00, acabou de ser marcada.**
- Título: Terça, 12 de janeiro. Colunas: Ana, Davi, Nina. Linhas às 09:00, 10:00, 11:00, 12:00 e 13:00.
- Uma hora = 6rem. Coluna das horas: 2.5rem no celular, 3rem no desktop. As três colunas dividem o resto. Bloco: `top = horas desde 9h × 6rem + 3px`, `height = duração × 6rem − 5px`, largura da coluna − 0.125rem.
- `padding` do bloco: 0.5rem 0.25rem no celular; 0.5rem 0.25rem 0.5rem 0.375rem no desktop. Com essas medidas "Manicure" cabe inteira em 320 px.

| Quem atende | Horário | Bloco | Cor |
|---|---|---|---|
| Ana | 09:00–10:00 | Camila, Escova | azul-claro |
| Ana | 11:00–12:30 | Dora, Tintura | azul, texto branco |
| Davi | 10:00–10:45 | **Rafael, Barba** | **amarelo** |
| Davi | 12:00–13:00 | Téo, Corte | azul-claro |
| Nina | 09:15–10:00 | Lara, Unhas | azul-claro |
| Nina | 11:30–12:30 | Bia, Manicure | azul-claro |

### 5.2 O que cada cliente vê (branco)

- **h2:** Quem marca não precisa criar conta
- **Texto:** Você divulga um endereço só seu. A pessoa abre no celular e escolhe o serviço, com quem e a que horas.
- **Linha:** Na sua página também ficam:
- **Lista**, com linhas finas em azul-claro no topo de cada item: Perfil, fotos e horário de funcionamento / Serviços com preço e duração / Avaliações verificadas, só de quem teve o atendimento concluído

**Escolha de horário** (moldura, `role="img"`), à **esquerda** no desktop:
- `aria-label`: **Exemplo da escolha de horário: barba com Davi, terça, 12 de janeiro, às 10:00.**
- Barba com Davi / 45 min, {moeda de 4500 centavos}
- Semana em sete colunas iguais, dia da semana, número e mês: Ter 12 (escolhido: fundo azul, texto branco, raio 0.75rem), Qua 13, Qui 14, Sex 15, Sáb 16, Dom 17 e Seg 18 (sem horários: número riscado, peso 400), todos "jan".
- Horários em três colunas, `gap` 0.5rem, altura 2.75rem, contorno azul: 09:00, 09:30, **10:00** (amarelo, contorno noite, peso 600), 10:30, 11:00, 14:00.

### 5.3 Vários serviços (névoa)

- **h2:** Vários serviços, cada um com a pessoa certa
- **Texto:** Corte, unhas e escova cabem na mesma reserva. Cada serviço tem seu horário e sua pessoa, tudo no mesmo dia.
- **Apoio:** Você diz quem faz o quê. A página só oferece quem atende aquele serviço.

**Roteiro**, texto real em `<ol>`, sem moldura. Título (`p`): Sábado, 16 de janeiro.
- **09:00** Corte, com Davi, 45 min
- **10:00** Unhas, com Nina, 1 h
- **11:00** Escova, com Ana, 1 h

Hora em 4rem, sem quebra; trilho de 2 px em azul-claro com pontos azuis de 0.75rem (decorativos); serviço em peso 600 e detalhe embaixo.

### 5.4 Sem choque de horário (azul, texto branco)

- **h2:** Dois toques no mesmo horário. Só um marca.
- **Texto:** Quem chega primeiro fica com a vaga. A outra pessoa vê o aviso na tela e escolhe de novo. Vale para a sua página e para a equipe.

**Os dois pedidos**, texto real. Título (`p`): Barba com Davi, 10:00. Depois, `<ul>` com dois blocos empilhados, raio 1.25rem:
- **Rafael** — Horário marcado (amarelo, texto noite)
- **Caio** — Este horário não está mais disponível. Escolha outro horário. (só contorno branco de 2 px; é a mensagem real do produto)

### 5.5 Equipe (branco; colunas alinhadas no topo)

- **h2:** A equipe inteira, cada pessoa na sua agenda
- **Texto:** Convide por e-mail. Cada profissional entra com o próprio acesso e cuida dos próprios horários. Você vê a agenda de todo mundo.

`<ul>` com linhas finas; em cada item, um bloco da agenda e a explicação. No desktop, bloco de até 13rem à esquerda; no celular, bloco em cima.

| Bloco | `h3` | Texto |
|---|---|---|
| **Nina, quinta** / 09:00 às 18:00 (azul-claro) | Jornada | Defina os dias, os horários e as pausas de cada pessoa. |
| **Curso** / 14:00 às 15:30 (listras diagonais branco e névoa, contorno azul) | Bloqueio | Curso, folga ou imprevisto: o horário bloqueado some da sua página. |
| **Lara, unhas** / 18:00 às 19:00 (azul, texto branco) | Encaixe | Precisou atender fora da jornada? A equipe marca, sem passar por cima de outro atendimento. |

As listras indicam bloqueio, como textura de função; são o único `repeating-linear-gradient` da página.

### 5.6 WhatsApp (noite, texto branco; colunas alinhadas no topo)

- **h2:** Mudou o horário? Quem marcou fica sabendo.
- **Texto:** Mensagens automáticas de WhatsApp em três momentos, só para quem autorizou receber.

`<ol>` com `h3` e mensagem (fundo branco, texto noite). No desktop, `h3` em 7rem à esquerda:
- **Marcou** — Olá! Seu horário no Espaço Lume está confirmado para 12/01: 10:00 Barba com Davi. Até lá!
- **Remarcou** — Olá! Seu horário no Espaço Lume foi remarcado: Barba com Davi, agora em 12/01 às 15:00.
- **Cancelou** — Olá! Seu horário no Espaço Lume foi cancelado: Barba, que seria em 12/01 às 15:00.

Seguem os modelos de `docs/whatsapp-templates.md`. Sem logo, verde ou balão do WhatsApp.

### 5.7 Como começar e plano (névoa; duas `section` lado a lado no desktop)

**h2:** Como começar — `<ol>` com linhas finas, números em azul-forte:
1. Crie sua conta e confirme o e-mail. ("e-mail" sem quebra)
2. Cadastre serviços, equipe e horários.
3. Informe um meio de pagamento para começar o teste.
4. Divulgue o endereço da sua página.

**h2:** Um plano só
- **Preço:** {preço}/mês ("/mês" em 1.25rem, peso 400)
- **Texto:** Por salão, barbearia ou studio. Sem limite de profissionais.
- **Condições:** São {dias} dias grátis, contados a partir do momento em que você informa o meio de pagamento. Se cancelar durante o teste, não há cobrança.

Sem caixa e sem botão: a chamada final vem logo abaixo.

### 5.8 Chamada final (azul, texto branco)

- **h2:** Sua agenda pode abrir hoje.
- **Botão:** Criar minha conta
- **Linha:** Já tem conta? **Entrar** (link sublinhado, branco, alvo de 44 px)

### 5.9 Rodapé (névoa)

Palavra (link para `/`), **Termos de Uso** e **Política de Privacidade** em `nav` "Informações legais". Noite, sublinhados, alvo de 44 px, quebram linha no celular.

### 5.10 Por largura

| | 375×812 | 768 | 1280 |
|---|---|---|---|
| Colunas | 1 | 2 | 2 |
| `h1` | 48 px, 2 linhas | 56,8 px, 2 linhas | 94,7 px, 2 linhas |
| Fim do botão principal | 416 px | 547 px | 575 px |
| Início da agenda | 535 px | 148 px, à direita | 148 px, à direita |

Em 320 px o botão termina em 446 px.

### 5.11 Metadados

Título: **Plim** (CA-16). Descrição: **Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular, sem choque de horário.**

## 6. Estados e interação

- Página estática: não há vazio, carregamento, erro nem sucesso. Nada depende de JavaScript.
- Única transição: cor de fundo dos botões, `--duracao`; desligada em movimento reduzido.
- Tabulação: pular, Plim, Entrar, Criar conta, Criar minha conta, Criar minha conta (final), Entrar, Plim (rodapé), Termos, Privacidade.
- Zoom de 200% e fonte maior: a largura efetiva cai abaixo de 48rem e a página passa a uma coluna.

## 7. Arquivos afetados

- **Novos:** geometrias e componente da palavra em `src/components/layout/`; peças da página ao lado de `src/app/page.tsx`; módulo e arquivo da Outfit com a licença em `src/app/_fontes/`; `src/app/icon.svg`, `favicon.ico`, `apple-icon.png` e o gerador.
- **Alterados:** `src/app/{globals.css,page.tsx,page.module.css}`, `src/lib/site.ts`, `src/components/layout/{PublicLayout,PanelLayout,AdminLayout}.tsx`, `Layout.module.css`, `/dev/componentes` (palavra nas duas cores e alturas, e ícone a 16, 32 e 180 px).
- **Testes:** `globals.test.ts` (pares da §3.2), `fontes.test.ts`, `page.test.tsx`, `layout.test.tsx`, `Layouts.test.tsx`, `e2e/smoke.spec.ts`, `e2e/landing.spec.ts`.
- "Criar minha conta" e "Entrar" aparecem duas vezes; os testes precisam buscar por região.

## 8. Critérios de revisão visual

- V-1: em 375×812, `h1`, texto, botão e nota inteiros e o topo da agenda visíveis sem rolar.
- V-2: em 320, 375, 768 e 1280 px, sem rolagem horizontal; nenhum nome, serviço ou hora das ilustrações quebra ou é cortado.
- V-3: `h1` com 48 px em 375 e entre 94 e 95 px em 1280, sempre em duas linhas.
- V-4: amarelo só no botão principal (duas vezes) e na reserva do Rafael (agenda, horário 10:00 e bloco "Horário marcado").
- V-5: nenhum texto branco sobre amarelo nem texto em azul sobre névoa; pares da §3.2 conferidos em `globals.test.ts`.
- V-6: a borda esquerda da palavra alinha com a do `h1` (diferença de até 1 px) em todas as larguras.
- V-7: cabeçalho, seções e rodapé da `/` começam na mesma linha vertical.
- V-8: nas telas internas, a base das letras da palavra coincide com a da primeira linha do nome do salão (até 1 px), e o descendente não toca em nenhum texto nem na borda do cabeçalho.
- V-9: com o nome longo da §4.2 em 320 px, a palavra mede 57×36 px (±1) e nada se sobrepõe.
- V-10: telas internas com cores e fontes de antes; só a marca e sua disposição mudam.
- V-11: ícone a 16 px, em aba clara e escura: p e estrela separados e reconhecíveis.
- V-12: foco visível em todos os links, noite nos fundos claros e branco nas faixas azuis; ordem da §6.
- V-13: as duas molduras têm `role="img"`, um `aria-label` cada, com a palavra "Exemplo", e nada focável dentro.
- V-14: sem foto, sombra, ícone por recurso, emoji, travessão no texto ou caixa alta; o único gradiente é o das listras do bloqueio.
- V-15: nenhuma cor literal fora do `:root` e dos arquivos de ícone; só `@media (min-width: 48rem)`.
- V-16: alvos de link e botão com pelo menos 44×44 px, exceto os que estão dentro de frase, que têm 44 px de altura.
- V-17: axe sem violações nas quatro larguras.

## 9. Conflitos e dúvidas

- **Diferença de aparência:** quem sai da `/` para `/cadastro` passa do azul ao tema terroso. É consequência da decisão de limitar a paleta à `/`; a palavra desenhada faz a ligação. Sugestão para outra demanda: levar a paleta a `/entrar` e `/cadastro`.
- **Ajustes em relação ao conceito aprovado:** no celular a palavra vai de 72 para 48 px, para o cabeçalho caber em uma linha a 320 px, e a moldura e os recuos da agenda diminuem, porque "Manicure" era cortada. Preço com centavos, pelo `format.ts` (S-5).
- **Margem dos ícones pequenos** (§4.3): muda só a escala, não os caminhos. O teste da CA-10 deve comparar os caminhos.
- **Se o nome mudar (INPI):** a seção 5 continua válida, exceto o `h1`.
- **Dúvidas bloqueantes:** nenhuma.
