# D-053 — Plim: nome, logo, ícones e nova página inicial

Autor: analista-requisitos. Data: 28/12/2026; revista em 29/12/2026 com o nome e a marca definitivos. Demanda do dono do produto (antes D-052). Etapas dispensadas pelo líder: DBA (sem dados) e DevOps (sem env, compose ou CI).

Referências: `referencia/plim-icone.svg` (letra p com estrela: ícone) e `referencia/plim-palavra.svg` (palavra desenhada: logo).

## 1. Problema

- O nome visível é "Agenda Beleza", e o dono do produto escolheu **Plim**. O nome está em `src/lib/site.ts:2`, mas também escrito à mão em:
  - e-mails: `src/server/auth/confirmacao-email.ts:35,78`, `recuperacao-senha.ts:33,93`, `convite.ts:27,70`;
  - mensagem de convite recusado: `src/server/convites/tipos.ts:34`;
  - emissor do TOTP: `src/server/auth/admin/totp.ts:113`;
  - Mercado Pago: `src/server/integrations/mercadopago/mapeamento.ts:24`, e o checkout simulado `src/app/dev/mp-checkout/page.tsx:15,75,101`;
  - Termos e Privacidade: `src/config/termos-documentos.ts:28,83,100`;
  - títulos de aba das demais páginas `/dev/*`, `README.md`, `.env.example:1` e `docs/GUIA_TESTES_LOCAIS.md:3,580,587`, que cita os assuntos dos e-mails.
- Não há logo: a marca é só texto em quatro pontos dos cabeçalhos (`src/components/layout/PublicLayout.tsx:38` e `:54`, `PanelLayout.tsx:39`, `AdminLayout.tsx:38`).
- Não há favicon: nenhum arquivo de ícone em `src/app` nem em `public`.
- A `/` fala só com salões e só no feminino (`src/app/page.tsx:32`), não tem cabeçalho e não mostra o produto. A descrição do site também só cita salões (`src/lib/site.ts:4`).
- "30 dias grátis para experimentar, sem compromisso" (`page.tsx:67`) não diz que o teste só começa depois que o gestor informa o meio de pagamento (`PLAN.md`, "Assinatura").

## 2. Objetivo

O produto se apresenta como Plim em todo texto que uma pessoa lê, com logo e ícones próprios, e a `/` faz donos de salões, barbearias e studios entenderem a oferta e chegarem ao cadastro.

## 3. Escopo

**Entra**
- Troca do nome visível em todos os pontos do §1, com nova versão dos Termos.
- Palavra desenhada na `/` e nos cabeçalhos público (plataforma e salão), do painel e do admin.
- `/icon.svg`, `/favicon.ico` e `/apple-icon.png`.
- Nova `/` com paleta e fonte Plim; nova descrição do site.
- Testes e E2E afetados; demonstração da marca em `/dev/componentes`.

**Fica fora**
- Repintar as telas internas, que mantêm o tema terroso (demanda seguinte).
- Identificadores internos: repositório, pacote, bancos, imagem Docker, `application_name`, cookies `ab_*`, credenciais de demonstração.
- Endereço do site: nenhum domínio entra no código.
- Esquema, rotas novas de página, conteúdo do painel e do admin, vocabulário "salão" no resto do produto.
- Open Graph, manifesto PWA, tema escuro, logo do próprio salão.
- Preço e prazo de teste. Nada aqui altera a seção "Fora da primeira versão" do `PLAN.md`.

## 4. Regras de negócio

Origem: [D] demanda, [P] `PLAN.md`, [23] D-023, [36] D-036.

**Nome**
- RN-1 [D]: o nome visível é "Plim", no masculino ("o Plim", "no Plim", "do Plim"). Nenhum texto exibido ou enviado a pessoas diz "Agenda Beleza".
- RN-2 [D]: no código, todo texto com o nome deriva de `siteConfig.name`; nenhum outro arquivo de produção o escreve como literal. Exceção: o `h1` da `/`, em que "plim" faz parte da frase.
- RN-3 [23]: os Termos e a Privacidade ganham nova `VERSAO_TERMOS` (`2026-12-29-provisorio`), `VIGENCIA_TERMOS` `2026-12-29` e nova entrada em `HASHES_POR_VERSAO`. A entrada antiga e os consentimentos já gravados não mudam. Só o nome muda no texto, com a concordância de gênero.
- RN-4 [D]: identificadores internos (§3) não mudam, e nenhum endereço ou domínio do Plim aparece no código ou na documentação.

**Marca e ícones**
- RN-5 [D]: a geometria da letra p com estrela e a da palavra têm, cada uma, uma única fonte no código, fiel aos arquivos de `referencia/`. Os arquivos de ícone são gerados dessa fonte por um procedimento documentado.
- RN-6 [D]: um só componente desenha a palavra; os quatro pontos do §1 e a `/` o usam. O nome acessível é exatamente "Plim", lido de `siteConfig.name` e anunciado uma vez. O nome do salão e o rótulo da área continuam visíveis.
- RN-7 [D]: nas telas internas, a palavra aparece na cor de texto do tema; na `/`, em azul Plim.

**O que se pode prometer**
- RN-8 [D][P]: só prometer o que existe:

| Pode afirmar | Base |
|---|---|
| Página própria com perfil, fotos, horário e avaliações verificadas | D-020, D-021, D-032 |
| Reserva pelo celular, sem criar conta | D-026 |
| Vários serviços na mesma reserva, cada um com seu profissional | D-050 |
| O mesmo horário de um profissional não é reservado duas vezes | D-025, D-050 |
| Jornada, bloqueios e encaixes; acesso próprio para cada profissional | D-015, D-016, D-029, D-039 |
| Mensagens automáticas de confirmação, remarcação e cancelamento por WhatsApp, para quem autorizou | D-024 |

- RN-9 [D][P]: não citar nem sugerir lembretes, promoções, agendamento ou atendimento pelo WhatsApp, agente conversacional, Telegram, aplicativo nativo, pagamento de clientes, caixa, comissões, estoque, relatórios ou fidelidade. Também não sugerir aviso, som ou notificação para a equipe a cada reserva: "plim" é o nome, não um alerta que o produto emite. Não usar depoimentos, números de uso, logos de clientes, selos nem concorrentes.

**Página inicial**
- RN-10 [D]: o `h1` é "Tocou, plim, marcou."; a ação principal é "Criar minha conta" (cadastro); o login é "Entrar". Há links para Termos e Privacidade.
- RN-11 [D]: a primeira seção e a descrição do site citam salão, barbearia e studio (singular ou plural).
- RN-12 [D]: linguagem inclusiva: "cliente" e "clientes" sem marca de gênero; não usar "suas clientes" nem "sozinhas".
- RN-13 [36]: preço e dias de teste vêm só de `src/config/plano.ts`, formatados por `src/lib/format.ts`, sem literais. Mantém o preço por mês e "Sem limite de profissionais".
- RN-14 [P]: junto da oferta de teste, informar que ele pede um meio de pagamento. Não dizer "sem cartão" nem "sem compromisso". Pode dizer que, cancelando durante o teste, não há cobrança.
- RN-15 [D]: a prévia da agenda é uma grade com horários e uma coluna por profissional, feita em HTML/CSS ou SVG, com dados fictícios. É ilustração: nada nela recebe foco, e leitores de tela recebem uma descrição curta que a chama de exemplo.
- RN-16 [D][36]: página estática, sem foto, sem banco e sem JavaScript próprio, com um único `h1`.
- RN-17 [D]: a paleta Plim (azul `#4a66d4`, amarelo `#ffe14a`, noite `#161d42`, névoa `#eef1fc`) e a fonte Outfit valem só na `/` e nos ícones. As cores são tokens novos no `:root` de `globals.css`, sem alterar os atuais. A Outfit é arquivo local com a licença OFL versionada, como as demais. Ponto de quebra único de 48rem.

## 5. Critérios de aceitação

**Nome**
- CA-1: Dado o código de `src/` e `prisma/` (sem testes), quando varrido, então "Agenda Beleza" não aparece em nenhum texto e o literal "Plim" como nome só existe em `src/lib/site.ts`. (teste estático)
- CA-2: Dados os e-mails de confirmação, recuperação e convite, quando enviados pelo adaptador simulado, então assunto e corpo dizem "no Plim" ou "o Plim" e não dizem "Agenda Beleza". (integração)
- CA-3: Dado um novo cadastro de TOTP, então a URI `otpauth` tem emissor "Plim"; e um segredo cadastrado antes da troca continua validando. (unidade)
- CA-4: Dada a criação de assinatura no Mercado Pago, então o motivo é "Assinatura Plim"; dado o checkout simulado, então título, `h1` e botão de volta dizem Plim. (contrato e integração)
- CA-5: Dadas `/termos` e `/privacidade`, então dizem "O Plim" e "do Plim", mostram a vigência 29/12/2026, e o teste de hash passa com a entrada antiga intacta. (unidade e E2E)
- CA-6: Dado um consentimento registrado depois da troca, então grava a versão nova; os anteriores mantêm a deles. (integração)
- CA-7: Dados `README.md`, `.env.example` e `docs/GUIA_TESTES_LOCAIS.md`, então o nome do produto é Plim, os textos citados (assuntos, checkout) batem com o código e os identificadores internos seguem iguais. (teste de documentação ou revisão)
- CA-8: Dado o repositório, quando se busca "plimarcou" ou "vaideplim" fora de `docs/demandas/`, então não há resultado. (comando)

**Marca e ícones**
- CA-9: Dado cada cabeçalho (público plataforma, público salão, painel, admin) e a `/`, então contém a palavra em SVG com nome acessível único "Plim"; na plataforma, o link da marca se chama "Plim" e leva a `/`. (componente)
- CA-10: Dado o código de produção, então cada geometria aparece numa única fonte, os layouts não escrevem `siteConfig.name` diretamente, e um teste falha se `/icon.svg` divergir da fonte. (teste estático)
- CA-11: Dado o `next build` servido, então `/icon.svg`, `/favicon.ico` e `/apple-icon.png` respondem 200 com tipo de imagem, e o `<head>` da `/` referencia os três. (E2E)
- CA-12: Dado o ICO, então contém 16×16 e 32×32; dado o ícone Apple, então é PNG de 180×180 com fundo opaco até as bordas. (unidade)
- CA-13: Dado o ícone a 16 e 32 px em aba clara e escura, então a letra e a estrela se distinguem. (manual, com capturas em `testes.md`)
- CA-14: Dadas larguras de 320 e 375 px e um nome de salão longo, quando se abre cada tipo de cabeçalho, então não há rolagem horizontal, sobreposição nem deformação da palavra. (E2E nas vitrines)
- CA-15: Dado `globals.css`, então os tokens que já existiam têm os mesmos valores, os tokens Plim só são usados pela `/` e pela demonstração em `/dev/componentes`, e toda cor de `/icon.svg` existe no `:root` ou é branco. (teste estático)

**Página inicial**
- CA-16: Dada a `/`, então o `h1` é exatamente "Tocou, plim, marcou.", a primeira seção cita os três públicos, o título da aba é "Plim" e a descrição cita os três. (componente e unidade)
- CA-17: Dado o texto da `/`, então não contém (sem diferenciar maiúsculas): "Agenda Beleza", "suas clientes", "sozinhas", "Telegram", "lembrete", "notificação", "agente", "robô", "inteligência artificial", "sem cartão", "sem compromisso", "Trinks", "AppBarber", "AppBeleza". (componente)
- CA-18: Dada a menção ao WhatsApp, então cita confirmação, remarcação e cancelamento, e nenhuma outra função. (componente e revisão manual pela RN-8 e pela RN-9)
- CA-19: Dada a `/`, então mostra preço mensal, dias de teste, "Sem limite de profissionais" e o aviso do meio de pagamento, com valores de `plano.ts` e sem esses valores como literais. (componente e teste estático; D-036 CA-9)
- CA-20: Dada a `/`, então menciona perfil, fotos e avaliações verificadas da página pública. (componente; D-036 CA-12)
- CA-21: Dada a `/`, então "Criar minha conta" leva a `/cadastro` por teclado com foco visível, e há links para `/entrar`, `/termos` e `/privacidade`. (E2E; D-036 CA-10, CA-13)
- CA-22: Dado viewport de 375×812, quando a `/` abre, então o `h1` e "Criar minha conta" estão visíveis sem rolar. (E2E)
- CA-23: Dadas larguras de 320, 375, 768 e 1280 px, então a `/` não tem rolagem horizontal, nenhum texto da prévia é cortado e o axe não acusa violações. (E2E; D-036 CA-11)
- CA-24: Dados os pares de cor de texto usados na `/`, então o contraste é ≥ 4,5:1, e ≥ 3:1 para foco e limites de controle. (unidade, em `globals.test.ts`)
- CA-25: Dada a prévia, então não tem elemento focável e tem uma única descrição acessível, com a palavra "exemplo". (componente)
- CA-26: Dado JavaScript desligado, então todo o conteúdo da `/` aparece e os links funcionam. No build, `/` é estática (`○`) e não tem componente cliente nem foto. (E2E, teste estático e saída do build)
- CA-27: Dada a `/`, então há um único `h1`, um único `main` e nenhum nível de título pulado. (componente)
- CA-28: Dada uma tela interna, então corpo e títulos seguem em Source Sans 3 e Fraunces, e ela não baixa a Outfit. (E2E)
- CA-29: Lint, typecheck, build, testes, cobertura ≥ 90% e E2E passam.

## 6. Casos limite

- **TOTP já cadastrado**: o aplicativo autenticador continua mostrando o nome antigo, e o código continua válido (CA-3). Não é preciso recadastrar.
- **Assinaturas já criadas no Mercado Pago** e e-mails já enviados mantêm o nome antigo.
- **`EMAIL_FROM`** é definido por quem opera: em ambiente real, o nome do remetente precisa ser trocado à mão. O README avisa.
- **Contraste**: azul sobre névoa fica em cerca de 4,5:1, no limite; texto pequeno nesse par deve usar noite. Amarelo sobre névoa (1,2:1) não serve para texto, foco nem limite de controle; o texto sobre amarelo é noite (12,5:1).
- **Prévia a 320 px**: na referência de 375 px, "Manicure" já encosta na borda do bloco (CA-23).
- **Colisão com `/{slug}`**: os ícones ficam em URLs com extensão. Hoje `/favicon.ico` cai na rota do salão.
- **Testes com o nome ou os textos antigos**: entre eles `e2e/smoke.spec.ts:7,9`, `e2e/landing.spec.ts`, `e2e/a11y-base.spec.ts:29`, `page.test.tsx`, `layout.test.tsx`, `Layouts.test.tsx`, `site.test.ts` e os de e-mail, checkout e `/dev/*`. Atualizá-los sem enfraquecer. O texto "Criar conta do salão" em `/entrar` e `/cadastro` não muda.
- **Se o nome mudar de novo** (consulta ao INPI em curso): basta `siteConfig.name` para os textos, mas também será preciso redesenhar a palavra e o ícone, rever o `h1`, conferir a concordância de gênero e publicar nova versão dos Termos.
- Fuso, concorrência, isolamento, suspensão, telefone e permissões: não se aplicam (só textos e página estática).

## 7. Dependências

D-009 (tokens, fontes e layouts), D-023 (versão dos Termos) e D-036 (página inicial; CA-9 a CA-13 seguem valendo). A consulta ao INPI e a escolha do endereço correm em paralelo e não bloqueiam a implementação.

## 8. Impactos prováveis

Dados, infraestrutura e CI: nenhum. Visual: alto. O `web-design.md` atual descreve a marca anterior (letra A com barra) e precisa ser refeito antes do arquiteto. O ESLint só permite `sharp` em `src/server/imagem/`: o arquiteto define como gerar ICO e PNG.

## 9. Dúvidas

**Bloqueantes:** nenhuma.

**Não bloqueantes (suposição adotada)**
- S-1: `PLAN.md`, `CLAUDE.md`, `.claude/agents/`, o restante de `docs/` e comentários de código não são textos do produto e podem manter o nome antigo.
- S-2: `admin@agendabeleza.example` (demonstração) é identificador interno e não muda.
- S-3: "studio" significa studio de beleza em geral, e o plano é o mesmo para os três públicos.
- S-4: a captura aprovada mostra só a primeira tela. Recursos, "Sem limite de profissionais" e links legais continuam na página, abaixo dela.
- S-5: o preço aparece como `format.ts` o formata ("R$ 79,00"), e não "R$ 79" como na captura.
- S-6: o convite de avaliação por WhatsApp existe, mas não é citado na `/`, por decisão do líder.
