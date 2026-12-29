# D-052: Desenho técnico da divulgação da página do salão

Autor: arquiteto-software. Data: 29/12/2026. Base: `c154dc1`. `revisao-2.md` prevalece sobre `spec.md` e `web-design.md`.
Protótipos (fora do repositório): `/tmp/d052arq/app` (cópia com as rotas), `/tmp/d052arq/scripts` (extração da fonte, QR, UAs), `/tmp/d052arq/out/folha.png` (prévias).

## 1. Resumo

| Tema | Decisão |
|---|---|
| Imagem | SVG com o texto já em **contornos** + `sharp`, saída **JPEG**. Sem `next/og` |
| Fonte | Outfit 600 convertida uma vez em `outfit-600.json` (contornos, avanços, kerning), importada como módulo |
| Rota da imagem | `GET /{slug}/previa.jpg` (route handler) |
| `APP_URL` | Lida por requisição; URLs absolutas montadas à mão, **sem `metadataBase`** |
| Marcações no `<head>` | `htmlLimitedBots: /.*/` no `next.config.ts` |
| Leituras | `cache` do React: metadados e página dividem a mesma carga |
| QR | `qr.ts` sai de `auth/admin` para `src/server/qr.ts`; PNG pelo `sharp`, direto da matriz |
| Pacotes, migração, env, compose, CI | nada novo |

### Descartado
- **`next/og`**: baixa fonte ou emoji da rede quando falta glifo, não expõe a medida do texto (o nível de tamanho depende dela), só gera PNG e ainda exigiria converter a foto WebP. O `@fontsource/outfit` atual (6.0.0) só traz WOFF2, que ele não aceita.
- **Texto pelo Pango do `sharp`**: depende do fontconfig e de um arquivo de fonte em disco, que a imagem Docker não tem.
- **Lista de robôs em `htmlLimitedBots`**: a lista padrão não cobre todos (Pinterest ficou de fora no teste) e teria de ser mantida.
- **`metadataBase` no layout raiz**: gravaria `localhost:3000` nas páginas estáticas durante o build.

## 2. O que foi provado (Next 16.4.6, sharp 0.35.5)

| Pergunta | Resultado |
|---|---|
| Imagem | 7 nomes × 3 versões: 1200×630 em 134–184 ms com foto (135–287 KB, foto artificial com ruído, caso ruim) e 22–25 ms sem foto (14–71 KB). Níveis: "Lú" 84/104, "Studio Aurora" 84×1/104×2, "Espaço…Ana" 68×2/72×3, nome de 80 44×3/56×4, 80 "W" 28×4/36×5. Na versão sem foto, tinta em x=322..877. Conferida a olho |
| Rede | Nenhuma por construção: só há contornos embutidos. Sem glifo = sem desenho |
| Imagem sem `src/` | Estágio final recriado (`.next`, `node_modules`, `package.json`, `next.config.mjs`): a prévia responde 200. Não foi feito `docker build` |
| `APP_URL` | Build **sem** a variável e execução com `https://exemplo.test`: canonical, robots e sitemap saem com ela, mesmo com outro `Host` |
| Robôs | Com o padrão do Next: no `<head>` para facebookexternalhit, WhatsApp e Telegram; **fora do `<head>`** para Chrome, Googlebot e Pinterest. Com `/.*/`: no `<head>` para os seis |
| 308 e 404 | Seguem status HTTP reais nos dois modos; a query é preservada |
| `cache` do React | 3 requisições, 3 leituras (metadados + página): uma por requisição |
| Robots | O Next emite `$`, `?` e a barra final sem alterar |
| QR | URL com slug de 60: PNG 1035×1035 e SVG lidos por decodificador (`jsqr`), com o texto idêntico |
| `@media (scripting: none)` | Funciona no Chromium com `javaScriptEnabled: false` e sobrevive ao build. O teste de conformidade só filtra consultas de **largura**: passa sem mudança |

## 3. Desenho

### 3.1 URLs e slug
- `src/server/divulgacao/url.ts`: `urlAbsoluta(caminho: string): string` = `new URL(caminho, validarEnv(process.env).APP_URL).toString()`. Chamada em cada requisição, nunca no escopo do módulo.
- `ROTAS.previa(slug)` = `/{slug}/previa.jpg`. Como `salaoPublico` e `avaliar`, começa pelo slug: fica fora de `SEGMENTOS_RESERVADOS` (filtro em `navegacao.ts` e exceções em `navegacao.test.ts`).
- Limite único: `slugPlausivel` usa `LIMITES_SALAO.slug.max` (60) de `src/server/salao/tipos.ts`. Esse arquivo não tem imports, então `passos.ts` continua puro. O limite vale também para reserva, avaliação e denúncia, que já usam `slugPlausivel`. `SLUG_BASE_MAX = 50` (cadastro) não muda.

### 3.2 Metadados (`src/server/divulgacao/metadados.ts`, puro)
```ts
type DadosDeDivulgacao = { nome: string; descricao: string | null; endereco: EnderecoPublico | null; disponivel: boolean };
tituloDaPagina(d): string; descricaoDaPagina(d): string;
metadadosDoSalao(d, urls: { pagina: string; imagem: string }): Metadata; // só `import type` de next
```
- Título: limite de 70 em pontos de código. Descrição: 160 em unidades UTF-16 **com** o "…"; corte por `Intl.Segmenter` (grafema), recuando ao último espaço; palavra única maior que o limite corta no grafema. O texto padrão passa pelo mesmo corte.
- Devolve `title`, `description`, `alternates.canonical`, `openGraph` (com `siteName: siteConfig.name`, `locale: 'pt_BR'`, `type: 'website'`, imagem 1200×630, `type: 'image/jpeg'` e `alt` da R2-6) e `twitter` (`summary_large_image`, com título, descrição e imagem). Todas as URLs são absolutas.
- `robots: { index: false, follow: true }` só quando `!disponivel`.

### 3.3 Página `[slug]/page.tsx`
```ts
const dados = cache((r: ResolucaoSlug) => { const agora = new Date(); return { agora, salao: carregarSalao(r.contexto, agora) }; });
```
- A chave é o objeto devolvido por `resolver`, que já é o mesmo na requisição. `generateMetadata` e a página usam `dados(r)`; some a leitura extra de `lerPerfilPublico`. **SQL por carregamento: uma instrução a menos que hoje.** `carregarPasso` não muda, então os testes 6/12 da D-051 continuam valendo.
- `generateMetadata` não lê `searchParams` (CA-2) e segue devolvendo `{}` para slug inválido, inexistente ou histórico.
- Não criar `loading.tsx` nem `Suspense` acima do redirecionamento (regra da D-026).
- JSON-LD: a página passa `jsonLd: string` a `PaginaDoSalao` (prop opcional; `/dev/reserva` não passa), que o emite em `<script type="application/ld+json" dangerouslySetInnerHTML>`.

### 3.4 JSON-LD (`src/server/divulgacao/json-ld.ts`, puro)
`montarJsonLd({ url, perfil, fotos, avaliacoes })` monta o objeto e `serializarJsonLd(o)` faz `JSON.stringify(o).replace(/</g, '\\u003c')`. Isso basta para impedir `</script>` e `<!--`, e `JSON.parse` devolve o texto original.
- `@type: 'BeautySalon'`, `@id` e `url` = canonical. Campos conforme a RN-15; ausente é omitido, inclusive lista vazia.
- `image`: `urlAbsoluta(foto.url)`, que preserva a URL já absoluta do S3.
- `address.streetAddress` = `{logradouro}, {número}[, {complemento}] - {bairro}`; `postalCode` por `formatarCep`.
- `sameAs`: a mesma URL que `Perfil.tsx` já exibe. `paymentAccepted`: rótulos separados por vírgula. `amenityFeature`: `LocationFeatureSpecification` com o rótulo e `value: true`.
- `openingHoursSpecification`: minutos da semana viram `HH:MM` por aritmética, sem `Date` nem fuso; 1440 vira `23:59`.
- `aggregateRating`: `ratingValue: avaliacoes.media` (já arredondada no SQL, a mesma da página), `reviewCount: total`, `bestRating: 5`, `worstRating: 1`; só se `total > 0`.

### 3.5 Desenho da imagem (`src/server/imagem/previa.ts`)
```ts
gerarPrevia(nome: string, foto: Uint8Array | null): Promise<Buffer>; // JPEG 85, croma 4:4:4
comporNome(nome: string, modo: 'comFoto' | 'semFoto'): { corpo: number; entrelinha: number; linhas: string[] } | null;
```
- Cores (R2-3), palavra Plim e geometria são constantes **deste** módulo; é o único lugar a mudar com a marca.
- **Fonte:** pasta `src/server/imagem/fonte/` com `outfit-latin-600-normal.woff` (`@fontsource/outfit@5.3.1`, sha256 `3d1cd1b42cb525acde934764b2adec41dddf7932e1a965392d285efd56f2c148`), `OFL-Outfit.txt`, `gerar-outfit.mjs` e `outfit-600.json` (86 KB; 28 KB comprimido; 216 glifos, 1.109 pares de kerning, `sha256` do WOFF). O script e os arquivos estão prontos em `/tmp/d052arq/scripts`; ele recebe por argumento o `opentype.js@1.3.4` baixado numa pasta temporária, que **não** vira dependência. Refazer: `node gerar-outfit.mjs <opentype.js> <woff> <json>`.
- **Texto:** NFC; espaços reduzidos a um; caractere sem glifo tenta a letra sem acento (NFD) e, se não houver, é omitido. Sem letra nem número restante, o nome é "só símbolos". Letras latinas raras sem decomposição (Ł) também são omitidas: aceito.
- **Medida:** soma dos avanços e do kerning no corpo do nível. Percorre os níveis da §4.3 do web-design; quebra gulosa por palavra; só o último nível quebra dentro da palavra.
- **SVG:** cada glifo é `<path>`; o eixo y da fonte é invertido (`scale(e, -e)`). O nome nunca entra como texto no SVG, então não há injeção. Espaço não gera `path`.

| Caixa (px) | Com foto | Sem foto |
|---|---|---|
| Foto | y 0..360, larguras da §4.2 | não há |
| Nome (x 310..890) | y 370, altura 180 | y 100, altura 400 |
| Palavra Plim, centro x=600 | y 558, altura 52 | y 524, altura 56 |
| Só símbolos: Plim no lugar do nome | y 390, altura 200 | y 175, altura 280 |

- A caixa do nome subiu 6 px (370 em vez de 376) para caber o nível 1 com duas linhas e a marca de 52 px.
- **Foto:** `failOn: 'truncated'`, `limitInputPixels: LIMITE_PIXELS`, corte `cover` centralizado.

### 3.6 Entrega da imagem (`src/server/divulgacao/previa.ts`; rota `src/app/(publico)/[slug]/previa.jpg/route.ts`)
1. `slugPlausivel` falso: 404 sem banco. Inexistente: 404. Histórico: 308 com `Location: /{slugAtual}/previa.jpg` e cache de 1 h. 404 sai com `no-store`.
2. `lerDadosDaPrevia(ctx: PublicoContext)` em `repos/publico.ts`: **uma** instrução, `salao LEFT JOIN salao_foto` da menor posição, projetando nome, id e chave da foto.
3. Cache em memória com 50 entradas (LRU em `Map`), chave = nome + id da foto. Guarda a **promessa**: pedidos simultâneos iguais geram uma vez. Trocar nome ou foto muda a chave, sem invalidação.
4. Foto lida por `integracoes().armazenamento.ler(chave)` com limite de **3 s** (`Promise.race`; limpar o temporizador). Erro, `null`, demora ou foto ilegível: versão sem foto, 200, log `previa.sem_foto` só com `salaoId`, `fotoId` e `motivo`. Essa versão **não** fica em memória e sai com `max-age=60`, para se recuperar logo.
5. CPU: no máximo **1** geração por vez, com fila de 20; acima disso, 503 com `Retry-After: 5` e `no-store`. Fila própria, para a rota pública não atrasar o envio de fotos do gestor. O semáforo de `processar.ts` vira `criarSemaforo(max, filaMax?)` em `src/server/imagem/semaforo.ts`, com a mesma API pública em `processar.ts`.
6. Sucesso: `image/jpeg`, `Cache-Control: public, max-age=3600`, `X-Content-Type-Options: nosniff`. Não consome cota por IP. Sem filtro de suspensão.

### 3.7 Robots, sitemap e `noindex`
- `src/app/robots.ts` e `src/app/sitemap.ts` com `dynamic = 'force-dynamic'` (obrigatório: sem isso o build grava a URL).
- Robots: `Allow: /`, `Allow: /api/fotos/` e, para cada um de `/painel`, `/admin`, `/api`, `/dev`, três linhas: `/x$`, `/x/` e `/x?`. `$` faz parte do RFC 9309. Assim `/painel-da-beleza` e `/apice` ficam livres, e `/api/fotos/` vence por ser mais longo.
- Sitemap: `/`, `/termos`, `/privacidade`, sem banco e sem salões (R2-8).
- `next.config.ts`: `htmlLimitedBots: /.*/` e `X-Robots-Tag: noindex` em `/confirmar-email` e `/redefinir-senha`, junto do `Referrer-Policy` atual. Efeito em todo o app: a resposta espera `generateMetadata`. Só a página do salão consulta o banco ali, e são leituras que ela já faria.

### 3.8 Painel
- `src/server/qr.ts` (movido de `auth/admin/qr.ts` com o teste): mantém `gerarQrSvg` com a marcação atual e ganha `matrizQr(conteudo): boolean[][]` e `qrSvgArquivo(conteudo, rotulo)`, igual com `xmlns`. Muda `QR_ARQUIVO` no ESLint e os dois imports (`login-admin.ts`, `/dev/admin-entrar`).
- `src/server/imagem/qr-png.ts`: `matrizParaPng(matriz)`: um pixel por módulo com margem de 4, ampliado por fator inteiro até ≥ 1024, `kernel: 'nearest'`.
- `src/server/salao/divulgacao.ts`:
  - `lerDivulgacao(ctx: TenantContext, slug, agora)`: `exigirPermissao('salao.configurar')`; devolve `{ url, qrSvg, disponivel }`; `disponivel` vem de `decidirAgendamento(criarPublicoContext(ctx.salaoId, slug), agora)`.
  - `arquivoDoQr(slug, formato: 'png' | 'svg'): Promise<Response>`: `Content-Disposition: attachment; filename="qr-{slug}.{ext}"`, `private, no-store`, `nosniff`.
- `GET /api/painel/qr/[formato]` (`ROTAS.painelQr(formato)`): formato fora da lista 404; `exigirContexto(['gestor'])` + `exigirPermissao`; 401 sem sessão, 403 para profissional; slug por `repos().saloes.slugAtual(ctx)`. A query é ignorada. Fica em `/api`, como o envio de fotos, porque sob `/painel` o proxy redirecionaria e o navegador baixaria o HTML do login como arquivo. É leitura: a política de suspensão não se aplica.
- **UI** (`web-design.md` §5 e R2-10): `BlocoDivulgacao.tsx` (servidor) e `CopiarLink.tsx` (cliente) em `src/app/painel/configuracoes/`. O QR vai no HTML por `dangerouslySetInnerHTML`, como em `PassoCadastro.tsx`. `FormularioSlug` perde a linha "Endereço público atual", ganha o `h3` "Trocar endereço" e o botão `secundaria`.
- **Copiar:** `navigator.clipboard?.writeText(url)` em `try/catch`; API ausente (HTTP sem TLS) cai na mensagem de falha e seleciona o texto do link. O botão vem no HTML do servidor e a linha some por `@media (scripting: none)`: sem estado de "montado", logo sem divergência de hidratação. O projeto não envia CSP e nada aqui usa script embutido executável.
- `LinkBotao` passa a `src/components/ui/LinkBotao.tsx` (+ `.module.css`), com a prop `download?: boolean`; ajustar os dois usos.
- **Vitrine:** `/dev/configuracoes` recebe o mesmo bloco (`?slug=longo`, `?agendamento=indisponivel`) e `/dev/configuracoes/qr/[formato]`; `GET /dev/previa?nome=…&foto=larga|retrato` devolve a imagem (nome limitado a 80; fotos geradas por `src/server/imagem/foto-demonstracao.ts`, porque só essa pasta importa o `sharp`). Tudo 404 sem a vitrine.

## 4. Invariantes

| Invariante | Situação |
|---|---|
| Escopo por salão | QR só pelo contexto da sessão. A leitura pública parte de `PublicoContext`. Teste entre dois salões |
| Exclusion constraint, itens da reserva, WhatsApp, webhooks, assinatura | Não tocados |
| UTC e fuso | Funcionamento em hora de parede, sem conversão |
| Adaptadores | Foto só por `integracoes().armazenamento` |
| Exclusão lógica e anonimização | JSON-LD usa a mesma leitura visível da página; nenhum nome de cliente |
| Salão suspenso | Só leituras: página, prévia, link e QR funcionam |
| Auditoria do super admin | Não se aplica |

**DBA e DevOps:** concordo com a dispensa. Há uma consulta nova por chave de um só salão, coberta pelo índice de `salao_foto`, e o Dockerfile não muda.

## 5. Riscos

| # | Risco | Mitigação |
|---|---|---|
| R-1 | Troca futura do `htmlLimitedBots` tira as marcações do `<head>` | Teste HTTP com UA de navegador, facebookexternalhit e WhatsApp |
| R-2 | Abuso da rota de imagem | §3.6, itens 3 a 5. O cache é por processo: várias instâncias repetem a geração |
| R-3 | Redes sociais guardam a prévia antiga | Aceito na spec |
| R-4 | `APP_URL` errado em produção afeta canonical e QR impresso | README; nada a validar além do que existe |
| R-5 | Foto lenta deixa a leitura órfã depois de 3 s | Aceito: a promessa compartilhada une pedidos iguais simultâneos, então há no máximo uma leitura órfã por salão a cada 3 s. Não verifiquei os limites de tempo do SDK do S3 |
| R-6 | Conflito com a D-053 (`siteConfig`, `globals.css`, README, `CLAUDE.md`, talvez ícones ou metadados do layout) | Não tocar nos arquivos dela; testes usam `siteConfig.name`, nunca o texto. Quem integrar depois confere se há um só `robots`/`sitemap` |
| R-7 | `http.test.ts` reaproveita um `.next` antigo | Rodar `npm run build` antes dos testes HTTP |

## 6. Testes por critério
**U** unidade, **I** integração (PostgreSQL real), **H** `next start` em `http.test.ts`, **E** Playwright.

| CA | Tipo | Onde |
|---|---|---|
| 1, 6 | H | `APP_URL=https://exemplo.test` só na execução e `Host` diferente (usar `node:http`; `fetch` não troca o `Host`): página com 3 UAs, robots, sitemap; tags antes de `</head>`; imagem 200 |
| 2, 3 | I, U | `pagina.test.ts` com query; slug de 60 e 61; `passos.test.ts:55` muda para 61 |
| 4, 5, 7 | U | `metadados.test.ts`, textos exatos |
| 8, 9, 10 | U, I | `imagem/previa.test.ts`: dimensões, tinta dentro de x 310..890, 5 nomes, símbolos, foto larga e retrato, `fetch` espionado. `divulgacao/previa`: erro, `null`, sem resposta (relógio falso), ilegível, log, uma geração para 10 pedidos iguais, 503 com a fila cheia |
| 11 | H | 308 da página e da imagem; 404 |
| 12, 13, 15 | U | `json-ld.test.ts` em `TZ=UTC` e `America/Sao_Paulo`; bloco inerte conferido também no HTML (I) |
| 14 | I | retirar avaliação e anonimizar cliente |
| 17 | I | `noindex` em cada estado sem agendamento e volta ao reativar |
| R2-8 | U | sitemap com exatamente 3 URLs |
| 19 | U | `robots.test.ts` com comparador do RFC 9309 (~15 linhas: `*`, `$`, regra mais longa) |
| 20 | H | cabeçalhos das quatro páginas |
| 21, 22, 26 | E | `configuracoes*.spec.ts`: copiar com permissão, falha simulada, sem JS, teclado, axe, 375 px com slug de 60 |
| 23 | U, E | PNG: amostrar o centro de cada módulo e comparar com `matrizQr(url)`; SVG: `xmlns` e o mesmo; nomes nos downloads. Câmera: passo manual do tester |
| 24, 25 | I | troca de slug; 401, 403, salão B na query, salão suspenso |

CA-16 e CA-18 caíram (R2-8). Cobertura: os módulos são puros ou injetáveis; o JSON não entra na conta.

## 7. Tarefas (uma pessoa desenvolvedora, em sequência)

**T-1. Metadados, JSON-LD, robots, sitemap e slug.** Sem dependência.
Arquivos: `src/server/divulgacao/{url,metadados,json-ld}.ts`, `src/app/{robots,sitemap}.ts`, `[slug]/page.tsx`, `_componentes/PaginaDoSalao.tsx`, `reserva-publica/passos.ts`, `config/navegacao.ts` (todas as rotas novas), `next.config.ts` e testes.
Pronto quando: CA-1 a CA-7, CA-12 a CA-15, CA-17, CA-19, CA-20 e R2-8 passam (a URL da imagem do CA-6 só na T-2) e os testes de SQL da D-051 passam sem alteração.

**T-2. Imagem de prévia.** Depende da T-1.
Arquivos: `src/server/imagem/{previa,semaforo,processar,foto-demonstracao}.ts`, `src/server/imagem/fonte/*`, `src/server/divulgacao/previa.ts`, `repos/publico.ts`, `[slug]/previa.jpg/route.ts`, `src/app/dev/previa/route.ts` e testes.
Pronto quando: CA-8 a CA-11 e o resto do CA-6 passam; V-1 a V-7 conferidos com as imagens da vitrine (cores e marca da revisão 2).

**T-3. QR e downloads.** Depende da T-1.
Arquivos: `src/server/qr.ts` (movido), `eslint.config.mjs`, imports em `login-admin.ts` e `dev/admin-entrar`, `src/server/imagem/qr-png.ts`, `src/server/salao/divulgacao.ts`, `src/app/api/painel/qr/[formato]/route.ts`, `src/app/dev/configuracoes/qr/[formato]/route.ts` e testes.
Pronto quando: CA-23 (menos a câmera) e CA-25 passam; os testes do TOTP seguem verdes.

**T-4. Seção "Endereço público".** Depende da T-3.
Arquivos: `src/app/painel/configuracoes/{page,FormularioSlug,BlocoDivulgacao,CopiarLink}.tsx` e CSS, `src/components/ui/LinkBotao.*` e os dois usos, `src/app/dev/configuracoes/{page,demonstracao}`, `e2e/configuracoes*.spec.ts` e testes.
Pronto quando: CA-21, CA-22, CA-24, CA-26 e V-8 a V-17 passam.

**T-5. Fechamento.** Depende de todas.
Arquivos: `README.md` (efeito de `APP_URL`, prévia, QR, origem e licença da Outfit) e `CLAUDE.md` (parágrafo D-052).
Pronto quando: `lint`, `typecheck`, `build`, `test:coverage` (≥ 90%) e `test:e2e` passam; busca por domínio fixo no código novo sem resultado (R2-7); a imagem e o robots respondem no `sh docker/smoke.sh` já no ar, com `curl`.
