# D-052: Divulgação da página pública do salão

Autor: analista-requisitos. Data: 28/12/2026. Base: `d67c253`.
Origem das regras: **[U]** pedido do usuário, **[L]** decisão do líder, **[P]** `PLAN.md`/`CLAUDE.md`, **[A]** decisão desta análise. **(S)** = suposição, listada na §10.

## 1. Problema

- `src/app/(publico)/[slug]/page.tsx:41-48`: a página tem só título ("{nome} · Agende online") e descrição ("Agende seu horário no {nome}."). Não há imagem de prévia, Open Graph, canonical nem JSON-LD.
- Não existem `robots`, `sitemap` nem imagem de prévia em `src/app`, e nada em `src` define `metadataBase` ou `openGraph`.
- `src/app/painel/configuracoes/FormularioSlug.tsx`: o endereço aparece só como caminho (`/{slug}`), sem o link completo, sem botão de copiar e sem QR code.
- **Defeito encontrado:** o painel aceita slug de até 60 caracteres (`src/server/salao/tipos.ts:18`), mas a página pública recusa mais de 50 antes de consultar o banco (`src/server/reserva-publica/passos.ts:34`). Um salão com slug de 51 a 60 caracteres recebe 404. O link copiado e o QR impresso não funcionariam.
- **Premissa corrigida:** `/confirmar-email` e `/redefinir-senha` (token na query) não têm `noindex`: `next.config.ts` só lhes envia `Referrer-Policy` e as páginas só definem `title`. Convite e avaliação já têm.

## 2. Objetivo

O link do salão aparece bem quando é compartilhado, a página pode ser encontrada em buscadores, e o gestor consegue copiar o link e baixar o QR code.

## 3. Escopo

**Entra:** os 5 itens pedidos (prévia, título e descrição, JSON-LD, sitemap e robots, link e QR no painel) e as duas correções da §1 (RN-3 e RN-20).

**Fica fora:** migração, variável de ambiente e pacote novos; métricas, UTM e encurtador; campos de SEO ou upload de imagem de prévia; cartaz pronto para imprimir; botões por rede social; cadastro no Google Search Console ou Perfil da Empresa; prévia própria da página inicial e das páginas legais; opção para o salão sair dos buscadores; mudança no fluxo de reserva. Nada aqui toca "Fora da primeira versão" do `PLAN.md`.

## 4. Regras de negócio

### Endereço e indexação
- **RN-1 [L]** Toda URL absoluta (canonical, prévia, JSON-LD, sitemap, robots, link e QR) parte de `APP_URL`, nunca do `Host`. O valor é o do ambiente em execução: a imagem Docker é compilada sem `APP_URL`, e o padrão `http://localhost:3000` (`src/server/env.ts:36`) não pode ficar gravado no build.
- **RN-2 [L]** Canonical e `og:url` = `APP_URL/{slugAtual}`, sem query nem fragmento, em qualquer passo da reserva.
- **RN-3 [A] (S)** A página pública aceita todo slug que o painel aceita (até 60 caracteres), com um único limite compartilhado.
- **RN-4 [L][A] (S)** A página recebe `noindex` quando o agendamento está indisponível pela decisão única `agendamentoDisponivel` (suspensão manual, assinatura ou nenhum serviço ofertável). Continua respondendo 200 e com prévia. Quando o agendamento volta, o `noindex` sai sem ação do gestor.
- **RN-5 [A]** E-mail do gestor não confirmado tira o salão do sitemap, mas não gera `noindex`. Motivo: a troca de e-mail pelo super admin zera a confirmação (`src/server/repos/admin-saloes.ts:228`) e tiraria dos buscadores um salão em operação.

### Título, descrição e prévia
- **RN-6 [U][A] (S)** Título: `{nome} em {cidade}/{UF} · Agende online`. Sem endereço, ou se passar de 70 caracteres: `{nome} · Agende online`. Com agendamento indisponível, sai o trecho "· Agende online". O nome nunca é cortado.
- **RN-7 [U][A] (S)** Descrição: a do perfil, com espaços e quebras de linha reduzidos a um espaço, até 160 caracteres. Se for maior, corta em fim de palavra e termina com "…", sem partir emoji. Sem descrição: `Agende seu horário online: {nome}, {bairro}, {cidade}/{UF}.` (sem endereço, só o nome). Com agendamento indisponível e sem descrição: `Conheça {nome}` seguido do mesmo local.
- **RN-8 [L]** Título, descrição e imagem não citam preço, horário livre, funcionamento nem nota. (S)
- **RN-9 [U]** A página publica Open Graph (título, descrição, URL, `website`, `pt_BR`, nome do site, imagem com largura, altura e texto alternativo) e cartão grande do Twitter/X. As marcações estão no HTML inicial entregue a robôs de prévia, sem depender de JavaScript.
- **RN-10 [L] (S)** Imagem de 1200×630 com o nome do salão, a identidade do Agenda Beleza e a primeira foto (menor posição). Sem foto, versão só tipográfica.
- **RN-11 [L]** Falha, demora ou ausência do arquivo da foto resulta na versão tipográfica com status 200. O log leva só ids.
- **RN-12 [A]** Gerar a imagem não faz requisição a serviço externo (fontes e emojis inclusive). Nome de 80 caracteres cabe sem sair da área. Emoji ou símbolo sem glifo é omitido só na imagem; se nada sobrar do nome, a imagem mostra a marca.
- **RN-13 [A]** A imagem é pública, tem cache público de 1 hora (S) e não consome a cota de disponibilidade por IP. Salão suspenso também a recebe. Slug inexistente, malformado ou reservado responde 404.
- **RN-14 [P][L]** Slug histórico: a página continua respondendo 308 para o atual, preservando a query. A URL da imagem com slug histórico leva à imagem atual, por 308 ou 200.

### Dados estruturados
- **RN-15 [L]** Um bloco JSON-LD `BeautySalon` (S) por página, só com dados que ela exibe. Campo não informado é omitido, nunca vazio ou inventado:

| Dado | Propriedade |
|---|---|
| nome, canonical, descrição completa | `name`, `url`, `description` |
| fotos (URL absoluta) | `image` |
| telefone (só o campo telefone, não o WhatsApp) (S) | `telephone` em E.164 |
| endereço completo | `address`, com `addressCountry` = `BR` |
| Instagram | `sameAs` |
| meios de pagamento, comodidades | `paymentAccepted`, `amenityFeature` |
| funcionamento | `openingHoursSpecification` |
| avaliações | `aggregateRating` |

- **RN-16 [L]** Funcionamento: não informado → propriedade omitida. Informado → um item por intervalo; dia sem intervalo é fechado (`00:00`–`00:00`). Fim às 24:00 vira `23:59`. São horas locais do salão, sem conversão de fuso.
- **RN-17 [L]** `aggregateRating` só existe com ao menos 1 avaliação visível, com a mesma média e o mesmo total exibidos na página (escala de 1 a 5). Avaliações individuais, nomes de clientes, equipe e serviços com preço ficam fora do JSON-LD. (S)
- **RN-18 [L]** Texto do salão não consegue fechar o `<script>` nem injetar HTML; o JSON continua válido e com o texto original.

### Sitemap e robots
- **RN-19 [L] (S)** `/sitemap.xml` lista `/`, `/termos`, `/privacidade` e os salões com agendamento disponível (mesma decisão da RN-4) **e** e-mail do gestor confirmado. Usa só o slug atual. Salão recém-cadastrado sem assinatura entra se cumprir os critérios, porque hoje já aceita reservas (`sem_assinatura` libera tudo em `src/domain/assinatura/capacidades.ts`). Sem `lastmod` (S). O número de consultas não cresce com o de salões, e o limite é de 50.000 URLs. Falha do banco responde 5xx, nunca uma lista vazia ou parcial.
- **RN-20 [A] (S)** `/confirmar-email` e `/redefinir-senha` passam a ter `noindex`.
- **RN-21 [L]** `/robots.txt` libera o público e `/api/fotos/`, bloqueia `/painel`, `/admin`, `/api` e `/dev` e aponta o sitemap. O bloqueio vale por segmento: `/painel` não pode bloquear um salão `/painel-da-beleza`, nem `/api` um `/apice`. A imagem de prévia não fica sob caminho bloqueado. As páginas com token não são citadas.

### Painel
- **RN-22 [U]** Em "Endereço público", o gestor vê o link completo em texto selecionável e como link para a página. "Copiar link" copia exatamente esse texto e anuncia o resultado a leitores de tela. Sem JavaScript, o botão não aparece. Se a cópia falhar, a tela orienta a selecionar o link.
- **RN-23 [U][L]** O gestor vê o QR code e o baixa em PNG (mínimo de 1024×1024) e SVG, sem JavaScript. Os dois contêm só o link completo, sem rastreio (S), em preto sobre branco com margem de 4 módulos. Nome do arquivo: `qr-{slug}.png` ou `.svg`.
- **RN-24 [L]** Texto junto ao QR: "Se você trocar o endereço, o QR code já impresso continua funcionando: o endereço antigo leva ao novo." Depois da troca, link e QR passam ao endereço novo.
- **RN-25 [P]** Só o gestor acessa link e QR do painel, sempre do salão da sessão. Nenhum parâmetro escolhe outro salão ou conteúdo. Funciona também com salão suspenso, por ser leitura.
- **RN-26 [A]** Com agendamento indisponível, a seção avisa que a página abre, mas não aceita reservas no momento. (S)

## 5. Critérios de aceitação

**Endereço e metadados**
- **CA-1** Dado `APP_URL=https://exemplo.test` definido só na execução, quando a página, o sitemap e o robots são pedidos com outro `Host`, então toda URL absoluta começa por `https://exemplo.test/`. (RN-1)
- **CA-2** Dado `/{slug}?s=…&data=…`, então canonical e `og:url` são `APP_URL/{slug}`. (RN-2)
- **CA-3** Dado um slug de 60 caracteres salvo no painel, quando a página é aberta, então responde 200; com 61, 404. (RN-3)
- **CA-4** Títulos: com cidade; sem endereço; acima de 70 caracteres (sem cidade); agendamento indisponível. Cada caso produz o texto exato da RN-6.
- **CA-5** Descrições: ausente; com quebras de linha; com 1.000 caracteres; com emoji composto na posição do corte; com aspas, `<` e `&`. O resultado tem até 160 caracteres, não parte emoji e chega corretamente escapado. (RN-7)
- **CA-6** Dado um pedido com User-Agent de `facebookexternalhit` e outro de `WhatsApp`, então o HTML inicial traz no `<head>` as marcações da RN-9, e a URL da imagem responde 200.
- **CA-7** Título, descrição e texto alternativo da imagem não contêm preço, horário nem nota. (RN-8)

**Imagem**
- **CA-8** Com foto e sem foto, a resposta é 200, tipo de imagem, 1200×630 e cache público. As duas versões são diferentes. (RN-10, RN-13)
- **CA-9** Dado que o armazenamento lança erro, não devolve o objeto ou não responde, então a imagem sai com 200 na versão tipográfica, e o log não tem nome, telefone nem chave do arquivo. (RN-11)
- **CA-10** Nome de 80 caracteres (com e sem espaços), com acentos, aspas, emoji ou só emoji: 200, sem texto fora da área (conferência visual) e nenhuma requisição externa. (RN-12)
- **CA-11** Slug histórico: a página responde 308 com a query preservada, e a imagem termina na do salão atual. Slug inexistente ou reservado: 404. (RN-13, RN-14)

**JSON-LD**
- **CA-12** Dado um perfil completo, então o JSON é válido e cada campo da RN-15 é igual ao exibido. Dado um salão só com nome, então existem apenas tipo, nome e URL (mais `@context`/`@id`), sem `null` nem texto vazio.
- **CA-13** Funcionamento não informado: propriedade ausente. Sete dias fechados: sete itens fechados. Dois intervalos no dia: dois itens. Fim às 24:00: `23:59`. O resultado é igual com `TZ=UTC` e `TZ=America/Sao_Paulo` e para um salão em `America/Manaus`. (RN-16)
- **CA-14** Sem avaliação visível, não há `aggregateRating`. Com avaliações, média e total são os da página. Retirar a única avaliação ou anonimizar a cliente remove a propriedade. Nenhum nome de cliente aparece no JSON-LD. (RN-17)
- **CA-15** Dada a descrição `</script><script>alert(1)</script>`, então nenhum script é criado e a leitura do JSON devolve o texto original. (RN-18)

**Sitemap, robots e indexação**
- **CA-16** O sitemap inclui salão em teste, ativo, em carência, cancelado com acesso vigente e sem assinatura, todos com serviço ofertável e e-mail confirmado. Exclui pendente, suspenso (manual ou assinatura), encerrado, cancelado vencido, sem serviço ofertável, sem e-mail confirmado e slugs históricos. Um teste compara a lista com `agendamentoDisponivel` em todos os estados. (RN-19)
- **CA-17** Os salões com agendamento indisponível do CA-16 respondem 200 com `noindex`. O salão que só não tem e-mail confirmado não tem `noindex`. Reativado, o salão volta ao sitemap e perde o `noindex`. (RN-4, RN-5)
- **CA-18** O número de consultas do sitemap é igual com 2 e com 200 salões, e o XML é válido. Com o banco fora, a resposta é 5xx. (RN-19)
- **CA-19** Aplicadas as regras do robots: bloqueados `/painel`, `/painel/agenda`, `/admin`, `/api/health`, `/dev/reserva`; liberados `/`, `/{slug}`, `/painel-da-beleza`, `/apice`, `/api/fotos/{id}` e a imagem de prévia. O arquivo não cita `convite`, `avaliar`, `confirmar-email` nem `redefinir-senha`. (RN-21)
- **CA-20** `/confirmar-email`, `/redefinir-senha`, `/convite/x` e `/{slug}/avaliar/x` têm `noindex`, e as duas primeiras mantêm `Referrer-Policy: strict-origin`. (RN-20)

**Painel**
- **CA-21** O link exibido é `APP_URL/{slugAtual}`. Copiar põe exatamente esse texto na área de transferência e anuncia o sucesso. Com a cópia negada, aparece a orientação para selecionar. (RN-22)
- **CA-22** Sem JavaScript, o link completo está visível, não há botão de copiar e os dois downloads funcionam. (RN-22, RN-23)
- **CA-23** PNG com no mínimo 1024×1024 e SVG que abre sozinho como arquivo, com os nomes da RN-23. Nos dois, a matriz corresponde ao link completo. Passo manual: a câmera do celular lê ambos e abre a página.
- **CA-24** Depois de trocar o endereço, link e QR mostram o novo, o texto da RN-24 está visível e o link do QR antigo chega à página atual por 308.
- **CA-25** Sem sessão, o QR não é entregue; profissional recebe acesso negado; o gestor do salão A só obtém o QR de A, mesmo enviando slug ou id de B. Gestor de salão suspenso consegue baixar. (RN-25)
- **CA-26** A seção funciona por teclado, sem violações do axe e sem rolagem horizontal em 375×812, inclusive com slug de 60 caracteres. Com agendamento indisponível, mostra o aviso da RN-26.

## 6. Casos limite

| Caso | Resultado |
|---|---|
| Salão suspenso | Página, prévia e JSON-LD continuam; `noindex`, fora do sitemap, título sem "Agende online" |
| Slug histórico | 308; nunca no sitemap, no canonical nem no QR novo |
| Cliente anonimizada ou avaliação retirada | Sai da nota (mesma leitura da página) |
| Foto removida ou reordenada | A próxima geração usa a primeira foto atual |
| Prévia antiga no WhatsApp ou Facebook | O cache é da rede social; o produto não o controla |
| Concorrência | Não se aplica: a demanda só faz leituras |
| Telefone não brasileiro | Não se aplica: o perfil já só grava E.164 brasileiro |

## 7. Dependências

- Base existente: D-017 (slug), D-020 (perfil), D-021 (fotos), D-026 (página), D-032 (avaliações), D-034 (QR) e D-038 (estado do salão). Nenhuma integração nova.
- Em produção, `APP_URL` precisa ser o endereço público com `https://`.

## 8. Impactos prováveis (para o arquiteto)

- **Web-designer: sim** (imagem de prévia e seção do painel).
- **DBA: consultar** sobre a leitura do sitemap entre todos os salões. Ela fica fora do escopo de um tenant e deve projetar só o slug. Sem migração prevista.
- **DevOps:** sem impacto previsto; conferir `APP_URL` em execução na imagem Docker (CA-1).
- **Fontes:** o repositório só tem WOFF2 (`src/app/_fontes/`). Confirmar na documentação do Next 16.4.6 se o gerador de imagem o aceita; pode ser preciso versionar outro formato das mesmas fontes OFL. As fotos são WebP: confirmar também esse formato. **Não verifiquei nenhum dos dois** (`node_modules` não está instalado).
- **QR:** `src/server/auth/admin/qr.ts` é o único arquivo autorizado pelo ESLint a importar `qrcode-generator`, e o SVG que ele gera não tem `xmlns`, necessário para abrir como arquivo. `sharp` só pode ser importado em `src/server/imagem`.
- **Metadados em robôs:** confirmar como o Next entrega as marcações a robôs de prévia (CA-6).
- **Testes existentes:** `src/server/reserva-publica/passos.test.ts:55` espera a recusa de 51 caracteres e muda com a RN-3.
- **Documentação:** README (efeito de `APP_URL`) e `CLAUDE.md`.

## 9. Dúvidas

Nenhuma bloqueante.

## 10. Suposições

Podem ser revistas pelo usuário. As cinco primeiras têm mais efeito para o negócio.

1. **Listagem automática (RN-19):** salões prontos entram no sitemap sem pedir autorização e sem opção de sair. O sitemap torna pública a lista de salões da plataforma.
2. **Critério de "pronto" (RN-19):** agendamento disponível, um serviço ofertável e e-mail do gestor confirmado. Não exige foto, descrição nem assinatura.
3. **`noindex` com agendamento indisponível (RN-4):** um salão suspenso pode sumir dos buscadores e levar algum tempo para voltar depois de regularizar.
4. **Sem rastreio no QR (RN-23):** não será possível saber quantas reservas vieram dele.
5. **Prévia sem preço, horário ou nota (RN-8)**, para não ficar desatualizada nas redes sociais.
6. Imagem 1200×630 com a primeira foto, ou tipográfica sem foto (RN-10), e cache de 1 hora (RN-13).
7. Textos e limites de título (70) e descrição (160) (RN-6, RN-7).
8. Tipo `BeautySalon` para todos, inclusive barbearias (RN-15).
9. WhatsApp não é usado como telefone; serviços, preços, equipe e avaliações individuais ficam fora do JSON-LD (RN-15, RN-17).
10. A nota no JSON-LD não garante estrelas no Google: a exibição é decisão do buscador.
11. Sem `lastmod` no sitemap (RN-19).
12. As correções do slug de 51 a 60 caracteres (RN-3) e do `noindex` em duas páginas com token (RN-20) entram nesta demanda, embora não tenham sido pedidas.
13. Aviso no painel quando a página não aceita reservas (RN-26).
