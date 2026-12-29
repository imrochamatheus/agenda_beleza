# D-052: Desenho da divulgação da página pública

Autor: web-designer. Data: 28/12/2026. Base: `spec.md` (RN-8, RN-10..RN-13, RN-22..RN-26).
Evidência: leitura do código e esboços em Chromium com as fontes e o `globals.css` do projeto, em `/tmp/d052` (fora do repositório: `folha2.png` com as prévias, `painel-375/768/1280.png` com o painel). **O app não foi aberto** (`node_modules` ausente). Nos esboços, a foto é um padrão de listras e a matriz do QR é fictícia.

## 1. Diagnóstico

| # | Problema | Evidência |
|---|---|---|
| P1 | O link compartilhado chega sem imagem; o salão não se distingue de um link qualquer | `src/app/(publico)/[slug]/page.tsx:41-48` |
| P2 | O gestor vê `/{slug}`, que não serve para enviar a ninguém: falta o domínio, não é link e não há como copiar | `FormularioSlug.tsx:46-48` |
| P3 | O endereço, que se usa toda semana, fica no fim da página, depois do formulário de regras, que quase não muda. No celular são várias telas de rolagem | `configuracoes/page.tsx:60-67` |
| P4 | A única ação da seção é "Trocar endereço", em botão primário: a operação rara e de maior efeito tem o maior destaque | `FormularioSlug.tsx:96-98` |

## 2. Direção

**Prévia: "a placa do salão".** Uma faixa terracota com o nome em serifa clara, como letreiro, e a foto inteira acima, sem texto por cima. Quem recebe o link reconhece o salão pela foto e pelo nome. Sem foto, a placa ocupa tudo. O fundo escuro se destaca do balão claro do WhatsApp e dá 7,6:1 ao nome.

**Painel: "pronto para divulgar".** Um bloco com o link e o QR, nesta ordem, antes do formulário de troca. A ação principal passa a ser "Copiar link".

Descartado:
- **Nome sobre a foto**: exigiria véu ou gradiente, e a leitura dependeria da foto.
- **Foto de um lado e nome do outro**: o recorte quadrado cortaria os dois.
- **Fundo nude na prévia**: perde presença em miniatura.
- **Cidade, "Agende online" ou a URL na imagem**: envelhecem (mudança, suspensão, troca de slug), e título e descrição já os mostram.

## 3. Sistema

Nenhum token, cor ou ponto de quebra novo. Contrastes calculados (WCAG 2.x):

| Par | Uso | Razão |
|---|---|---|
| `--cor-sobre-primaria` #fffaf5 / `--cor-primaria-forte` #74462d | nome do salão na prévia | 7,62 |
| `--cor-superficie-alt` #f2ebe3 / `--cor-primaria-forte` | marca na prévia | 6,69 |
| `--cor-primaria-forte` / `--cor-superficie` | link | 7,79 |
| `--cor-texto-suave` / `--cor-superficie` | textos de ajuda | 7,22 |
| `--cor-aviso-texto` / `--cor-aviso-fundo` | aviso | 7,25 |
| `--cor-sucesso-texto` e `--cor-erro-texto` / `--cor-superficie` | resultado da cópia | > 7 |

O QR é a única peça em preto e branco puros (RN-23).

## 4. Imagem de prévia (1200×630)

### 4.1 Geometria (px, origem no canto superior esquerdo)

O recorte quadrado central vai de x=285 a x=915. **Todo o texto fica em x=310..890** (580 de largura, 25 de folga por lado), centralizado em x=600.

| Elemento | Com foto | Sem foto |
|---|---|---|
| Fundo `--cor-primaria-forte` | 0,0 1200×630 | 0,0 1200×630 |
| Foto | 0,0 1200×360 (ver 4.2) | não há |
| Caixa do nome | 310,376 580×180 | 310,100 580×400 |
| Caixa da marca "Agenda Beleza" | 310,568 580×36 | 310,540 580×36 |

O bloco de linhas do nome fica centralizado na vertical dentro da sua caixa. Sem gradiente, sombra, borda, canto arredondado, ícone ou filtro na foto.

### 4.2 Foto

- **Proporção largura/altura ≥ 1,2:** cobre 1200×360, corte centralizado.
- **Menor que 1,2 (retrato ou quadrada):** cobre 630×360 em x=285, corte centralizado, com o fundo terracota dos lados. Em 1200×360, uma foto 3:4 mostraria só 22% da altura; assim mostra 43%. A miniatura quadrada tem a mesma composição nos dois casos.
- Nunca distorcer. Foto pequena pode ser ampliada.

### 4.3 Tipografia

- Nome: **Fraunces, peso 600, eixo óptico 72**, cor `--cor-sobre-primaria`, espaçamento normal. O corte óptico máximo tem traços finos que somem em miniatura; por isso 72 e 600, e não o 500 dos títulos do site.
- Marca: Fraunces 600, eixo óptico 72, 30/36 px, `--cor-superficie-alt`, como no cabeçalho do site.
- Source Sans 3 não é usada na imagem: são só dois textos.

**Escolha do tamanho do nome.** Percorrer os níveis na ordem e usar o primeiro em que o nome, quebrado só entre palavras, respeita o máximo de linhas, a largura de 580 e a altura da caixa. O último nível também pode quebrar dentro da palavra.

| Nível | Com foto: corpo/entrelinha × linhas | Sem foto: corpo/entrelinha × linhas |
|---|---|---|
| 1 | 84/90 × 2 | 104/112 × 2 |
| 2 | 68/76 × 2 | 88/96 × 2 |
| 3 | 52/58 × 3 | 72/80 × 4 |
| 4 | 44/50 × 3 | 56/64 × 5 |
| 5 | 36/42 × 4 | 44/52 × 6 |
| 6 (quebra na palavra) | 28/34 × 5 | 36/44 × 8 |

Resultados medidos no esboço (corpo × linhas):

| Nome | Com foto | Sem foto |
|---|---|---|
| "Lú" | 84 × 1 | 104 × 1 |
| "Studio Aurora" | 84 × 1 | 104 × 2 |
| "Espaço Beleza & Bem-Estar da Ana" | 68 × 2 | 72 × 2 |
| "Instituto de Beleza e Estética Avançada Maria Aparecida dos Santos Vila Madalena" (80) | 44 × 3 | 56 × 4 |
| 80 letras "W" sem espaço (pior caso) | 28 × 4 | 36 × 5 |

O nome nunca é cortado nem recebe reticências. Uma pequena diferença de nível entre motores de texto é aceitável; sair da caixa não é.

### 4.4 Casos

- **Símbolo sem glifo:** omitir e reduzir os espaços que sobrarem a um.
- **Nome só de símbolos:** versão sem foto ou com foto normal, com "Agenda Beleza" na caixa do nome e sem a linha da marca (não repetir).
- **Falha da foto:** versão sem foto, completa; nunca um espaço vazio de 360 px.
- **Agendamento indisponível:** a mesma imagem.
- **Texto alternativo (`og:image:alt`), igual nas duas versões:** `Prévia da página de {nome} no Agenda Beleza`. Não menciona foto, porque os metadados não sabem se ela falhou.

## 5. Painel: seção "Endereço público"

### 5.1 Posição

Em `/painel/configuracoes`: `h1` → links "Outras configurações" → **Endereço público** → Dados e regras de horário. A seção sobe inteira; nada é removido.

### 5.2 Ordem do conteúdo

1. `h2` "Endereço público" (mantém `id="config-endereco"`).
2. Aviso de agendamento indisponível, só quando se aplica (5.5).
3. Bloco "Divulgação": link e QR.
4. `h3` "Trocar endereço" com o formulário atual, sem mudança de campos, textos, ids ou foco. O botão "Trocar endereço" passa a `secundaria`.
5. `h3` "Endereços anteriores", como hoje.

A linha "Endereço público atual: /slug" sai: o link completo do bloco a substitui e contém a mesma informação.

### 5.3 Composição

Celular (375):
```
Endereço público                        h2
┌────────────────────────────────────┐
│ Link da sua página                 │  rótulo, 600
│ https://agendabeleza.com.br/       │  link, --texto-lg, 600
│ studio-aurora                      │
│ [ Copiar link ]  Link copiado.     │  primário + resultado
│ ────────────────────────────────── │
│ QR code                            │  h3
│ ┌──────────┐                       │
│ │ QR 192px │                       │
│ └──────────┘                       │
│ Abre o mesmo link. Use no balcão,  │
│ no espelho ou no cartão de visita. │
│ [ Baixar PNG ]  [ Baixar SVG ]     │  secundários
│ PNG para redes sociais e impressão │  ajuda
│ simples. SVG para gráfica, em      │
│ qualquer tamanho.                  │
│ Se você trocar o endereço, o QR    │  ajuda
│ code já impresso continua          │
│ funcionando: o endereço antigo     │
│ leva ao novo.                      │
└────────────────────────────────────┘
Trocar endereço                         h3
…
```

A partir de 48rem, só a parte do QR muda para duas colunas:
```
│ ┌──────────┐  QR code
│ │ QR 192px │  Abre o mesmo link. Use no balcão…
│ │          │  [ Baixar PNG ]  [ Baixar SVG ]
│ └──────────┘  PNG para redes sociais…
│               Se você trocar o endereço…
```

- **Bloco:** `max-width: 40rem`, fundo `--cor-superficie`, borda 1px `--cor-borda-sutil`, `--raio-grande`, padding `--espaco-4` (celular) e `--espaco-6` (48rem). Um só bloco, dividido por uma linha de 1px; sem cartões internos.
- **Colunas do QR em 48rem:** `12rem minmax(0, 1fr)`, vão `--espaco-6`. Em 768 px a coluna de texto fica estreita e os botões podem empilhar; é o esperado.
- **Ordem no HTML:** título, imagem, texto, botões, ajudas. A grade só reposiciona a imagem.
- **1280 px:** o bloco continua em 40rem, alinhado à esquerda com os formulários.

### 5.4 Componentes

**Link.** `<a href={url}>` com a URL inteira como texto, com `https://`, na mesma aba. Um `<wbr>` logo depois da barra do domínio e `overflow-wrap: anywhere`: o endereço quebra primeiro entre domínio e slug. O `textContent` é exatamente a URL. `padding-block: --espaco-2` para o toque.

**Copiar link** (componente de cliente novo). `Button` primário, `type="button"`.
- Resultado em um `<p role="status">` sempre presente no HTML, vazio no início, ao lado do botão (quebra para baixo se faltar largura). Peso 600.
- Ao clicar: limpar o texto e gravar o novo, para que o segundo clique também seja anunciado. O foco fica no botão, e o rótulo do botão não muda.
- O resultado some quando a URL muda (`key={url}`).
- A linha reserva `min-block-size: var(--alvo-minimo)` para o conteúdo não pular quando o botão aparece. Sem JavaScript, a linha não ocupa espaço (`@media (scripting: none) { display: none }`).

**QR.** SVG do servidor, 12rem × 12rem, borda 1px `--cor-borda-sutil` fora da margem branca de 4 módulos, `role="img"` e nome acessível `QR code do link da sua página`. Sem logotipo no centro, cor ou módulo arredondado: a leitura vem primeiro.

**Downloads.** Dois `<a download>` com aparência de `Button` secundário; reaproveitar `LinkBotao` (`src/app/painel/assinatura/LinkBotao.tsx`), já usado por duas telas, de preferência promovido a `src/components/ui/`. Nomes acessíveis: `Baixar PNG do QR code` e `Baixar SVG do QR code` (o trecho final em `.visualmente-oculto`).

Hover, foco, ativo e desabilitado são os de `Button.module.css` e do `:focus-visible` global. Tabulação no bloco: link → Copiar link → Baixar PNG → Baixar SVG → campo Novo endereço → Trocar endereço. Com o aviso, seus dois links vêm antes.

### 5.5 Estados e textos

| Estado | O que aparece |
|---|---|
| Inicial | Link, botão, QR e downloads; resultado vazio |
| Copiado | `Link copiado.` em `--cor-sucesso-texto` |
| Falha ao copiar, ou navegador sem a API | `Não foi possível copiar. Selecione o link acima e copie.` em `--cor-erro-texto`. Como ajuda extra, o script seleciona o texto do link, sem mover o foco |
| Sem JavaScript | Sem botão de copiar e sem espaço vazio; o resto é igual |
| Endereço trocado | Mensagem de sucesso atual do formulário; link e QR do bloco já são os novos, na mesma resposta |
| Agendamento indisponível | `Alert` variante `aviso`, acima do bloco. Título: `sua página não está aceitando reservas`. Texto: `Ela abre e mostra o perfil do salão, mas não recebe reservas pela internet no momento. Confira a assinatura e se há um serviço ativo com profissional.` "assinatura" leva a `ROTAS.assinatura` e "serviço ativo com profissional" a `ROTAS.servicos`, ambos com `color: inherit` e sublinhado |

Com agendamento indisponível, link, QR e downloads continuam ativos. Não há estado de carregamento nem vazio: todo salão tem endereço e o QR vem no HTML.

## 6. Interação e movimento

Nenhuma animação nova. A única transição é a cor dos botões (`--duracao`), já desligada com redução de movimento. Sem diálogo, toast ou texto que some por tempo.

## 7. Arquivos provavelmente afetados

- `src/app/painel/configuracoes/`: `page.tsx`, `FormularioSlug.tsx`, `Configuracoes.module.css`, bloco de divulgação (servidor) e botão de copiar (cliente), com testes.
- `src/app/dev/configuracoes/`: mesmo bloco, com casos para slug de 60 caracteres e agendamento indisponível; os downloads também precisam funcionar ali, sem banco.
- Gerador da prévia e as fontes no formato que ele aceitar; uma vitrine `/dev/*` com os cinco nomes da §4.3, com foto larga, foto em retrato e sem foto.
- `src/components/ui/` se `LinkBotao` for promovido (e seus dois usos atuais).
- `e2e/configuracoes*.spec.ts`: a ordem de tabulação muda, porque a seção sobe.

## 8. Critérios de revisão visual

Prévia:
- **V-1** 1200×630; todos os pixels de texto entre x=310 e x=890, nos cinco nomes da §4.3, com e sem foto.
- **V-2** No recorte central 630×630 aparecem o nome completo e "Agenda Beleza".
- **V-3** Reduzida a 96×96 nesse recorte, "Studio Aurora" é legível a olho nu.
- **V-4** Nenhuma linha do nome toca a foto nem a marca, inclusive com 80 "W".
- **V-5** Foto larga ocupa 1200×360; foto em retrato, 630×360 em x=285; nenhuma distorcida.
- **V-6** Fundo #74462d, nome #fffaf5, marca #f2ebe3; o único texto é o nome e "Agenda Beleza".
- **V-7** Com a foto em falha, a imagem é igual à de um salão sem foto.

Painel:
- **V-8** "Endereço público" vem antes de "Dados e regras de horário", e o bloco antes do formulário de troca.
- **V-9** Em 375, 768 e 1280 px, com slug de 60 caracteres: sem rolagem horizontal e com a URL inteira visível, sem reticências.
- **V-10** O `textContent` do link é idêntico ao texto copiado.
- **V-11** "Copiar link" é o único botão primário da seção; "Trocar endereço" é secundário.
- **V-12** QR com 192×192 px de CSS, preto sobre branco, ao lado do texto a partir de 768 px e entre o título e o texto em 375 px.
- **V-13** Botões com altura mínima de 44 px e foco visível; tabulação na ordem da §5.4.
- **V-14** Copiar anuncia o resultado por `role="status"`, com o foco ainda no botão, inclusive no segundo clique.
- **V-15** Sem JavaScript: nenhum botão de copiar nem espaço vazio entre o link e a linha divisória além do vão normal.
- **V-16** Textos iguais aos das §5.3 e §5.5; axe sem violações com e sem o aviso.
- **V-17** Nenhum literal de cor novo no CSS e nenhuma media query de largura além de `(min-width: 48rem)`.

## 9. Pontos para o arquiteto

1. **Cores da imagem.** O gerador não lê variáveis CSS e precisa dos valores em hexadecimal, o que colide com "cores só no `:root`". Sugestão: três constantes no módulo do gerador e um teste que as compare com os tokens de `globals.css`.
2. **Fonte.** O desenho pede uma Fraunces fixa (peso 600, eixo óptico 72). Se o gerador não aceitar a WOFF2 variável, versionar essa instância. Alternativa aceitável: peso 600 em outro eixo óptico até 144, refazendo V-1, V-3 e V-4. Não verifiquei o suporte do gerador.
3. **Medida do texto.** A escolha do nível exige medir a largura com a fonte real. Contar caracteres não serve: "W" e "i" diferem demais.
4. **`@media (scripting: none)`** não é media query de largura; conferir se `src/components/conformidade.test.ts` a aceita. Alternativa: `<noscript>` com a regra ou montar a linha só no cliente, aceitando o deslocamento.

## 10. Dúvidas

Nenhuma bloqueante. Suposições: a seção pode subir na página (P3) e "Trocar endereço" pode perder o destaque primário (P4). Se o líder preferir não mexer nisso, o bloco funciona na posição atual, e V-8 e V-11 mudam.
