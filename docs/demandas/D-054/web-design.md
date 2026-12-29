# D-054 — Tela inicial do painel: web design

Autor: web-designer. Base: `spec.md` (RN-1..27, CA-1..24, S-1..8).

Evidências: `/dev/agenda` (dia e semana), `/dev/componentes`, `/dev/reserva-acoes` e `/dev/assinatura` capturadas em 375 e 1280 px (`/tmp/d052/`), e um **protótipo HTML estático** com os CSS reais do projeto, medido em 375, 768 e 1280 px (`/tmp/d052/p/`; capturas temporárias, não versionadas). `/painel` exige sessão e não foi capturado: o diagnóstico dele vem do código.

## 1. Diagnóstico
1. **A tela não informa nada.** `src/app/painel/page.tsx:33-38` tem só o `h1` e, às vezes, um link. O maior texto da página (`h1`, 2,25 rem) é o nome da pessoa, que já está no cabeçalho (`AreaUsuario`).
2. **O dia custa duas telas de rolagem.** Em `/dev/agenda`, 375×812, a página tem 7.709 px. A grade começa às 00:00 e o atendimento das 10:00 está a **1.593 px** do topo, depois de 8 controles (1.499 px em 1280). Entre dois atendimentos, a gestora precisa de "quem é a próxima", não de uma régua de 24 h.
3. **A agenda separa o dia por profissional.** Com dois profissionais, a sequência do salão não existe em lugar nenhum: às 11:30 é preciso comparar duas colunas (1.689 px e 4.100 px no celular).
4. **Na lista da semana tudo pesa igual.** Hora, cliente, serviço e status formam uma frase sublinhada numa caixa (`Eventos.tsx`, `ConteudoDoBloco`; captura `semana-375`). Repetir essa caixa na tela inicial daria uma pilha de cartões iguais.
5. **`RoteiroDoDia` tem a estrutura certa, mas sem cliente.** Hora em Fraunces, ponto e linha (captura `roteiro0-375`). O texto forte é sempre o serviço (`RoteiroDoDia.tsx`, `p.servico`) e não há link próprio. Pôr a cliente em `servico` ou `detalhe` a esconderia ou mentiria sobre o campo.
6. **`EmptyState` pesa demais aqui.** Caixa tracejada, centralizada, com heading. Junto dos passos seria a segunda caixa da tela para dizer "Nenhum atendimento hoje".

## 2. Direção: "a folha do dia"
A folha de agenda aberta no balcão: **hoje** é o título, os atendimentos correm em ordem de hora e o resto fica à margem.

- **A cliente é o texto forte da linha**, logo depois da hora. Serviço e profissional vêm abaixo, suaves.
- **Nenhum cartão.** Agenda, endereço e opcionais são separados por espaço e fio. A única superfície preenchida são os passos essenciais, e ela some quando eles terminam. É a mesma regra da tela de assinatura (D-042).
- **Uma ação primária por tela:** o primeiro passo pendente; sem passos, "Nova reserva".
- **A saudação diminui.** O `h1` fica (RN-3), em 1,125 rem e tom suave; "Hoje" passa a ser o maior texto.

Descartadas: grade compacta do dia (repete a agenda e o defeito 2); três cartões lado a lado (cara de template e pesos iguais para coisas diferentes); painel de números (fora do escopo); barra de progresso (com 4 passos, "1 de 4" diz mais).

## 3. Sistema
**Nenhum token novo.** Pares usados, calculados com os valores de `globals.css`:

| Texto / fundo | Contraste | Uso |
|---|---|---|
| `texto` / `fundo` · `superficie-alt` | 14,60 · 13,29 | corpo; cliente; passo atual |
| `texto-suave` / `fundo` · `superficie-alt` | 6,82 · 6,21 | saudação, resumo, serviço, explicações |
| `primaria-forte` / `fundo` · `superficie-alt` | 7,35 · 6,69 | links |
| `sobre-primaria` / `primaria` | 4,92 | botão primário |
| `aviso-texto` / `aviso-fundo` | 7,25 | condição do dia; "Encaixe" |
| `info-texto` / `info-fundo` | 8,71 | "Em andamento" |
| `erro-texto` / `erro-fundo` · `fundo` | 7,22 · 8,38 | "Falha ao enviar mensagem"; falha ao copiar |
| `sucesso-texto` / `fundo` | 8,72 | "Link copiado." |
| `foco` / `fundo` · `superficie-alt` | 17,41 · 15,85 | anel de foco |
| `borda-controle` / `superficie` | 4,39 | borda do botão secundário |

Tipografia (título = Fraunces 500; corpo = Source Sans 3):
- `h1` "Olá, {nome}": título, `--texto-lg`, `texto-suave`. `h2` "Hoje": título, `--texto-2xl`.
- Demais `h2` e título do passo atual: título, `--texto-xl`. Hora: já definida no componente.
- Cliente: corpo, `--texto-base`, 600, `texto`, sublinhada. Serviço, profissional e apoio dos opcionais: `--texto-sm`, 400, `texto-suave`.
- Estado vazio do dia: corpo, `--texto-lg`, 400, `texto`.

**Grid** (sem media query para as colunas; a quebra de 48rem só muda o respiro dos passos). Em 768 px o menu lateral deixa apenas 464 px, então duas colunas a partir de 48rem não cabem. Resolver por `flex-wrap`:

```css
.pagina  { display: grid; gap: var(--espaco-8); min-width: 0; }
.colunas { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--espaco-12); }
.dia     { flex: 3 1 min(100%, 28rem); min-width: 0; display: grid; gap: var(--espaco-4); }
.lateral { flex: 1 1 min(100%, 18rem); min-width: 0; display: grid; gap: var(--espaco-8); }
.passos  { max-width: 40rem; padding: var(--espaco-4); border-radius: var(--raio); background: var(--cor-superficie-alt); }
```

Medido no protótipo: 343 px em 375; 464 px em 768 (uma coluna); 592 + 336 px em 1280 (duas). Sem rolagem horizontal nos três, com cliente e slug longos. Entre o `h1` e o primeiro bloco, `--espaco-4`. Seções da margem: `border-block-start: 1px solid var(--cor-borda-sutil)` e `padding-block-start: var(--espaco-6)`.

## 4. Componentes
### 4.1 `RoteiroDoDia` (alterado, só com campos opcionais)
```ts
/** Nome da cliente já resolvido. Presente: vira o texto forte; o serviço desce para a linha de apoio. */
cliente?: string;
/** Destino da parada; o texto forte vira link e a parada inteira é clicável. Não combinar com `acoes`. */
href?: string;
```

E a variante de etiqueta `'falha'`, com as cores de erro. Não reutilizar `nao_compareceu`: o significado é outro.

| | Sem `cliente` (usos atuais) | Com `cliente` |
|---|---|---|
| `p.servico` | `servico` | `cliente` |
| `p.meta` | `com {profissional} · {detalhe}` | `{servico} · com {profissional} · {detalhe}` |

Partes vazias já são filtradas; a tela inicial passa `detalhe: ''`, porque a hora de início e fim dispensa a duração e preço não aparece. DOM de uma parada nova:

```html
<li class="parada escolhida" data-estado="escolhida">
  <span class="ponto" aria-hidden="true"></span>
  <p class="hora">10:00<span class="fim">…–11:00</span></p>
  <div class="corpo">
    <p class="servico"><a class="linkDaParada" href="/painel/agenda/reservas/R#item-I"><span class="riscavel">Maria Souza</span></a></p>
    <p class="meta"><span class="riscavel">Corte feminino · com Ana</span></p>
    <p class="etiquetas"><span class="etiqueta etiquetaConfirmado">Em andamento</span></p>
  </div>
</li>
```

- Sem `cliente` e sem `href`, o HTML é **idêntico** ao atual: nenhum elemento, classe ou atributo a mais. Os testes existentes do componente não mudam.
- `.linkDaParada { color: inherit }` e `.linkDaParada::after { content: ''; position: absolute; inset: 0; border-radius: var(--raio) }`. A `.parada` já é `position: relative`; o link **não** pode ser. A linha toda vira alvo de toque (mais de 44 px), com uma só parada de Tab por atendimento.
- Hover: `.parada:has(.linkDaParada:hover)` recebe `--cor-superficie-alt`. Foco: o anel global em volta do nome; nenhum `outline` removido.
- Leitura: "10:00 até 11:00, Maria Souza, link, Corte feminino · com Ana, Em andamento". O nome do link é a cliente; hora e serviço vêm do item da lista (WCAG 2.4.4). Sem `aria-label`.

Montagem pela tela inicial:

- `cliente` = `nomeDaCliente(bloco)` e `href` = `hrefDoBloco(…)`, de `agenda/_componentes/Eventos.tsx`. Anonimizada: "cliente removida", ainda com link.
- `profissional` só para o gestor; inativo como "Carla (inativo)", igual à agenda.
- Horas **recortadas ao dia** com `recortarNoDia`, como na agenda: item que começou ontem às 23:30 aparece como 00:00; fim à meia-noite é 24:00.
- Ordem: início, depois nome do profissional, depois `itemId`.
- Etiquetas, nesta ordem: "Em andamento" (`confirmado`, quando `inicio <= agora`), "Encaixe" (`encaixe`), "Falha ao enviar mensagem" (`falha`). "Confirmado" não aparece: toda a lista é de confirmados. "1 de 3" fica no detalhe.
- `estado: 'escolhida'` sempre. `destaque` significa "em edição" e não serve para "agora".

### 4.2 `LinkBotao` (promovido)
Hoje em `src/app/painel/assinatura/LinkBotao.tsx` e já importado pela agenda. Com o terceiro uso, mover para `src/components/ui/LinkBotao.tsx`, com CSS próprio (`text-decoration: none`) e o mesmo HTML. Se o arquiteto preferir não mover, importar de onde está; o visual não muda.

### 4.3 Novos, em `src/app/painel/_inicio/`
`TelaInicial` (composição; recebe um modelo pronto de textos e hrefs, usada pela página e pela vitrine), `BlocoDoDia` (`section` "Hoje"), `PassosEssenciais` (`section` + `ol`), `PassosOpcionais` (`section` + `ul`), `EnderecoPublico` (`section`, servidor) e `CopiarLink` (único componente cliente).

`Alert` não é usado: tem `role="status"` e estas informações já existem no carregamento. `EmptyState` não é usado (diagnóstico 6). `FaixaDoPlano` continua acima do `h1`, sem mudança.

**`CopiarLink`** (prop `endereco: string`)
- No servidor, contém só `<div class="copia"><p role="status" aria-live="polite"></p></div>`. O `<Button variante="secundaria">Copiar link</Button>` entra depois da hidratação, **antes** do `<p>`. Sem JavaScript não há botão.
- `.copia { min-height: var(--alvo-minimo) }` reserva a altura: nada salta quando o botão entra.
- Clique: esvaziar a mensagem, chamar `navigator.clipboard.writeText(endereco)` e escrever o resultado. API ausente ou recusada conta como falha. O foco permanece no botão, cujo rótulo não muda.
- A mensagem fica até o próximo clique. Sem temporizador nem animação.
- Só é renderizado quando o endereço é absoluto.

## 5. Composição
Ordem do DOM = ordem visual = ordem de Tab, em qualquer largura.

**A. Falta passo essencial** (gestor). Em 1280 px os passos ocupam a primeira linha (até 40rem); abaixo, Hoje (592 px) e Página do salão (336 px) lado a lado.
```
Olá, Helena
┌ superficie-alt ─────────────────┐
│ Para começar                    │
│ 2 de 4 passos prontos           │
│ ─────────────────────────────── │
│ 1  Informar o meio de           │
│    pagamento · Feito            │
│ ─────────────────────────────── │
│ 2  Cadastrar quem atende · Feito│
│ ─────────────────────────────── │
│ 3  Cadastrar um serviço         │
│    explicação                   │
│    [Ir para Serviços]           │
│ ─────────────────────────────── │
│ 4  Definir a jornada            │
└─────────────────────────────────┘
Hoje …
───────────── Página do salão …
```

**B. Essenciais prontos** (gestor)
```
375                                   1280
Olá, Helena                           Olá, Helena
Hoje                                  Hoje                     ──────────────
Segunda-feira, 28/12/2026 ·           data · 12 atendimentos   Página do salão
12 atendimentos                       [condição do dia]        frase
[condição do dia]                     [Nova reserva][Ver ag.]  https://…
[Nova reserva] [Ver agenda]           10:00 ● Maria Souza  …   [Copiar link]
10:00  ● Maria Souza                  10:30 ● Lúcia Prado  …   ──────────────
–11:00 │ Corte feminino · com Ana     … (até 8)                Quando puder
       │ [Em andamento]               ──────────────           opcionais
… (até 8)                             Mais 4 atendimentos hoje
───────────── Mais 4 atendimentos…    pendência de marcação
pendência de marcação                 Minha jornada
Minha jornada
───────────── Página do salão …
───────────── Quando puder …
```

**C. Tudo pronto:** B sem "Quando puder". **D. Profissional:** só o bloco "Hoje", sem `.lateral` no HTML e sem "com {nome}"; a largura da lista é a do roteiro (36rem).

"Nova reserva" e "Ver agenda" ficam **antes** da lista: é o que se usa com a cliente ao telefone, e 8 linhas as empurrariam para fora da tela. Em 375×812, sem faixa do plano e com uma condição do dia, a primeira cliente ficou a 420 px do topo no protótipo e quatro atendimentos cabem inteiros na primeira tela (na agenda, 1.593 px).

Regras de botões: em A, "Nova reserva" é secundária, porque o passo atual é a primária. Em B, C e D, é primária. "Ver agenda" é sempre secundária. Sem capacidade `agendar`, só "Ver agenda".

## 6. Textos exatos
### 6.1 Hoje
- `h2`: **Hoje**. Resumo: `Segunda-feira, 28/12/2026 · 12 atendimentos` (o total em peso 600). Um: `1 atendimento`. Zero: só a data. Nome acessível da lista: `Próximos atendimentos`.

| Situação | Texto | Onde |
|---|---|---|
| Fechado, com atendimentos | O salão não abre hoje pelo horário de funcionamento. | condição do dia |
| Bloqueio do salão | Salão bloqueado 14:00–16:00: dedetização. / sem motivo: Salão bloqueado 14:00–16:00. | condição |
| Bloqueio do dia todo | Salão bloqueado o dia inteiro: feriado. / Salão bloqueado o dia inteiro. | condição |
| Mais de 8 | Mais 1 atendimento hoje / Mais 4 atendimentos hoje (link) | rodapé da lista |
| Não marcados | 1 atendimento já terminou. Falta marcar como concluído ou não compareceu. / 2 atendimentos já terminaram. Falta marcar como concluído ou não compareceu. + link **Marcar na agenda** | depois da lista ou do vazio |
| Todos já passaram | Nenhum outro atendimento hoje. | lugar da lista |
| Fechado, sem atendimentos | O salão não abre hoje. | lugar da lista |
| Sem atendimentos | Nenhum atendimento hoje. | lugar da lista |

**Leitura truncada** (N = não cancelados entre os 200 lidos):
- total: `pelo menos N atendimentos`;
- rodapé (link): **Ver todos na agenda de hoje**, no lugar de "Mais N";
- não marcados: `Pelo menos 2 atendimentos já terminaram. …`;
- nenhum próximo entre os lidos: `Há mais atendimentos do que esta página mostra.` + link **Ver todos na agenda de hoje**. Nunca "Nenhum outro atendimento hoje".

Condições do dia: `<p>` comum, um por condição (fechamento, depois bloqueios por início), fundo `aviso-fundo`, borda inicial de 3px em `aviso-texto`, padding `--espaco-2 --espaco-3`, máximo 36rem. O motivo entra como foi digitado; o ponto final só é acrescentado se o motivo não terminar em pontuação. "Ver agenda", "Mais N", "Marcar na agenda" e "Ver todos" levam à agenda de hoje na visão dia, por `hrefAgenda`.

### 6.2 Jornada
- **Minha jornada**: último link do bloco "Hoje", para quem tem perfil. Manter o `<a href="…">Minha jornada</a>` sem outros atributos; o estilo vem do pai.
- Profissional sem jornada: `Sua jornada ainda não foi cadastrada. Fale com o gestor do salão.` (parágrafo logo antes de "Minha jornada").
- Gestor que atende, sem jornada: `Sua jornada ainda não foi cadastrada.` + link **Cadastrar minha jornada**. Omitir quando o passo da jornada pendente já apontar para essa mesma jornada. Sem capacidade `configurar`, mostrar só a frase.

### 6.3 Passos essenciais
`h2`: **Para começar**. Progresso: `0 de 4 passos prontos` / `1 de 4 passos prontos`. São sempre 4 passos, a começar pelo pagamento (ajuste de 29/12/2026 pedido pelo dono).

| Passo (título) | Explicação quando é o atual | Botão |
|---|---|---|
| Informar o meio de pagamento | Comece os {DIAS_TESTE} dias grátis. A cobrança só vem depois do teste. | Ir para Assinatura |
| Cadastrar quem atende | Se você também atende, use “Eu também atendo” na página de profissionais. | Ir para Profissionais |
| Cadastrar um serviço | Informe nome, preço, duração e quem faz. | Ir para Serviços |
| Definir a jornada | Informe os dias e horários de atendimento. Sem isso, a página não oferece horários. | um candidato: Definir jornada; vários: Ir para Profissionais |

Causas. Substituem a explicação no passo atual e aparecem sob o título nos demais pendentes:

| Causa | Texto | Botão ou link |
|---|---|---|
| Assinatura pendente | O agendamento abre quando a assinatura é ativada. | Ir para Assinatura |
| Serviço sem quem faça | Nenhum serviço ativo tem um profissional ativo vinculado. Abra o serviço e marque quem faz. | Ir para Serviços |
| Jornada só de quem não faz os serviços | Quem já tem jornada não faz nenhum dos serviços oferecidos. Defina a jornada de quem faz. | Definir jornada / Ir para Profissionais |
| Jornada fora do funcionamento | A jornada cadastrada fica fora do horário de funcionamento do salão. | Rever funcionamento |

- **Atual** (primeiro pendente): `aria-current="step"`, título em `<h3>` Fraunces, explicação e `LinkBotao` primário.
- **Outros pendentes:** o título é o link, com o mesmo destino do botão, peso 600 e altura mínima de 44px.
- **Feito:** `Cadastrar quem atende · Feito`, em `texto-suave`, sem link (o menu já leva lá).
- Números 1 a 4 em Fraunces, visíveis e `aria-hidden`; a `<ol>` recebe `role="list"`, por causa do `list-style: none` no Safari. Fio entre os itens, sem caixas internas.

### 6.4 Página do salão
`h2`: **Página do salão**. Depois a frase, o endereço (link na mesma aba, texto = URL completa) e "Copiar link".

| Situação | Frase |
|---|---|
| `agendar` negado (pendente, suspensa, encerrada, manual) | A página está no ar, mas mostra “Agendamento indisponível”. |
| Falta profissional, serviço ou jornada | A página está no ar, mas ainda não oferece horários. Cadastre quem atende, os serviços e a jornada para abrir as reservas. |
| Pronta | A página está aberta para reservas. Envie este endereço às suas clientes. |
| Falha na leitura do estado ou dos passos | Não foi possível verificar agora se a página está recebendo reservas. |
| Falha na leitura do endereço | Não foi possível carregar o endereço da página. Recarregue para tentar de novo. (sem link nem botão) |
| `APP_URL` inválida | frase do estado; o link mostra `/studio-aurora`; sem "Copiar link" |

Copiar: sucesso **Link copiado.** (`sucesso-texto`, 600); falha **Não foi possível copiar. Selecione o endereço e copie.** (`erro-texto`).

### 6.5 Opcionais
`h2`: **Quando puder**. Apoio: `Passos opcionais: a página já funciona sem eles.` Lista `ul` com link (600, 44px) e uma linha de apoio (o teste grátis saiu da lista: é o passo 1, ajuste de 29/12/2026 pedido pelo dono):

| Link | Apoio |
|---|---|
| Completar o perfil | Falta: descrição, endereço e telefone ou WhatsApp. (só o que falta, por `formatarLista`) |
| Informar o horário de funcionamento | Aparece na página e limita os horários oferecidos. |
| Adicionar fotos | A página ainda não tem fotos. |

### 6.6 Combinações
| Estado | O que aparece, na ordem |
|---|---|
| Salão novo | passos 0 de 4, atual = 1; Hoje, "Nenhum atendimento hoje."; página, "ainda não oferece horários" |
| No meio | passos 1 a 3 de 4; idem |
| Sem assinatura, 3 cadastros prontos (ajuste de 29/12/2026 pedido pelo dono) | passos 3 de 4, atual = Informar o meio de pagamento; Hoje, com "Nova reserva" secundária; página "aberta para reservas"; sem opcionais |
| Pronto com opcionais | B |
| Tudo pronto | C |
| Pendente, 3 cadastros prontos | faixa do plano; passos 3 de 4, atual = Informar o meio de pagamento; Hoje sem "Nova reserva"; página "Agendamento indisponível" |
| Suspenso, encerrado, manual | faixa do plano; Hoje sem "Nova reserva"; página "Agendamento indisponível"; nenhum passo |
| Falha nos passos ou no estado | Hoje; página com a frase neutra; nenhum passo; sem "Nova reserva" se a capacidade não pôde ser lida |

Não há estado de carregamento: a página chega completa do servidor.

## 7. Semântica, teclado e movimento
- `h1` → `h2` Para começar (→ `h3` do passo atual) → `h2` Hoje → `h2` Página do salão → `h2` Quando puder. Cada bloco é `section` com `aria-labelledby`.
- **Tab, situação A:** pular para o conteúdo, cabeçalho e menu, faixa do plano, botão do passo atual e links dos outros pendentes (na ordem da lista), Nova reserva, Ver agenda, clientes por hora, Mais N, Marcar na agenda, Cadastrar minha jornada, Minha jornada, endereço, Copiar link. **B:** igual, sem passos, e com os opcionais no fim.
- Única região viva: o resultado de "Copiar link".
- Sem JavaScript: tudo funciona, exceto a cópia, que não aparece.
- Movimento: só a transição de cor já existente em `Button`; a regra global de `prefers-reduced-motion` cobre.

## 8. Arquivos afetados
- Alterar: `src/app/painel/page.tsx`; `src/components/ui/RoteiroDoDia.{tsx,module.css,test.tsx}`; `src/config/navegacao.ts` (`ROTAS.devPainel`); `src/app/dev/componentes/Vitrine.tsx` (parada com cliente e link).
- Mover: `LinkBotao` e seus imports em `painel/assinatura/{AcoesDaAssinatura,ConteudoDaAssinatura.test}.tsx` e `painel/agenda/reservas/[id]/AcoesDaReserva.tsx`; classe `.linkBotao` de `Assinatura.module.css`.
- Criar: `src/app/painel/_inicio/*` (componentes, `Inicio.module.css`, textos e montagem pura, testes); `src/app/dev/painel/{page.tsx,demonstracao.ts,page.test.tsx}`; `e2e/painel-inicio.spec.ts` e `e2e/painel-inicio-sem-js.spec.ts`.
- Reutilizar sem mudar: `agenda/_componentes/{Eventos,links,roteiro}`, `src/server/agenda/faixas.ts`, `FaixaDoPlano`, `Button`.

**Vitrine `/dev/painel?vista=…`** (relógio fixo, sem banco, `aviso` explícito; valor desconhecido responde 404):
`pronto` (padrão, com opcionais), `completo`, `novo`, `meio`, `causa-servico`, `causa-jornada`, `causa-funcionamento`, `pendente`, `suspenso`, `vazio`, `terminou` (todos passaram, 2 não marcados), `fechado`, `fechado-encaixe` (com bloqueio), `cheio` (12 próximos), `truncado`, `falha`, `sem-endereco` (`APP_URL` inválida), `profissional`, `profissional-sem-jornada`, `longo` (cliente e serviço com 100 caracteres sem espaço, slug com 60).

## 9. Critérios de revisão visual
Medidos em `/dev/painel`, 375×812, salvo indicação.

- V-1. `h1` com 18 px e `h2` "Hoje" com 28 px; nenhum texto do `main` é maior que "Hoje".
- V-2. Em `pronto` sem condição do dia nem faixa, a primeira parada começa a no máximo 420 px do topo.
- V-3. Em cada parada, o texto forte é a cliente, com peso 600, e a linha seguinte começa pelo serviço.
- V-4. Clicar em qualquer ponto da parada abre o detalhe da reserva em `#item-<id>`; cada parada tem exatamente 1 elemento focável e altura mínima de 44 px.
- V-5. Exatamente 1 botão primário no `main` em `novo` (Ir para Assinatura), `pendente` (Ir para Assinatura) e `pronto` (Nova reserva); 0 em `suspenso`.
- V-6. Fundo `--cor-superficie-alt` só no bloco de passos (fora de hover); em `pronto` e `completo` nenhum bloco o usa.
- V-7. Em 1280 px, "Hoje" e "Página do salão" ficam lado a lado; em 375 e 768 px, empilhados nessa ordem.
- V-8. `scrollWidth === innerWidth` em 375, 768 e 1280 px em todas as vistas, inclusive `longo`.
- V-9. Tab segue a ordem da seção 7, e todo foco mostra o anel de 3 px.
- V-10. `novo`: "0 de 4 passos prontos" e `aria-current="step"` só no passo 1. `meio`: a palavra "Feito" em cada passo concluído.
- V-11. Sem JavaScript, "Copiar link" não está no HTML; com JavaScript, o botão entra sem deslocar o conteúdo abaixo.
- V-12. `role="status"` anuncia os textos exatos de sucesso e falha; o foco continua no botão.
- V-13. `profissional`: sem "com ", passos, "Página do salão" ou URL pública no `main`.
- V-14. `truncado`: "pelo menos" no total; nem "Mais N" nem "Nenhum outro atendimento hoje".
- V-15. Nenhum "R$" no `main`, nenhum token novo, nenhuma cor literal fora do `:root`, só a media query de 48rem.
- V-16. O HTML de `RoteiroDoDia` sem `cliente` e `href` é igual ao anterior; testes existentes sem alteração.
- V-17. axe sem violações em todas as vistas.

## 10. Conflitos e alternativas
- **C-1. "Nova reserva" para o profissional.** RN-13 depende da capacidade `agendar`; RN-2 não deixa os blocos do profissional lerem a assinatura, e RN-26 lhes dá só 1 instrução, já usada pela jornada. Proposta: compartilhar por requisição a leitura que `AvisoDoPlano` já faz (hoje ele chama `estadoEfetivoDoSalao` por conta própria). Alternativa: mostrar sempre ao profissional, como a agenda faz hoje, com a recusa no servidor; contraria RN-13 e exige ajuste do spec. O arquiteto decide.
- **C-2. "Mais de 200 atendimentos" pode ser falso.** O limite de `consultaAgenda` conta itens **cancelados**, que RN-6 exclui. Por isso "pelo menos N" (N = não cancelados lidos), dentro do "ou equivalente" de RN-8.
- **C-3. Dia fechado em que todos já passaram.** RN-10 pede uma só mensagem e RN-11 pede a indicação de fechado. Aparecem as duas em lugares diferentes: a condição no topo e "Nenhum outro atendimento hoje." no lugar da lista. O teste de CA-10 deve tratar a condição à parte.
- **C-4. `APP_URL` inválida e "Copiar link".** Um caminho relativo não serve para enviar a ninguém, e completar com o host do navegador contraria RN-22. O botão é omitido.
- **C-5. Falha em `consultarAgenda`.** RN-25 cobre só estado e passos. A proposta não cria tela para isso: o erro segue o comportamento atual da agenda.

## 11. Dúvidas
Nenhuma bloqueante. Suposições: o bloqueio **do próprio profissional** não aparece (RN-12 só trata do salão inteiro); a pendência de marcação leva à agenda do dia, e não ao primeiro item, porque RN-9 pede a agenda.
