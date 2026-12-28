# D-052 — Logo, favicon e nova página inicial para salões, barbearias e studios

Autor: analista-requisitos. Data: 28/12/2026. Demanda do dono do produto. Etapas dispensadas pelo líder: DBA (sem dados) e DevOps (sem env, compose ou CI).

## 1. Problema

- Não há logo: a marca é só texto, repetido em quatro pontos dos cabeçalhos (`src/components/layout/PublicLayout.tsx:38` e `:54`, `PanelLayout.tsx:39`, `AdminLayout.tsx:38`).
- Não há favicon: nenhum arquivo `*icon*` em `src/app` nem em `public`, e `src/app/layout.tsx:9-12` só declara título e descrição.
- A `/` fala só com salões e só no feminino: "A agenda online do seu salão: suas clientes reservam sozinhas" (`src/app/page.tsx:32`). A descrição do site é "Agendamento online para salões de beleza." (`src/lib/site.ts:4`).
- A `/` não tem cabeçalho com marca: o nome aparece só no `h1` (`page.tsx:30`). Também não menciona as mensagens de WhatsApp nem mostra como começar.
- "30 dias grátis para experimentar, sem compromisso" (`page.tsx:67`) não diz que o teste só começa depois que o gestor informa o meio de pagamento (`PLAN.md`, "Assinatura").

## 2. Objetivo

Dar ao Agenda Beleza uma primeira identidade (símbolo, nome e favicon) e uma `/` em que donos de salões, barbearias e studios se reconheçam, entendam a oferta e cheguem ao cadastro.

## 3. Escopo

**Entra**
- Componente de marca (símbolo + nome) na `/` e nos cabeçalhos público (plataforma e salão), do painel e do admin.
- Favicon SVG, `favicon.ico` e ícone Apple.
- Descrição do site em `siteConfig`.
- Nova `/`: estrutura, textos e estilo. Testes e E2E afetados e demonstração da marca em `/dev/componentes`.

**Fica fora**
- Esquema, rotas novas, conteúdo do painel e do admin (só a marca do cabeçalho muda).
- O vocabulário "salão" no resto do produto, inclusive em `/cadastro`, Termos e e-mails.
- Open Graph, redes sociais, manifesto PWA, tema escuro, logo do próprio salão.
- Mudança de nome, preço, prazo de teste, paleta ou fontes. Nada aqui altera a seção "Fora da primeira versão" do `PLAN.md`.

## 4. Regras de negócio

Origem: [D] demanda, [P] `PLAN.md`, [36] D-036.

**Marca**
- RN-1 [D]: a geometria do símbolo tem uma única fonte no código. Trocar a opção (letra A com barra, pente ou espelho com ponteiros) exige mudar só essa fonte e, se os ícones forem arquivos, regerá-los com um procedimento documentado. Nenhuma tela é editada. A implementação parte da letra A com barra.
- RN-2 [D]: um só componente monta símbolo + nome; o nome vem de `siteConfig.name`. Os quatro pontos do §1 e a `/` o usam.
- RN-3: ao lado do nome, o símbolo é decorativo (oculto para leitores de tela). O nome acessível continua exatamente "Agenda Beleza". O nome do salão e o rótulo da área continuam visíveis como hoje.
- RN-4: no componente, as cores vêm dos tokens de `globals.css`. Nos arquivos de ícone, que não leem variáveis CSS, os literais são iguais a valores já existentes no `:root`.
- RN-5: os ícones ficam em URLs com extensão (`/icon.svg`, `/favicon.ico`, `/apple-icon.png`), para não ocupar endereços possíveis de salão, como `/icon` (`[slug]`).

**Página inicial**
- RN-6 [D]: a página cita os três públicos (salões de beleza, barbearias e studios) já na primeira seção. A descrição do site também cita os três.
- RN-7 [D]: linguagem inclusiva. Usar "clientes" sem artigo ou adjetivo que marque gênero; não usar "suas clientes" nem "sozinhas".
- RN-8 [D][P]: só prometer o que existe:

| Pode afirmar | Base |
|---|---|
| Página própria com perfil, fotos, horário e avaliações verificadas | D-020, D-021, D-032 |
| Reserva pelo celular, sem criar conta | D-026 |
| Vários serviços na mesma reserva, cada um com seu profissional | D-050 |
| O mesmo horário de um profissional não é reservado duas vezes | D-025, D-050 |
| Jornada, bloqueios e encaixes; acesso próprio para cada profissional | D-015, D-016, D-029, D-039 |
| Mensagens automáticas de confirmação, remarcação e cancelamento por WhatsApp, para quem autorizou | D-024 |

- RN-9 [D][P]: não citar nem sugerir lembretes, promoções, agendamento ou atendimento pelo WhatsApp, agente conversacional, Telegram, aplicativo nativo, pagamento de clientes, caixa, comissões, estoque, relatórios ou fidelidade. Não usar depoimentos, números de uso, logos de clientes, selos nem concorrentes.
- RN-10 [36]: preço e dias de teste vêm só de `src/config/plano.ts`, formatados por `src/lib/format.ts`, sem literais na página. Mantém "R$ 79,00/mês", "por salão" ou equivalente que inclua os três públicos, e "Sem limite de profissionais".
- RN-11 [P]: junto da oferta de teste, informar que o meio de pagamento é pedido ao iniciar o teste. Não dizer "sem cartão" nem "sem compromisso". Pode dizer que, cancelando durante o teste, não há cobrança.
- RN-12 [36]: links para cadastro (ação principal), login, Termos e Privacidade. A ação principal tem texto que serve aos três públicos.
- RN-13 [36]: página estática, sem banco e utilizável sem JavaScript, com um único `h1`.
- RN-14 [D]: base visual mantida: tokens atuais, Fraunces nos títulos, Source Sans 3 no corpo, ponto de quebra único de 48rem.
- RN-15: imagens ou telas ilustrativas, se houver, usam dados evidentemente fictícios e são próprias; nenhuma foto apresentada como cliente real.

## 5. Critérios de aceitação

**Marca e ícones**
- CA-1: Dado cada cabeçalho (público plataforma, público salão, painel, admin), quando renderizado, então contém um símbolo SVG com `aria-hidden="true"` e o texto "Agenda Beleza". (componente)
- CA-2: Dado o cabeçalho público da plataforma, então o link da marca tem nome acessível exato "Agenda Beleza" e leva a `/`. (componente)
- CA-3: Dado o código de produção, quando varrido, então a geometria do símbolo aparece numa única fonte e os layouts não escrevem `siteConfig.name` diretamente. Um teste falha se o ícone SVG divergir dessa fonte. (teste estático)
- CA-4: Dado o `next build` servido, quando se pede `/icon.svg`, `/favicon.ico` e `/apple-icon.png`, então cada um responde 200 com tipo de imagem, e o `<head>` da `/` referencia os três. (E2E)
- CA-5: Dado o ICO, então contém ao menos 16×16 e 32×32; dado o ícone Apple, então é PNG de 180×180 com fundo opaco. (unidade, lendo os arquivos)
- CA-6: Dado o ícone SVG, então toda cor literal nele existe no `:root` de `globals.css`. (teste estático)
- CA-7: Dado o favicon a 16 e 32 px, quando visto em aba clara e escura, então o símbolo é reconhecível e se distingue do fundo. (manual, com capturas em `testes.md`)
- CA-8: Dadas larguras de 320 e 375 px e um nome de salão longo, quando se abre cada tipo de cabeçalho, então não há rolagem horizontal nem sobreposição, e o símbolo não encolhe nem deforma. (E2E nas vitrines)

**Página inicial**
- CA-9: Dada a `/`, então a primeira seção cita salões, barbearias e studios, e a metadata tem título "Agenda Beleza" e descrição com os três públicos. (componente e unidade)
- CA-10: Dado o texto da `/`, então não contém (sem diferenciar maiúsculas): "suas clientes", "sozinhas", "Telegram", "lembrete", "agente", "robô", "inteligência artificial", "sem cartão", "sem compromisso", "Trinks", "AppBarber", "AppBeleza". (componente)
- CA-11: Dada a menção ao WhatsApp, então cita confirmação, remarcação e cancelamento, e nenhuma outra função. (componente e revisão manual pela tabela da RN-8)
- CA-12: Dada a `/`, então mostra preço mensal, dias grátis, "Sem limite de profissionais" e o aviso sobre o meio de pagamento, com valores de `plano.ts`; os arquivos da página não têm esses valores como literais. (componente e teste estático; D-036 CA-9)
- CA-13: Dada a `/`, então menciona perfil, fotos e avaliações verificadas da página pública. (componente; D-036 CA-12)
- CA-14: Dada a `/`, então há links para `/cadastro`, `/entrar`, `/termos` e `/privacidade`, e o de cadastro abre por teclado (Tab + Enter) com foco visível. (E2E; D-036 CA-10, CA-13)
- CA-15: Dado viewport de 375×812, quando a `/` abre, então o `h1` e a ação de cadastro estão visíveis sem rolar. (E2E)
- CA-16: Dadas larguras de 320, 375, 768 e 1280 px, então a `/` não tem rolagem horizontal e o axe não acusa violações. (E2E; D-036 CA-11)
- CA-17: Dado JavaScript desligado, quando a `/` abre, então todo o conteúdo aparece e os links funcionam. No build, `/` é estática (`○`). (E2E e saída do build)
- CA-18: Dada a `/`, então há um único `h1`, um único `main` e nenhum nível de título pulado. (componente)
- CA-19: Lint, typecheck, build, testes, cobertura ≥ 90% e E2E passam.

## 6. Casos limite

- **Nome de salão longo** no cabeçalho com símbolo: CA-8.
- **Colisão com `/{slug}`**: RN-5. Hoje `/favicon.ico` cai na rota do salão, por não haver arquivo.
- **Textos usados em testes**: `e2e/smoke.spec.ts:7` exige `h1` "Agenda Beleza"; `page.test.tsx` e `e2e/landing.spec.ts` exigem "Criar conta do salão"; `layout.test.tsx:38` fixa a descrição. Atualizá-los sem enfraquecer. O texto em `/entrar` e `/cadastro` não muda.
- **Alto contraste e zoom de 200%**: o nome em texto continua legível mesmo que o símbolo não apareça.
- Fuso, concorrência, isolamento, suspensão, anonimização, telefone e permissões: não se aplicam (página estática, sem dados nem escrita).

## 7. Dependências

D-009 (tokens e layouts) e D-036 (landing; RN-9, RN-10 e CA-9 a CA-13 seguem valendo). A votação do símbolo não bloqueia (RN-1). Nenhuma integração.

## 8. Impactos prováveis

Dados, infraestrutura e CI: nenhum. Visual: alto; exige `web-design.md`. A mudança nos layouts aparece em todas as telas. O ESLint só permite `sharp` em `src/server/imagem/`: o arquiteto define como gerar ICO e PNG.

## 9. Dúvidas

**Bloqueantes:** nenhuma.

**Não bloqueante:** qual símbolo vence a votação. Até lá, letra A com barra.

## Suposições

- S-1: o `h1` da `/` passa a ser a proposta de valor, e a marca vai para o cabeçalho. A D-036 exige o nome na página e um `h1`, não que o `h1` seja o nome.
- S-2: "studios" significa studios de beleza em geral (unhas, sobrancelhas, cílios etc.), com essa grafia.
- S-3: o plano é o mesmo para os três públicos; "salão" segue sendo o termo interno, e `/cadastro` ainda dirá "salão".
- S-4: o convite de avaliação por WhatsApp existe, mas não é citado na `/`, por decisão do líder.
- S-5: remover "sem compromisso" é correção de clareza, pois o teste exige meio de pagamento.
