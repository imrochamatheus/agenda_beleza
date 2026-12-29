# Plim

SaaS multi-salão de agendamento para salões de beleza. A especificação da v1 está em [`PLAN.md`](PLAN.md).

Stack: Next.js + TypeScript, PostgreSQL 17, Prisma 7, Vitest e Playwright. Tudo roda localmente com adaptadores **simulados**, sem nenhuma credencial real.

## Índice

- [Guia de testes locais](docs/GUIA_TESTES_LOCAIS.md): ambiente, `.env`, roteiros manuais por perfil, simuladores e diagnóstico
- [Pré-requisitos](#pré-requisitos) e [Início rápido](#início-rápido-passo-a-passo)
- [Executar com Docker](#executar-com-docker) · [Desenvolvimento sem Docker para a app](#desenvolvimento-sem-docker-para-a-app)
- [Variáveis de ambiente](#variáveis-de-ambiente) · [Comandos](#comandos)
- [Testes](#testes) (banco de teste, escopo de salão, migrações)
- [Seed de demonstração](#seed-de-demonstração-e92) · [Super admin e TOTP](#super-admin-e-totp-e15)
- [CI](#ci)
- [Credenciais para os serviços reais](#credenciais-para-os-serviços-reais) · [Riscos](#riscos) · [O que não foi validado](#o-que-não-foi-validado)
- Funcionalidades por demanda (uma seção cada, na ordem em que foram entregues): login, cadastro, recuperação de senha, profissionais, serviços, jornada, bloqueios, configurações, perfil, fotos, clientes, agenda, reservas, avaliações, moderação, auditoria, painel do super admin, integrações, fila e worker, mensagens de WhatsApp, página pública, proteção, assinatura, somente leitura, interface e acessibilidade.

## Pré-requisitos

- **Node 24:** o `.nvmrc` é a fonte única da versão (`package.json#engines` exige `>=24.15.0 <25`). Com o [nvm](https://github.com/nvm-sh/nvm): `nvm install && nvm use`.
- **Docker** com Compose v2 (PostgreSQL 17, app e worker em containers; o PostgreSQL é necessário também para os testes).
- **npm** (vem com o Node). As versões das dependências são exatas (`.npmrc`): instale sempre com `npm ci`.
- Os comandos funcionam em caminhos com espaço e acento.

## Início rápido, passo a passo

```bash
nvm use                           # Node do .nvmrc
npm ci                            # instalação oficial (lock versionado)
npm run db:generate               # obrigatório depois de todo npm ci
cp .env.example .env              # valores de desenvolvimento, sem credenciais reais
docker compose up -d --wait       # postgres + app (aplica as migrações) + worker
docker compose exec -e SEED_PERMITIR_PRODUCAO=true app node dist/prisma/seed.js   # dois salões de demonstração
npm run superadmin:criar          # opcional: super admin (SUPERADMIN_EMAIL/SUPERADMIN_PASSWORD no .env; TOTP no primeiro login)
npm run test:coverage             # unidade + integração, gate de 90% de linhas
npx playwright install chromium   # uma vez por máquina
npm run test:e2e                  # build + Playwright (viewport de celular)
```

Portas ocupadas (a 3000 no host, por exemplo): `APP_PORT` (app no compose) e `E2E_PORT` (E2E) no `.env`; ver "Variáveis de ambiente".
Com `APP_PORT` diferente de 3000, ajuste também `APP_URL` (as ações com `Origin` e os links usam essa origem). Com a stack no ar, a porta do `npm run test:e2e` não pode ser a mesma da app.

## Executar com Docker

Pré-requisitos: Docker com Compose v2 e as portas **3000** (app, configurável por `APP_PORT`) e **5432** (PostgreSQL, `POSTGRES_PORT`) livres no host.

```bash
cp .env.example .env          # valores de desenvolvimento; funciona sem alterações
docker compose up -d --wait   # builda a imagem e espera postgres e app ficarem saudáveis
```

| Serviço | O que faz | Acesso |
|---|---|---|
| `postgres` | PostgreSQL 17; na primeira inicialização cria também a base de testes de `TEST_DATABASE_URL` | `localhost:5432` |
| `app` | Valida o ambiente (o log mostra o modo de cada adaptador), aplica as migrações (`prisma migrate deploy`) e sobe o Next.js | http://localhost:3000 e http://localhost:3000/api/health (porta `APP_PORT`) |
| `worker` | Processo separado (mesma imagem) que consome a fila de jobs (pg-boss, schema `pgboss`; ver "Fila de jobs e worker"): valida o ambiente, registra os modos dos adaptadores, instala/migra o schema `pgboss`, processa os jobs com novas tentativas e emite um heartbeat em JSON a cada 30 s. `docker compose stop worker` espera até 25 s pelos jobs em andamento (`stop_grace_period: 30s`) | `docker compose logs -f worker` |

App e worker rodam como usuário não root. Só a app aplica migrações.

- **Porta 5432 ocupada:** defina `POSTGRES_PORT` no `.env` (por exemplo, `5433`) e troque a porta também em `DATABASE_URL` e `TEST_DATABASE_URL`, porque o Node não interpola variáveis do `.env`. Dentro do compose, a app sempre usa `postgres:5432`.
- **Porta 3000 ocupada:** defina `APP_PORT` no `.env` (por exemplo, `3100`) e ajuste `APP_URL` para a mesma porta (`http://localhost:3100`). Dentro do container a app sempre escuta na 3000. `sh docker/smoke.sh` usa a `APP_PORT` do ambiente ou do `.env`.
- **Parar:** `docker compose down` (mantém os dados) ou `docker compose down -v` (apaga o volume do banco).
- **Logs:** `docker compose logs app`, `docker compose logs worker`.
- **Depois de mudar o código:** `docker compose up -d --build --wait` reconstrói a imagem (sem `--build`, o compose reaproveita a imagem `agenda-beleza:dev` já existente).
- **Smoke da imagem:** `sh docker/smoke.sh` faz esse `up --build --wait` e confere `/api/health` e os cabeçalhos das páginas com token; é o mesmo comando do job `docker` da CI. Não derruba nada ao terminar.
- **`next.config.ts` na imagem:** o estágio final não tem `src/`. O build compila o `next.config.ts` com esbuild num `next.config.mjs` autocontido (o que ele importa de `src/` entra no arquivo; pacotes ficam em `node_modules`), então imports novos no config não exigem mexer no `Dockerfile`.

A publicação em servidor (VPS) ainda não está definida: este compose é só para desenvolvimento e testes locais.

## Desenvolvimento sem Docker para a app

```bash
nvm use                       # Node 24 (.nvmrc)
npm ci
npm run db:generate           # obrigatório depois de todo npm ci (gera o cliente Prisma)
cp .env.example .env
docker compose up -d postgres
npm run dev                   # http://localhost:3000
npm run worker                # em outro terminal; Ctrl-C encerra (espera os jobs em andamento)
npm run fila:exemplo -- 3000  # em outro terminal: enfileira um job de exemplo de 3 s
```

## Variáveis de ambiente

Todas ficam no `.env` (copie de `.env.example`, que documenta cada uma). Variáveis já definidas no ambiente do processo prevalecem sobre o `.env`. Um teste automatizado (`tests/integration/integracoes/documentacao.test.ts`) exige que esta tabela e o `.env.example` tenham exatamente as mesmas variáveis. O `docker compose` lê o `.env` só para interpolar `POSTGRES_*` e `APP_PORT`; o `node --env-file` não interpola, por isso as URLs levam a porta por extenso. Duas variáveis de uso pontual não entram no `.env`: `SEED_PERMITIR_PRODUCAO=true` (só no comando do seed dentro do container) e `SMOKE_URL_BASE`/`SMOKE_WAIT_TIMEOUT` (`docker/smoke.sh`).

| Variável | Obrigatória quando | Padrão |
|---|---|---|
| `POSTGRES_USER` | compose | `agenda` |
| `POSTGRES_PASSWORD` | compose | `agenda_dev` (só desenvolvimento) |
| `POSTGRES_DB` | compose | `agenda_beleza` |
| `POSTGRES_PORT` | opcional (compose) | `5432` |
| `DATABASE_URL` | sempre (app, worker, migrações) | `postgresql://agenda:agenda_dev@localhost:5432/agenda_beleza` |
| `TEST_DATABASE_URL` | testes de integração e E2E | `…/agenda_beleza_test` (base administrativa; diferente de `DATABASE_URL`) |
| `APP_PORT` | opcional (compose, smoke) | `3000` |
| `E2E_PORT` | opcional (E2E) | `3000` |
| `APP_URL` | sempre; `https://` com `MP_ADAPTER=real` | `http://localhost:3000` |
| `VITRINE_COMPONENTES` | opcional; nunca `true` em produção | `false` |
| `QUEUE_RETRY_LIMIT` | opcional (worker) | `4` |
| `QUEUE_RETRY_DELAY_SECONDS` | opcional (worker) | `30` |
| `QUEUE_RETRY_BACKOFF` | opcional (worker) | `true` |
| `LEMBRETE_ANTECEDENCIA_HORAS` | opcional (worker) | `24` |
| `EMAIL_ADAPTER` | opcional | `simulado` |
| `WHATSAPP_ADAPTER` | opcional | `simulado` |
| `MP_ADAPTER` | opcional | `simulado` |
| `TURNSTILE_ADAPTER` | opcional | `simulado` |
| `STORAGE_ADAPTER` | opcional | `simulado` |
| `WHATSAPP_ACCESS_TOKEN` | `WHATSAPP_ADAPTER=real` | vazio (credencial) |
| `WHATSAPP_API_VERSION` | opcional com `WHATSAPP_ADAPTER=real` | `v25.0` |
| `WHATSAPP_PHONE_NUMBER_ID` | `WHATSAPP_ADAPTER=real` | vazio |
| `WHATSAPP_TEMPLATE_LEMBRETE` | `WHATSAPP_ADAPTER=real` | vazio |
| `WHATSAPP_TEMPLATE_IDIOMA` | opcional com `WHATSAPP_ADAPTER=real` | `pt_BR` |
| `SMTP_HOST` | `EMAIL_ADAPTER=real` | vazio |
| `SMTP_PORT` | opcional com `EMAIL_ADAPTER=real` | `587` (`465` com `SMTP_SECURE=true`) |
| `SMTP_USER` | opcional (par com `SMTP_PASSWORD`) | vazio |
| `SMTP_PASSWORD` | opcional (par com `SMTP_USER`) | vazio (credencial) |
| `SMTP_SECURE` | opcional com `EMAIL_ADAPTER=real` | `false` (STARTTLS) |
| `EMAIL_FROM` | `EMAIL_ADAPTER=real` | vazio |
| `MP_ACCESS_TOKEN` | `MP_ADAPTER=real` | vazio (credencial) |
| `MP_WEBHOOK_SECRET` | `MP_ADAPTER=real` | vazio (credencial) |
| `MP_PREAPPROVAL_PLAN_ID` | `MP_ADAPTER=real` | vazio |
| `TURNSTILE_SITE_KEY` | `TURNSTILE_ADAPTER=real` | vazio |
| `TURNSTILE_SECRET_KEY` | `TURNSTILE_ADAPTER=real` | vazio (credencial) |
| `ARMAZENAMENTO_DIR` | opcional com `STORAGE_ADAPTER=simulado` | `.armazenamento` |
| `S3_ENDPOINT` | `STORAGE_ADAPTER=real` | vazio |
| `S3_REGIAO` | `STORAGE_ADAPTER=real` | vazio |
| `S3_BUCKET` | `STORAGE_ADAPTER=real` | vazio |
| `S3_ACCESS_KEY_ID` | `STORAGE_ADAPTER=real` | vazio |
| `S3_SECRET_ACCESS_KEY` | `STORAGE_ADAPTER=real` | vazio (credencial) |
| `S3_URL_PUBLICA` | opcional com `STORAGE_ADAPTER=real` | vazio (fotos pela rota `/api/fotos/<id>`) |
| `S3_FORCE_PATH_STYLE` | opcional com `STORAGE_ADAPTER=real` | `true` |
| `TRUSTED_PROXY_HOPS` | opcional; informe o número de proxies em produção | `0` |
| `RATE_LIMIT_SEGREDO` | produção (`NODE_ENV=production`) | padrão de desenvolvimento fora da produção; 32+ caracteres |
| `AVALIACAO_SEGREDO` | produção (`NODE_ENV=production`) | padrão de desenvolvimento fora da produção; 32+ caracteres |
| `ADMIN_TOTP_CHAVE` | produção (`NODE_ENV=production`) | sem padrão fora do compose; 32 bytes em base64 ou hex (`openssl rand -base64 32`) |
| `SUPERADMIN_EMAIL` | `npm run superadmin:criar` | vazio |
| `SUPERADMIN_PASSWORD` | `npm run superadmin:criar` | vazio (12 a 1024 caracteres) |
| `PROTECAO_JANELA_SEGUNDOS` | opcional | `900` |
| `PROTECAO_LIMITE_IP_RESERVA` | opcional | `10` |
| `PROTECAO_LIMITE_IP_DISPONIBILIDADE` | opcional | `60` |
| `PROTECAO_LIMITE_IP_AVALIACAO` | opcional | `5` |
| `PROTECAO_LIMITE_IP_DENUNCIA` | opcional | `5` |
| `PROTECAO_LIMITE_NUMERO` | opcional | `5` |

Detalhes por serviço real: "Credenciais para os serviços reais". Credenciais reais nunca entram em arquivo versionado.

## Comandos

Referência completa (inclusive os laços de estabilidade e de fuso de cada demanda): `CLAUDE.md`, seção "Comandos e cobertura".

| Objetivo | Comando |
|---|---|
| Lint (qualquer aviso reprova) | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Build | `npm run build` (não precisa de `DATABASE_URL`) |
| Todos os testes (PostgreSQL no ar) | `npm test` |
| Só unidade / só integração | `npm run test:unit` / `npm run test:integration` |
| Teste único | `npx vitest run src/lib/site.test.ts -t "define a marca"` ou `npx vitest run --project integration tests/integration/tenant/isolamento.test.ts` |
| Cobertura (gate de 90% de linhas) | `npm run test:coverage` (relatório em `coverage/`) |
| E2E completo | `npm run test:e2e` (porta `E2E_PORT`) |
| E2E isolado | `npx playwright test e2e/smoke.spec.ts` (exige build e, para os specs com banco, a base `_e2e` preparada) |
| Migrações | `npm run db:migrate:deploy` (no Docker só a app as aplica, ao iniciar) |
| Seed de demonstração | `npm run db:seed` (ver "Seed de demonstração") |
| Super admin | `npm run superadmin:criar` (ver "Super admin e TOTP") |
| Worker local | `npm run worker` |
| Smoke da imagem | `sh docker/smoke.sh` |

Concorrência e estabilidade: cada demanda tem um laço de 10 repetições (`for i in $(seq 10); do npx vitest run --project integration <arquivo> || break; done`); os arquivos estão no `CLAUDE.md` e nas seções de cada funcionalidade. Os testes de fuso rodam com `TZ=UTC` e `TZ=America/Sao_Paulo`.

## Testes

Os testes de integração rodam contra um PostgreSQL **real** (sem mocks de banco).

```bash
docker compose up -d postgres  # cria agenda_beleza_test na primeira subida
npm ci
npm run db:generate
npm test                       # unidade + integração
npm run test:coverage          # o mesmo, com o gate de 90% de linhas (relatório em coverage/)
npm run test:e2e               # build + base `_e2e` com seed + Playwright (viewport de celular); porta `E2E_PORT` (padrão 3000) livre
npx playwright test e2e/a11y-base.spec.ts  # só o E2E de acessibilidade (exige build prévio)
npx playwright test e2e/entrar.spec.ts     # só o E2E de /entrar e do proxy (exige build prévio; sem banco)
npx playwright test e2e/recuperar-senha.spec.ts  # só o E2E da recuperação de senha (exige build prévio; sem banco)
npx playwright test e2e/fotos.spec.ts e2e/fotos-sem-js.spec.ts  # só o E2E das fotos do salão (exige build prévio; sem banco)
npx playwright test e2e/reserva-publica.spec.ts e2e/reserva-publica-sem-js.spec.ts  # só o E2E da página pública de reserva (`/dev/reserva`; exige build prévio; sem banco)
```

- Os testes de integração usam **somente** `TEST_DATABASE_URL`, nunca `DATABASE_URL`, e recusam rodar se as duas forem iguais. Sem `TEST_DATABASE_URL`, eles falham com uma mensagem que nomeia a variável.
- **Volume antigo sem a base de testes** (criado antes do script de initdb): `docker compose exec postgres createdb -U agenda agenda_beleza_test`.
- **Volume parcialmente inicializado:** se o `TEST_DATABASE_URL` tiver um nome de base inválido (fora de `[a-z0-9_]`, com mais de 63 caracteres (o harness de testes exige até 46), igual a `POSTGRES_DB` ou a `postgres`, `template0` ou `template1`), a primeira subida do `postgres` falha com `exited (1)`, e o log diz o motivo. Nos `up` seguintes, o initdb não roda de novo, e o banco sobe **sem** a base de testes. Corrija a variável e rode `docker compose down -v` antes de subir de novo (ou crie a base com o `createdb` acima).
- Navegador do E2E (uma vez por máquina): `npx playwright install chromium` (`--with-deps` só se o Chromium não abrir; instala bibliotecas do sistema e exige sudo).
- **Porta do E2E:** `E2E_PORT` (padrão 3000) define a porta do servidor `next start` do Playwright, o `baseURL` e o `APP_URL` dele. Com a 3000 ocupada: `E2E_PORT=3110 npm run test:e2e`. `reuseExistingServer` é `false`: um servidor já rodando na porta escolhida faz o teste falhar em vez de ser reaproveitado.
- **E2E com banco (D-036):** `npm run test:e2e` faz `next build` e `build:node`, roda `node dist/e2e/preparar-banco.js` (recria a base descartável `<TEST_DATABASE_URL>_e2e`, aplica as migrações, roda o seed e um complemento só do E2E: oito salões de reserva isolados e um salão suspenso; fotos em `.armazenamento-e2e/`) e então o Playwright, com `retries: 0` e `reuseExistingServer: false`. Precisa de `TEST_DATABASE_URL` (ou `E2E_DATABASE_URL`) e do PostgreSQL no ar (`docker compose up -d postgres`). **`npx playwright test` isolado exige a base já preparada**: rode antes `npm run build:node && node --env-file-if-exists=.env dist/e2e/preparar-banco.js` (e `npm run build`). Os specs `e2e/publico-*.spec.ts` percorrem a página pública real (`/studio-aurora`, `/e2e-reservas-N`, `/e2e-suspenso`); os demais continuam em `/dev/*`.

### Banco de teste: template por execução e uma base por worker

O harness fica em `tests/support/` (`global-setup.ts`, `setup-arquivo.ts`, `db.ts`, `banco.ts`). A base de `TEST_DATABASE_URL` passa a ser só **administrativa**: o harness se conecta a ela para criar e apagar bases, mas não lê, grava, migra nem apaga nada dentro dela. A base de `DATABASE_URL` nunca é tocada.

1. **Uma vez por execução** (`globalSetup` do projeto `integration`): a guarda valida `TEST_DATABASE_URL` antes de qualquer conexão. Em seguida, apaga bases órfãs de execuções antigas e cria o template `<base>_r<exec>_tpl` a partir de `template0` (UTF-8). Depois aplica `prisma migrate deploy` nele e roda os **inicializadores de schema** (`INICIALIZADORES` em `tests/support/db.ts`): o schema de prova e o `pgboss`, instalado pelo `start()`/`stop()` do pg-boss com as mesmas opções do worker (papel `instalador`), sem filas. Por fim, confere que nenhuma sessão ficou aberta no template e o fecha para conexões (`ALLOW_CONNECTIONS false`).
2. **No início de cada arquivo de teste** (`setupFiles`): a base do worker `<base>_r<exec>_w<VITEST_POOL_ID>` é recriada a partir do template (`DROP DATABASE … WITH (FORCE)` + `CREATE DATABASE … TEMPLATE`). O `DATABASE_URL` do processo de teste passa a apontar para ela, e o pool do Prisma vai para 16 conexões. Cada arquivo começa com a base vazia e migrada. Não há `TRUNCATE` nem transação com rollback, então os testes de concorrência fazem `COMMIT` de verdade.
3. **No fim da execução**: o teardown apaga todas as bases da execução.

- **Execuções simultâneas** (dois terminais, o laço do tester enquanto você trabalha) são permitidas: cada execução tem nomes próprios (`exec` = instante + 2 caracteres aleatórios).
- **Até 4 workers** no projeto `integration` (`maxWorkers: 4` em `vitest.config.ts`).
- **Privilégio:** o papel de `TEST_DATABASE_URL` precisa de `CREATEDB`, e não de superusuário. No compose, o `POSTGRES_USER` já é superusuário. Na CI (job `testes`), o papel é o `POSTGRES_USER` do service `postgres` (`agenda`, superusuário). O service cria só a base de `DATABASE_URL` (`POSTGRES_DB=agenda_beleza`), e um passo cria a base de `TEST_DATABASE_URL` com `createdb` dentro do container do service (`docker exec <service> createdb -U agenda agenda_beleza_test`), porque o initdb do compose não roda lá.
- **Nome da base de teste:** no máximo **46 caracteres** em `[a-z0-9_]`, porque os sufixos `_r<10>_w999` precisam caber nos 63 do PostgreSQL. Um nome maior é recusado com uma mensagem que nomeia `TEST_DATABASE_URL`. O initdb do compose aceita até 63 caracteres, mas o harness exige até 46.
- **Orçamento de conexões:** cada execução usa até `maxWorkers × (POOL_MAX_TESTES + 2)` = 4 × 18 = 72 conexões (os arquivos de fila usam ≈ 11 por worker do Vitest: worker em teste 4, cliente 2, boss de inspeção 2, admin e Prisma). Mantenha `execuções × maxWorkers × (POOL_MAX_TESTES + 2) + compose (≈ 7 com o worker no ar) + psql/IDE (≈ 5) ≤ max_connections − superuser_reserved_connections` (100 − 3 = 97 no compose). Uma execução cabe (≈ 84). **Duas execuções simultâneas exigem `docker compose stop app worker`**: com o worker do compose no ar (4 conexões contínuas), os picos somados passam do limite. Se aparecer `53300 too many clients already`, pare app e worker durante o teste. Nos testes, um arquivo não satura o pool do Prisma e um `pg.Pool` ao mesmo tempo, e `criarPoolPg()` usa 12 conexões por padrão.
- **Sessão de superusuário aberta numa base de worker:** quando o papel de teste **não** é superusuário (por exemplo, um papel só com `CREATEDB`), um `psql` de superusuário conectado a uma base `…_w<N>` faz o `DROP … WITH (FORCE)` do reset falhar (`42501`). Feche essas sessões antes de rodar. No compose e na CI o papel é superusuário, e esse caso não ocorre.
- **Depuração:** os dados de um arquivo ficam na base `…_w<N>` só enquanto a execução dura, porque o teardown apaga tudo no final. Para inspecionar, rode o arquivo isolado e pause dentro do teste (ou consulte a base durante a execução). Uma execução interrompida deixa bases órfãs, que a varredura da próxima execução apaga quando tiverem **mais de 6 h**. Por isso, uma depuração parada por mais de 6 h pode perder a base para a varredura de outra execução. Limpeza manual: `psql "$TEST_DATABASE_URL" -Atc "SELECT datname FROM pg_database WHERE datname ~ '^agenda_beleza_test_r[0-9a-z]{10}_(tpl|w[0-9]{1,3})$'"` e, para cada nome, `DROP DATABASE IF EXISTS "<nome>" WITH (FORCE)`.
- **Teste único:** `npx vitest run --project integration tests/integration/db/reserva-exclusion.test.ts`. O template é criado e a base do worker é recriada do mesmo jeito.
- **Concorrência (CA-6 da D-005):** `for i in $(seq 10); do npx vitest run --project integration tests/integration/concorrencia --maxWorkers=2 --silent=false || break; done`. Com `--silent=false`, cada arquivo imprime `[CA-6] arquivo=… VITEST_POOL_ID=… base=…`.
- **Fila e worker (D-008):** os testes de `tests/integration/fila/` e `tests/integration/worker/` usam o pg-boss real na base do worker do Vitest, com atraso de retry de 1 s e busca a cada 0,5 s; o do CA-4 (`sigterm.test.ts`) empacota `src/worker/main.ts` com os argumentos do `build:node` em `node_modules/.cache/agenda-beleza/` e manda SIGTERM a um processo filho. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/worker/retry.test.ts tests/integration/worker/sigterm.test.ts || break; done`.

- **Assinatura (D-037):** a máquina de estados é `src/domain/assinatura/` (pura, relógio injetado) e o único ponto de mudança de estado é `aplicarEventoAssinatura` (`src/server/assinatura/`); o job `assinatura-prazos` (cron de 5 min, worker) chama o mesmo ponto com o evento `prazo` (teste vencido sem pagamento → carência de 3 dias → suspensa; cancelada vencida → encerrada), uma transação por assinatura. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/assinatura/concorrencia.test.ts tests/integration/assinatura/idempotencia.test.ts || break; done`. Fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/domain/assinatura || break; done`.
- **Fábricas e sessão nos testes:** `tests/support/factories.ts` cria salões completos pelo Prisma (`criarSalaoCompleto`, `criarDoisSaloes`), e `tests/support/auth.ts` cria sessões reais (`credencialDoGestor`, `credencialDoProfissional`, `criarSuperAdmin`, `criarSessao`).

### Escopo de salão no servidor

- **Repositórios** (`src/server/repos/`): só eles importam o cliente Prisma. Toda operação de tenant recebe um `TenantContext` ou `SistemaContext` como primeiro argumento e filtra por `salao_id` na própria consulta. Um recurso de outro salão, inexistente ou com ID malformado gera a mesma resposta: `NaoEncontrado` (404). As leituras públicas (`repos/publico.ts`) resolvem o salão pelo slug e expõem só serviços e profissionais ativos.
- **Lint:** a regra `no-restricted-imports` proíbe importar `@/generated/prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg` e `src/server/repos/db` fora de `src/server/repos/**`, `src/worker/**`, `prisma/seed.ts`, `tests/**` e `*.test.ts(x)`. `import type` continua permitido. O `pg-boss` só pode ser importado em `src/server/queue/**`, `src/worker/**` e nos testes (inclusive `import type`); o resto da app enfileira pelo cliente de `src/server/queue/client.ts`.
- **Ações autenticadas:** são criadas com `defineAcao({ papeis, capacidade }, handler)` (`src/server/tenant/define-acao.ts`). O wrapper resolve a sessão do cookie `ab_sessao` (401), confere o papel (403), consulta a política de operação com a capacidade (403) e só então chama `handler(ctx, input)`. O `salaoId` vem **só** da sessão. A capacidade é obrigatória: `leitura`, `configurar`, `agendar`, `cancelar`, `assinatura` ou `lgpd`. Server Components usam `exigirContexto()` (`src/server/tenant/next.ts`).
- **Convenção `*.acao.ts`:** um arquivo `'use server'` em que **toda** exportação é `export const x = defineAcao(...)`. Tipos e constantes ficam em outro arquivo. O teste `tests/integration/tenant/registro.test.ts` carrega `src/**/*.acao.ts` e falha se alguma exportação não passar por `defineAcao` com capacidade válida.

### Migrações

- **`prisma db push` é proibido:** ele altera o banco sem migração e cria drift com o histórico. Também não use `prisma migrate reset` contra a base de desenvolvimento por engano: ele lê `DATABASE_URL`.
- **Como criar migrações:**
  1. Mude `prisma/schema.prisma` e gere a migração pelo Prisma (`npx prisma migrate dev --name <nome>` contra a base de desenvolvimento). Não edite à mão o SQL gerado.
  2. O que o Prisma não expressa (exclusion constraints, CHECKs, índices parciais, triggers) vai em **migração SQL própria**, criada com `npx prisma migrate dev --create-only --name <nome>` e escrita à mão, com o SQL inverso em comentário.
  3. **Migrações são congeladas depois do merge:** nunca edite uma migração já aplicada. Mudanças futuras criam migração nova.
  4. O teste `tests/integration/db/drift.test.ts` confere que o Prisma não acusa drift e que cada objeto de SQL bruto existe no catálogo pelo nome.
- **`20261127000000_reserva_item_autonomo` (D-050):** move profissional, horário, status e encaixe da reserva para cada item e troca a exclusion `reserva_sem_sobreposicao` por `reserva_item_sem_sobreposicao`. Antes de qualquer DDL, uma guarda aborta (SQLSTATE 23514, com as contagens) se houver reserva sem itens, fim diferente do início mais a soma das durações, serviço repetido na mesma reserva ou item com mais de 1440 min. Toma `ACCESS EXCLUSIVE` em `reserva`, `reserva_item` e `mensagem` (cerca de 8 s para 60 mil reservas): rode com app e worker parados (`docker compose stop app worker`; a app aplica a migração ao subir). Se falhar, corrija os dados e rode `npx prisma migrate resolve --rolled-back 20261127000000_reserva_item_autonomo`. A reversão é manual, no cabeçalho do arquivo (entre `-- REVERSAO-INICIO` e `-- REVERSAO-FIM`); fora de base local ou de teste, só com autorização explícita.
- Outros gates: `npm run lint`, `npm run typecheck`, `npm run build`.

## Seed de demonstração (E9.2)

Dois salões fictícios completos, para conhecer o sistema sem cadastrar nada. **Nunca use em produção:** as credenciais abaixo são públicas e o CLI recusa `NODE_ENV=production` sem `SEED_PERMITIR_PRODUCAO=true`.

```bash
npm run db:seed                                   # build:node + node dist/prisma/seed.js (usa DATABASE_URL; a base precisa estar migrada)
docker compose exec -e SEED_PERMITIR_PRODUCAO=true app node dist/prisma/seed.js  # no Docker, com a stack no ar
```

No container a app roda com `NODE_ENV=production`, por isso o comando acima passa a flag `SEED_PERMITIR_PRODUCAO=true` (só no compose local de demonstração; **nunca** em um ambiente real). Sem a flag o seed recusa e não grava nada.

- **Idempotente:** ids fixos e `INSERT … ON CONFLICT DO NOTHING`; um salão já existente é pulado por inteiro e nada é apagado nem alterado. Reservas, bloqueios e avaliações usam datas relativas à **primeira** execução (em demonstração longa a agenda futura pode esgotar: use uma base nova).
- **Salão A, Studio Aurora** (`/studio-aurora`, `America/Sao_Paulo`, assinatura em teste): gestora que também atende, um profissional com login e uma terceira profissional; 5 serviços com vínculos parciais; jornadas com pausa; funcionamento semanal; bloqueios; clientes fictícias (uma anonimizada); reservas passadas e futuras em todos os status (inclusive, desde a D-050, uma futura com Escova, Hidratação e Manicure, cada uma com um profissional, e uma passada com um serviço concluído e outro cancelado); 3 fotos e 3 avaliações publicadas.
- **Salão B, Ateliê Bromélia** (`/atelie-bromelia`, `America/Manaus`, grade de 30 min, assinatura ativa): o gestor não atende; 3 serviços, 2 profissionais, 2 fotos e 3 avaliações.
- **Fotos:** geradas por código (gradientes nas cores do tema, convertidas em WebP pelo mesmo processamento do envio) e gravadas pelo adaptador de armazenamento; nenhuma imagem de terceiros.
- **Super admin:** `SUPERADMIN_EMAIL`/`SUPERADMIN_PASSWORD` do ambiente, ou o par de demonstração. O seed **não** cadastra o TOTP: o primeiro login em `/admin/entrar` faz o cadastro.

| Quem | E-mail | Senha |
|---|---|---|
| Gestora do salão A | `helena@aurora.example` | `Demo@12345` |
| Profissional do salão A | `marcos@aurora.example` | `Demo@12345` |
| Gestor do salão B | `rafael@bromelia.example` | `Demo@12345` |
| Super admin (se o ambiente não definir outro) | `admin@agendabeleza.example` | `Admin@Demo12345` |

Os e-mails usam o domínio reservado `.example`; nenhum telefone ou pessoa é real. Os testes de integração do seed estão em `tests/integration/seed/`.

## Entrar no painel (login e sessão)

- **Fluxo:** a equipe (gestor e profissional) entra em `/entrar` com e-mail e senha e vai para `/painel` (ou para o caminho de `?proximo=`, aceito só se for `/painel` ou estiver abaixo dele). "Sair", no cabeçalho do painel, é um formulário POST (ação de servidor) que revoga a sessão, apaga o cookie e volta para `/entrar`. O super admin **não** entra por `/entrar` (recebe a mensagem genérica); o login dele, com TOTP, é `/admin/entrar` (E1.5).
- **Mensagens:** e-mail inexistente, senha errada e super admin recebem a mesma resposta, "E-mail ou senha incorretos.", com o mesmo custo de verificação (argon2id contra um hash fictício quando o e-mail não existe). Só depois da senha correta aparecem "Confirme seu e-mail antes de entrar." (e-mail não confirmado) e "Seu acesso está desativado. Fale com a gestão do salão." (profissional desativado ou sem perfil).
- **Sessão:** guardada na tabela `sessao` (só o SHA-256 do token; o token vai no cookie `ab_sessao`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` de 30 dias). Ela expira após **7 dias sem uso**, é renovada no uso (no máximo uma escrita por hora) e tem **teto de 30 dias** desde o login. Logout, `revogarSessoesDoUsuario` (redefinição de senha, desativação) e profissional desativado invalidam a sessão no servidor.
- **Limite de tentativas:** 10 falhas por e-mail numa janela fixa de 15 minutos (tabela `rate_limit_janela`, chave com o SHA-256 do e-mail). A 11ª tentativa recebe "Muitas tentativas. Aguarde alguns minutos e tente de novo.", mesmo com a senha certa ou com e-mail inexistente. Sucesso não conta como falha.
- **`Secure` só em produção:** o cookie sai com `Secure` quando `NODE_ENV=production` (inclusive `next start` e a imagem Docker). Chromium e Firefox aceitam cookie `Secure` em `http://localhost` e `http://127.0.0.1`; o **Safari não**. Para entrar pelo Safari sem HTTPS, use `npm run dev`.
- **Usuário de exemplo:** rode o seed de demonstração (seção "Seed de demonstração", logo abaixo) e entre com as credenciais de lá, ou crie um gestor pelo cadastro (seção seguinte). Os testes criam usuários pelas fábricas (`tests/support/factories.ts`, senha `SENHA_DE_TESTE`) e fazem login real por `entrarDeVerdade` (`tests/support/auth.ts`).
- **Atrás de proxy reverso:** as ações de servidor do Next recusam POST cujo `Origin` não bate com o `Host`. Se a implantação reescrever o `Host`, configure `experimental.serverActions.allowedOrigins` no `next.config.ts` (ajuste de implantação, E9.x).
- **Permissões:** a matriz por papel fica em `src/server/auth/permissoes.ts` (`pode`, `exigirPermissao`, `filtroDeProfissional`). Páginas do painel usam `exigirAcessoAoPainel(caminho)` (`src/server/auth/pagina.ts`): sem sessão, redireciona para `/entrar?proximo=…`; sessão sem permissão mostra "Acesso negado". O `src/proxy.ts` só confere a presença do cookie em `/painel/**` (não autoriza nada).
- **Nenhuma credencial externa nova:** o hash de senha usa `@node-rs/argon2` (binário pré-compilado, sem script de instalação).

## Cadastro do salão e confirmação de e-mail

- **Fluxo:** em `/cadastro` (link "Criar conta do salão" em `/entrar`) a pessoa informa o próprio nome, e-mail, senha (mínimo de 8 caracteres) e o nome do salão. Numa única transação são criados o salão (fuso `America/Sao_Paulo`, grade de 15 min, antecedência de 2 h, janela de 60 dias, intervalo de 0 min), o slug público, o usuário **gestor ainda não confirmado** e um token de confirmação; depois do commit sai um e-mail com o link `APP_URL/confirmar-email?token=…`. O cadastro não cria sessão, assinatura nem perfil de profissional.
- **Confirmação:** abrir o link confirma o e-mail. O link vale **24 horas** e é de **uso único** (o banco guarda só o SHA-256 do token). Reaberto, mostra "Este link já foi utilizado" com o link para entrar; vencido ou substituído por um mais recente, oferece o reenvio. Depois de confirmar, o gestor entra em `/entrar` e vai para `/painel` (sem login automático).
- **Reenvio:** `/confirmar-email` sem `token` mostra o formulário "Reenviar link de confirmação"; a tela de link vencido reenvia pelo próprio token (POST); e o login de um gestor não confirmado, **com a senha correta**, mostra o botão "Reenviar link de confirmação". O reenvio invalida os links anteriores e responde sempre a mesma mensagem ("Se houver um cadastro aguardando confirmação para este e-mail, enviamos um novo link…"), sem revelar se o e-mail existe. Limite: **3 pedidos por e-mail a cada 15 minutos** (janela fixa em UTC, tabela `rate_limit_janela`); o 4º recebe "Muitas solicitações. Aguarde alguns minutos e tente de novo.".
- **E-mail já cadastrado:** o cadastro é recusado com "Este e-mail já está cadastrado. Entre ou, se ainda não confirmou o e-mail, peça um novo link." (vale para qualquer papel). O duplo envio do formulário cria um único salão.
- **Slug:** derivado do nome do salão (minúsculas, sem acentos, cada sequência fora de `[a-z0-9]` vira `-`, até 50 caracteres; nome sem nenhum caractere aproveitável vira `salao`). Em colisão com qualquer slug existente (atual ou histórico), recebe `-2`, `-3`… Os primeiros segmentos das rotas da aplicação (`SEGMENTOS_RESERVADOS` em `src/config/navegacao.ts`: `painel`, `admin`, `entrar`, `api`, `cadastro`, `confirmar-email`…) contam como colisão: "Painel" vira `painel-2`.
- **Falha no envio:** se o adaptador de e-mail falhar, o cadastro continua gravado e a tela avisa "Não conseguimos enviar o e-mail agora. Use 'Reenviar link' em alguns minutos.".
- **Ler o link no modo simulado** (`EMAIL_ADAPTER=simulado`): o texto do e-mail fica em `email_log`. Com o Docker: `docker compose exec postgres psql -U agenda agenda_beleza -c "select corpo from email_log order by criado_em desc limit 1"`. Copie a URL do corpo e abra no navegador.
- **Produção:** `APP_URL` precisa ser a URL pública da aplicação, porque é ela que monta o link do e-mail (o cabeçalho `Host` da requisição nunca é usado). Nenhuma credencial nova: o envio real usa o SMTP já descrito em "Credenciais para os serviços reais".

## Recuperação de senha

- **Fluxo:** em `/recuperar-senha` (link "Esqueci minha senha" em `/entrar`) a pessoa informa o e-mail e recebe um link `APP_URL/redefinir-senha?token=…`. Abrir o link só **verifica** o token (não o consome: scanners de e-mail e pré-carregamento não o queimam) e mostra o formulário "Definir nova senha" (mínimo de 8 caracteres, sem campo de confirmação). Ao salvar, a tela mostra "Senha alterada" e o link para `/entrar` (sem login automático). Funciona com e sem JavaScript.
- **Quem pode:** gestor (com o e-mail confirmado ou não) e profissional com perfil ativo. Super admin, profissional desativado ou sem perfil e e-mail inexistente recebem a mesma resposta e nada é gravado nem enviado.
- **Resposta uniforme:** a tela sempre diz "Se houver uma conta com este e-mail, enviamos um link para redefinir a senha. Ele vale por 1 hora.", inclusive quando o envio falha (a falha só vai para o log). **Envio depois da resposta:** a busca do usuário, a gravação do token e o envio do e-mail rodam em `after()` (Next), depois que a resposta sai; o tempo de resposta não depende de o e-mail existir. `next start` (e a imagem Docker) executa os `after()` pendentes ao receber SIGTERM.
- **Link:** vale **1 hora** e é de **uso único** (o banco guarda só o SHA-256 do token). Um novo pedido invalida os links anteriores. Link usado, vencido, substituído, malformado ou de quem deixou de poder recuperar mostra uma única mensagem: "Este link de redefinição é inválido, expirou ou já foi usado. Peça um novo link.". A página envia `Referrer-Policy: strict-origin` (cabeçalho HTTP em `next.config.ts`), para o token não vazar no `Referer`.
- **Ao redefinir:** **todas as sessões** do usuário são encerradas (inclusive a do navegador em uso); um login com a senha antiga em andamento no mesmo instante não gera sessão válida. O link também **confirma o e-mail** de um gestor ainda não confirmado (invalidando os links de confirmação pendentes) e zera as falhas de login da janela atual, então quem se bloqueou com 10 tentativas entra logo com a nova senha.
- **Limite:** **3 pedidos por e-mail a cada 15 minutos** (janela fixa em UTC, tabela `rate_limit_janela`, chave `recuperacao-senha:` + SHA-256 do e-mail, independente do login e do reenvio de confirmação), contando também e-mails inexistentes. O 4º recebe "Muitas solicitações. Aguarde alguns minutos e tente de novo.".
- **Ler o link no modo simulado** (`EMAIL_ADAPTER=simulado`): o mesmo comando do cadastro (`select corpo from email_log …`); o assunto é "Redefinição de senha no Plim". O e-mail aparece em `email_log` logo depois da resposta da tela (não antes dela).
- **Produção:** `APP_URL` monta o link (como no cadastro). Nenhuma variável nem credencial nova.

## Profissionais

- **Onde:** `/painel/profissionais` (lista), `/painel/profissionais/novo` (cadastro) e `/painel/profissionais/<id>` (edição, desativação e reativação). Só o **gestor** gerencia profissionais: o profissional vê "Acesso negado" e recebe 403 nas ações; sem sessão, a página leva a `/entrar`. A lista traz apenas o salão da sessão (ativos primeiro, por nome), com o estado ("Ativo"/"Inativo") e o acesso ("Você", "Com acesso", "Sem acesso").
- **Cadastro e edição:** nome obrigatório (de 2 a 100 caracteres, espaços extras removidos) e e-mail opcional (gravado em minúsculas; guardado para o convite). Nomes repetidos são permitidos. Quem já tem acesso ao painel (convite aceito ou o próprio gestor) tem o e-mail como **somente leitura**: o servidor recusa a troca, e o e-mail de login nunca muda por esta tela.
- **Desativar** (com confirmação): o profissional nunca é apagado. Ele sai da página pública e da escolha de profissional, e reservas, jornadas, bloqueios e vínculos com serviços continuam apontando para ele. A desativação é **recusada** se houver reserva **confirmada** que ainda não terminou (inclusive em andamento); a tela lista essas reservas (data e hora no fuso do salão, serviços e cliente, ou "cliente removida"). Remarque ou cancele antes. Na mesma transação, as **sessões** do usuário profissional vinculado são revogadas (ele perde o acesso na próxima requisição e o login responde "Seu acesso está desativado. Fale com a gestão do salão.") e os **convites pendentes** são invalidados. Desativar o próprio perfil do gestor não encerra as sessões do gestor.
- **Reativar:** volta à lista de ativos e à página pública; sessões e convites antigos não voltam (o profissional entra de novo com a senha).
- **"Eu também atendo":** o gestor sem perfil ativo vê essa ação na lista. Ela cria o perfil de profissional vinculado a ele (sem convite, com o nome do usuário) ou reativa o existente; há no máximo um perfil por gestor, mesmo com cliques simultâneos.
- **Convite:** ver a seção "Convite de profissional" logo abaixo.
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/profissionais/concorrencia.test.ts || break; done`.

## Convite de profissional

Entrega da D-039 (E1.4). Migração `20261125000000_convite_pendente_unico` (índice único parcial `convite_pendente_por_profissional_uniq`; parecer em `docs/demandas/D-039/dba.md`).

- **Enviar:** em `/painel/profissionais/<id>` (seção "Acesso ao painel", só o **gestor**), "Enviar convite" ou "Reenviar convite" para o e-mail do perfil (sem e-mail, profissional inativo ou com acesso: a tela explica e não oferece o botão). A lista mostra "Sem acesso (convite pendente)" ou "(convite expirado)". O convite vale **7 dias**, é de uso único e **reenviar invalida o anterior**; no máximo **3 envios por profissional a cada 15 minutos** (janela fixa em UTC, `rate_limit_janela`, chave `convite:` + SHA-256 do id). O e-mail só é recusado ("já está em uso") se já existir usuário com ele, em qualquer salão, com a mesma mensagem para todos. Trocar o e-mail do perfil invalida os convites pendentes; desativar o profissional também. Se o envio do e-mail falhar, o convite existe e a tela avisa para usar "Reenviar".
- **Aceitar:** o link `APP_URL/convite/<token>` abre `/convite/<token>` (sem JavaScript também). O `GET` só **verifica** (não consome nem grava) e mostra "Ativar o seu acesso"; ao definir a senha (8 a 1024 caracteres), o servidor cria o usuário `profissional` do salão do convite com e-mail confirmado e o vincula ao perfil, tudo numa transação. **Não há login automático**: a tela mostra "Senha definida" com o link para `/entrar`. Link inválido, expirado, usado ou substituído: uma única mensagem. O aceite vale mesmo com o salão suspenso. O token (32 bytes) só existe no link; o banco guarda o SHA-256. A rota envia `Referrer-Policy: strict-origin`, `Cache-Control: no-store` e `X-Robots-Tag: noindex`.
- **Ler o link no modo simulado** (`EMAIL_ADAPTER=simulado`): `select corpo from email_log where assunto = 'Seu convite para o Plim' order by criado_em desc limit 1;` (o link usa `APP_URL`).
- **Produção:** nenhuma variável nem credencial nova (`APP_URL` e o e-mail transacional já documentados).
- **Testes:** `npx vitest run --project integration tests/integration/convites`; estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/convites/concorrencia.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/auth/convite.test.ts tests/integration/convites || break; done`; E2E sem banco (`/dev/convite`, `/convite/<token malformado>`): `npx playwright test e2e/convite.spec.ts e2e/convite-sem-js.spec.ts`.

## Serviços

- **Onde:** `/painel/servicos` (lista), `/painel/servicos/novo` (cadastro) e `/painel/servicos/<id>` (edição dos dados e dos profissionais, desativação e reativação). Só o **gestor** gerencia serviços: o profissional vê "Acesso negado" e recebe 403 nas ações; sem sessão, a página leva a `/entrar`. A lista traz apenas o salão da sessão (ativos primeiro, por nome), com preço, duração, situação ("Ativo"/"Inativo") e a quantidade de profissionais **ativos** que executam cada serviço.
- **Campos:** nome (de 2 a 100 caracteres; nomes repetidos são permitidos), **preço** em reais no formato brasileiro, de `0,00` a `99.999,99` (aceita `80`, `80,5`, `80,00`, `1.234,56` e o prefixo `R$`; recusa ponto decimal como `80.00`, mais de duas casas e valores negativos), gravado em centavos inteiros, e **duração** em minutos, múltipla de 5, de 5 a 720. Toda validação é feita no servidor.
- **Profissionais que executam:** no próprio formulário (cadastro e edição), uma caixa por profissional **ativo** do salão. Só profissionais ativos do salão da sessão podem ser vinculados. Profissionais inativos que já tinham vínculo aparecem como "Inativo, vínculo mantido": o vínculo é preservado e volta a valer se o profissional for reativado. Não há preço nem duração por profissional.
- **Página pública:** um serviço só é ofertado se estiver ativo **e** tiver ao menos um profissional ativo vinculado (`listarServicosPublicos`, a única leitura de serviços ofertáveis para a disponibilidade e a página pública). A lista e a edição avisam "Não aparece na página pública: nenhum profissional ativo executa este serviço." quando falta profissional.
- **Desativar e reativar** (um botão, sem confirmação; funciona sem JavaScript): o serviço nunca é apagado. Desativar o tira da página pública e de novas reservas; reservas já feitas, com o preço e a duração da época (snapshot), e os vínculos não mudam. Alterar preço ou duração também não altera reservas existentes.
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/servicos/concorrencia.test.ts || break; done`.

## Jornada

- **Onde:** `/painel/profissionais/<id>/jornada`, pelo link "Ver e editar a jornada" na página do profissional. Só o **gestor** edita, a jornada de qualquer profissional do salão (inclusive a do próprio perfil e a de um profissional inativo, que só passa a valer quando ele for reativado). O profissional vê a **própria** jornada, somente leitura, pelo link "Minha jornada" em `/painel`; a de outro profissional do salão mostra "Acesso negado", e a de outro salão, 404.
- **Formato:** para cada dia (de segunda a domingo), até **6 intervalos** de trabalho; as pausas são as lacunas entre eles, e um dia sem intervalos é folga. Os horários são **hora local do salão** (sem conversão de fuso), no formato `HH:MM` (aceita `9:00`), em **múltiplos de 5 minutos**. O fim precisa ser depois do início e a jornada não atravessa a meia-noite: use `24:00` como fim (ex.: `22:00`–`24:00`) e continue no dia seguinte a partir de `00:00`. Intervalos sobrepostos são recusados; intervalos **contíguos** (`09:00`–`12:00` e `12:00`–`13:00`) são **unidos** ao salvar. Linhas vazias são ignoradas.
- **Salvar:** a semana inteira de uma vez, numa transação. Qualquer erro recusa tudo e mostra os erros por dia e por intervalo, com o que foi digitado; salvar a mesma semana não grava nada. Funciona sem JavaScript.
- **Reservas:** alterar a jornada não altera nem cancela reservas existentes (que podem ficar fora da nova jornada) e não envia mensagens.
- **Demonstração para o E2E:** `/dev/jornada` (`?modo=edicao|leitura|vazia`), ligada pela mesma `VITRINE_COMPONENTES=true` da vitrine, com os mesmos componentes e uma ação que só valida (não grava nada; 404 com a variável desligada).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/jornadas/concorrencia.test.ts || break; done`.

## Bloqueios

- **Onde:** `/painel/bloqueios` (item "Bloqueios" do menu do gestor e do profissional): formulário "Novo bloqueio" e a lista dos bloqueios **vigentes e futuros** (os já encerrados não aparecem), por início. Cada bloqueio editável tem "Editar" (`/painel/bloqueios/<id>`: início, fim e motivo; o dono e o nível não mudam, para isso remova e crie outro) e "Remover" (apaga de vez; bloqueio não é histórico).
- **Quem:** o **gestor** cria, edita e remove bloqueios do **salão inteiro** (feriado, reforma: vale para todos os profissionais) e de **qualquer profissional** do salão, inclusive do próprio perfil e de profissional inativo (marcado "(inativo)"). O **profissional** gere só os **próprios** e vê os do salão inteiro somente leitura; não vê os de colegas. Bloqueio de outro salão responde 404.
- **Horário:** sempre **hora local do salão** (fuso configurado), gravado em UTC. "Com horário": datas `dd/mm/aaaa` e horas `HH:MM` (00:00 a 23:55) em **múltiplos de 5 minutos**; pode atravessar a meia-noite e durar vários dias. "Dia inteiro": da data de início à data de fim, **inclusivas** (00:00 local da primeira até 00:00 local do dia seguinte à última, também em dias de 23 h ou 25 h de horário de verão); as horas são ignoradas. Trocar o fuso do salão não recalcula os bloqueios: eles passam a ser exibidos no novo fuso.
- **Limites:** o fim precisa ser depois do início e depois de agora (o início pode estar no passado, ex.: "hoje, dia inteiro"); duração de até **366 dias** (366 datas no dia inteiro); início até **2 anos** à frente; motivo opcional de até 200 caracteres. Bloqueios podem se sobrepor.
- **Reservas cobertas:** é permitido bloquear um período com reservas. Depois de salvar, a tela lista as reservas **confirmadas** sob o bloqueio (data e hora, profissional e cliente, ou "cliente removida"). Elas **não são alteradas nem canceladas**, e nenhuma mensagem é enviada.
- **Demonstração para o E2E:** `/dev/bloqueios` (`?modo=gestor|profissional|edicao`), ligada pela mesma `VITRINE_COMPONENTES=true` da vitrine, com os mesmos componentes e ações que só validam (não grava nada; 404 com a variável desligada).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/bloqueios/concorrencia.test.ts || break; done`.

## Configurações do salão

- **Onde:** `/painel/configuracoes` (item "Configurações" do menu), só para o **gestor**; o profissional vê "Acesso negado". São dois formulários independentes, e ambos funcionam sem JavaScript.
- **Dados e regras de horário** (gravados juntos, ou nenhum): nome do salão (de 2 a 80 caracteres; trocar o nome não muda o endereço); fuso horário, escolhido da lista (o grupo "Brasil" primeiro; a lista é a de fusos canônicos do Node, `Intl.supportedValuesOf('timeZone')`, e não aceita `UTC`, offsets como `+03:00` nem aliases como `Brazil/East`, exceto o valor já gravado no salão); grade de horários de **5, 10, 15, 20, 30 ou 60 minutos**; antecedência mínima de **0 a 72 horas** inteiras; janela máxima de **1 a 365 dias**; intervalo entre atendimentos de **0 a 120 minutos**. A antecedência precisa ser menor que a janela. Os padrões de um salão novo são `America/Sao_Paulo`, 15 min, 2 h, 60 dias e 0 min.
- **Efeito:** as regras valem para os próximos horários oferecidos; reservas, jornadas e bloqueios existentes não mudam. Ao trocar o fuso, a jornada continua com os mesmos horários de relógio (agora no novo fuso), e bloqueios e reservas mantêm o instante e passam a ser exibidos no novo fuso.
- **Endereço público (slug):** letras minúsculas sem acento, números e hífens entre eles, de 3 a 60 caracteres (o texto é aparado e posto em minúsculas, sem outra conversão). Segmentos reservados das rotas (`painel`, `admin`, `entrar`…) são recusados. O endereço anterior vira **histórico permanente** do salão: continua levando ao salão (o redirecionamento é da página pública, E4.1) e nunca pode ser usado por outro salão; o salão pode voltar a um endereço anterior dele. Um endereço em uso por outro salão (atual ou histórico) é recusado sem revelar o dono.
- **Concorrência:** a troca de endereço e a gravação das regras travam a linha do salão (`FOR NO KEY UPDATE`, que não bloqueia novas reservas); dois salões pedindo o mesmo endereço ao mesmo tempo: um vence e o outro recebe "em uso".
- **Demonstração para o E2E:** `/dev/configuracoes` (`?fuso=alias` mostra um fuso gravado fora da lista), ligada pela mesma `VITRINE_COMPONENTES=true` da vitrine, com os mesmos componentes e ações que só validam (não grava nada; 404 com a variável desligada).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/salao/concorrencia.test.ts || break; done`.

## Perfil público e funcionamento

- **Onde:** `/painel/configuracoes/perfil` ("Perfil público") e `/painel/configuracoes/funcionamento` ("Horário de funcionamento"), com links em `/painel/configuracoes`. Só o **gestor**; o profissional vê "Acesso negado". Os dois formulários funcionam sem JavaScript.
- **Perfil (tudo opcional; o que for preenchido fica público, inclusive os telefones):**
  - **Descrição:** texto simples de até 1.000 caracteres (quebras de linha mantidas, sem HTML nem Markdown).
  - **Endereço:** tudo ou nada. Com qualquer campo preenchido, logradouro, número (aceita `123A` e `s/n`), bairro, cidade, UF (uma das 27 siglas) e CEP (`01310-100` ou `01310100`, gravado com 8 dígitos) são obrigatórios; o complemento é sempre opcional.
  - **Telefone e WhatsApp:** só números brasileiros com DDD válido, fixo (10 dígitos, começando por 2 a 5) ou celular (11, começando por 9), com ou sem `+55`; gravados em E.164 (`+5511987654321`) e exibidos como `(11) 98765-4321`. 0800, 0300, 4004 e números de outros países são recusados. A lista de DDDs fica em `src/lib/telefone.ts` (a E5.1 a reaproveita).
  - **Instagram:** `perfil`, `@perfil` ou `instagram.com/perfil` (com ou sem `https://`, `www.` ou parâmetros); grava só o nome de usuário, em minúsculas.
  - **Meios de pagamento** (informativos: como a cliente paga no salão) e **comodidades:** listas fixas com chaves estáveis em `src/server/salao/perfil-tipos.ts`. Ampliar uma lista é mudança de código, sem migração.
- **Funcionamento:** semana por dia, em horário local do salão, com as mesmas regras da jornada (`HH:MM`, múltiplos de 5, até 6 intervalos por dia, sem cruzar a meia-noite, 24:00 só como fim, contíguos unidos). A escolha é explícita:
  - **"Não informar"** (padrão de todo salão): o funcionamento não limita a disponibilidade, e a página pública omite o horário. Os horários digitados são descartados ao salvar.
  - **"Informar"**: a semana gravada vale; um dia sem intervalos fica **fechado**. Uma semana inteira fechada é válida e significa "sem horários públicos" (a tela avisa).
  - Gravar a mesma semana de novo não escreve nada. Trocar o fuso não recalcula o funcionamento. Feriados e fechamentos em datas específicas usam um **bloqueio do salão inteiro** (`/painel/bloqueios`).
- **Efeito:** só a partir da E3.1 (disponibilidade), que intersecta o funcionamento com a jornada de cada profissional. Gravar o funcionamento não altera reservas, jornadas nem bloqueios e não envia mensagens.
- **Concorrência:** as gravações do perfil, do funcionamento, das regras e do endereço público se serializam na linha do salão (`FOR NO KEY UPDATE`), sem bloquear novas reservas nem bloqueios.
- **Demonstrações para o E2E:** `/dev/perfil` (`?vazio=1` mostra o perfil vazio) e `/dev/funcionamento` (`?modo=nao-informado` e `?modo=fechado` mostram os avisos), ligadas pela mesma `VITRINE_COMPONENTES=true`, com os mesmos formulários e ações que só validam (404 com a variável desligada).
- **E2E:** `npx playwright test e2e/perfil.spec.ts e2e/perfil-sem-js.spec.ts e2e/funcionamento.spec.ts e2e/funcionamento-sem-js.spec.ts` (build prévio e porta 3000 livre).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/salao/concorrencia-perfil-funcionamento.test.ts || break; done`.

## Fotos do salão

- **Onde:** `/painel/configuracoes/fotos` ("Fotos do salão"), com link em `/painel/configuracoes`. Só o **gestor**; o profissional vê "Acesso negado". Até **12** fotos por salão, com texto alternativo obrigatório (1 a 150 caracteres), ordem por "Mover para cima/baixo" e remoção. Tudo funciona sem JavaScript.
- **Envio:** formulário nativo `multipart/form-data` para `POST /api/painel/fotos` (a primeira mutação por route handler do projeto; fica fora do proxy de `/painel`). Arquivo de até **5 MB** (5.242.880 bytes) em JPEG, PNG ou WebP; o tipo vem dos bytes iniciais, nunca da extensão. Toda imagem é reprocessada: orientação EXIF aplicada, maior lado de no máximo **1600 px** (nunca amplia), sRGB, **sem nenhum metadado (EXIF, GPS, XMP, ICC)**, primeiro quadro de animações e saída em WebP. Imagens acima de 50 megapixels são recusadas. O resultado volta por redirecionamento (303) para a página, com um código de lista fechada em `?envio=`.
- **Segurança do envio:** o cabeçalho `Origin` tem de ser igual à origem de `APP_URL` (senão **403**, sem ler o arquivo). Por isso, **acesse o painel pelo endereço configurado em `APP_URL`** (`http://localhost:3000` e `http://127.0.0.1:3000` são origens diferentes). O corpo nunca é lido além do limite, e a chave do objeto (`fotos/<128 bits aleatórios>.webp`) é gerada no servidor, sem o nome do arquivo.
- **Entrega pública:** `GET /api/fotos/<id>` (sem sessão; não filtra suspensão), com `Cache-Control: public, max-age=3600`, `ETag` e `nosniff`. Nada lista fotos ou objetos. **Cache:** uma foto removida pode continuar visível por até 1 hora em navegadores e proxies (e mais, se houver CDN).
- **Leitura para a página pública (E4.1):** `lerFotosPublicas` (`src/server/fotos/leitura.ts`) devolve `{ id, url, alt, largura, altura }` por foto, na ordem; nunca monte a URL à mão.
- **Variáveis** (`.env.example`):
  - `STORAGE_ADAPTER`: `simulado` (padrão) grava arquivos em `ARMAZENAMENTO_DIR` (padrão `.armazenamento`, fora de `public/`; no compose, o volume nomeado `armazenamento` em `/app/.armazenamento`, que sobrevive a `docker compose down`); `real` usa um armazenamento compatível com S3 (variáveis em "Credenciais para os serviços reais"). Como nos outros adaptadores, o worker também valida o ambiente: `STORAGE_ADAPTER=real` incompleto derruba app e worker.
- **Consistência:** o objeto é gravado antes da transação; se o limite, o token ou a transação recusarem, ele é removido. Na remoção, a linha sai primeiro e o objeto depois do commit; se essa limpeza falhar, o log tem `armazenamento.orfao` com a chave, e a foto continua removida (a rota pública responde 404). Não há varredura de objetos órfãos nesta versão.
- **Duplo envio:** cada renderização da página gera um token de envio (`salao_foto.envio`, único por salão); o mesmo envio repetido responde "ok" sem criar outra foto.
- **Suspensão:** as quatro operações (enviar, descrever, mover, remover) declaram a capacidade `configurar`; com o salão somente leitura (D-038) o envio (inclusive `POST /api/painel/fotos`, que responde 303 `?envio=negado` sem gravar objeto nem linha) e as demais operações são recusados; a leitura pública continua liberada.
- **Demonstração para o E2E:** `/dev/fotos` (`?n=0..12` escolhe quantas fotos de exemplo), ligada pela `VITRINE_COMPONENTES=true`, com os mesmos componentes; o envio de demonstração valida e processa em memória (com o `sharp`), não grava e responde 303.
- **E2E:** `npx playwright test e2e/fotos.spec.ts e2e/fotos-sem-js.spec.ts` (build prévio e porta 3000 livre).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/fotos/concorrencia.test.ts || break; done`.

## Clientes

- **Onde:** `/painel/clientes` (item "Clientes" do menu) e `/painel/clientes/<id>`, só para o **gestor**; o profissional vê "Acesso negado". A busca é um `GET` e a edição devolve o resultado na própria resposta: tudo funciona sem JavaScript.
- **Identidade:** cada cliente é única por **salão + telefone** brasileiro em E.164 (`+55` + DDD + 8 ou 9 dígitos). O mesmo número em dois salões são duas clientes independentes. Não há tela "nova cliente": a cliente nasce na reserva (E3.2, E3.4 e E4.2, pela função `upsertCliente`).
- **E-mail (D-057):** dado de contato, nunca identidade (pode repetir entre clientes do salão). É **obrigatório na página pública** e opcional na reserva manual da equipe e na edição; até 254 caracteres, gravado sem espaços nas pontas e em minúsculas. Uma nova reserva com o mesmo telefone troca o e-mail quando ele vem preenchido e mantém o gravado quando vem em branco. Clientes antigas ficam sem e-mail (`NULL`), sem erro. Ele só aparece no detalhe da cliente: nunca na lista, na busca, na agenda, no super admin, em mensagens nem em logs. **O sistema não envia e-mail à cliente.**
- **Lista e busca:** 20 por página (`?pagina=N`), ordenadas por nome sem acento. `?q=` busca por parte do nome (acento e maiúsculas não importam; `%`, `_` e `\` são literais) ou, se só tiver números e `( ) - + .` (3 dígitos ou mais), por parte do telefone. Clientes anonimizadas não aparecem na lista nem na busca.
- **Edição:** nome (2 a 100 caracteres), telefone e e-mail opcional (salvar em branco apaga o e-mail). Trocar para o telefone de outra cliente do salão é recusado, com link para ela (não há mesclagem). Salvar os mesmos valores não grava nada. Editar nunca altera reservas nem mensagens já registradas.
- **Detalhe:** dados, formulário e as 50 reservas mais recentes (data no fuso do salão, status, profissional, serviços, duração e preço do **snapshot**). A cliente anonimizada aparece como "Cliente removida", sem formulário (a anonimização é a E5.2).
- **Busca sem extensão:** a busca normaliza nome em SQL (`normalize(… NFD)`) e varre as clientes do salão. Mede cerca de 20 ms com 5 mil clientes e 90 a 210 ms com 50 mil num único salão (ver `docs/demandas/D-022/dev.md`).
- **Demonstração para o E2E:** `/dev/clientes` (`?vista=detalhe` ou `?vista=anonimizada`), ligada pela `VITRINE_COMPONENTES=true`, com os mesmos componentes, dados fixos e uma ação que só valida (404 com a variável desligada).
- **E2E:** `npx playwright test e2e/clientes.spec.ts e2e/clientes-sem-js.spec.ts` (build prévio e porta 3000 livre).
- **Estabilidade dos testes de concorrência:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/clientes/concorrencia.test.ts || break; done`.

### Excluir cliente (anonimização, LGPD)

- **Onde:** botão "Excluir cliente" no detalhe da cliente ativa (`/painel/clientes/<id>`), só para o **gestor**. Leva à página de confirmação `/painel/clientes/<id>/excluir` (GET só mostra; nada muda). "Confirmar exclusão" é um POST seguido de redirecionamento ao detalhe com o aviso (`?exclusao=ok`); "Cancelar" é um link. Funciona sem JavaScript e nunca ocorre com um único clique. Profissional: "Acesso negado"; cliente de outro salão ou id inválido: 404.
- **O que acontece (irreversível):** numa única transação, `nome`, `telefone` e `email` ficam nulos e `anonimizada_em` recebe o instante da ação; reservas, itens e consentimentos permanecem (a cliente aparece como "Cliente removida"). As mensagens da cliente em `pendente` ou `falhou`, de qualquer canal, passam a `cancelada_anonimizacao`, e `destinatario_e164`, `destinatario_email`, `parametros` e o `erro_detalhe` das tentativas são apagados em todas elas; `enviando` mantém o estado (o fechamento do envio não grava dado pessoal). A cliente deixa de receber avisos.
- **Número liberado:** uma nova reserva com o mesmo telefone cria uma cliente nova, sem ligação com a anonimizada. Repetir a exclusão responde "já excluída" sem gravar nada. A ação (`anonimizarCliente`, capacidade `lgpd`) é permitida mesmo com o salão suspenso.
- **Código:** `src/server/clientes/anonimizar.ts` (`anonimizarCliente(ctx, { clienteId }, agora, deps?)`); gancho `aoAnonimizar` (padrão desde a D-032: apaga nome e comentário das avaliações da cliente e invalida seus convites, via `r.avaliacoes.anonimizarDaCliente`), chamado dentro da transação depois da limpeza das mensagens. Ordem de travas: salão `FOR NO KEY UPDATE` → cliente `FOR UPDATE` → `mensagem` → `mensagem_tentativa`. Sem migração (parecer do DBA em `docs/demandas/D-031/dba.md`). Risco aceito: uma mensagem já entregue ao provedor no instante da exclusão não pode ser recolhida.
- **Fora do escopo:** `email_log` e as tabelas `sim_*` (ver "Limpeza das tabelas dos simulados").
- **Demonstração e E2E:** `/dev/clientes?vista=excluir` (a ação só redireciona); `npx playwright test e2e/clientes-excluir.spec.ts e2e/clientes-excluir-sem-js.spec.ts` (build prévio e porta 3000 livre).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/clientes/anonimizacao-concorrencia.test.ts || break; done`.

## Agenda da equipe

- **Onde:** `/painel/agenda` (dia e semana) e `/painel/agenda/reservas/<id>` (detalhe), para o **gestor** (todos os profissionais, ativos e inativos, com filtro) e o **profissional** (só a própria agenda). Tudo é somente leitura e por links `GET` (`?data=AAAA-MM-DD&visao=dia|semana&profissional=<id>`): funciona sem JavaScript. Não há ação, migração nem variável de ambiente nova.
- **O que mostra:** reservas de todos os status (com o rótulo em texto, a cancelada também tracejada), bloqueios próprios e do salão inteiro (com o motivo), e faixas de fundo "Fora do funcionamento" e "Fora da jornada". A semana começa no domingo e é uma lista empilhada por dia (sem grade horizontal no celular). Desde a D-050 cada **serviço** da reserva é um bloco na coluna do seu profissional (status e encaixe do serviço; para o gestor, "1 de 3" quando a reserva tem 2+ serviços ativos), e o detalhe mostra o roteiro do dia com os serviços em ordem de início (o profissional vê só os próprios). No máximo 200 serviços (blocos) por período, com aviso.
- **Regras:** horários no fuso do salão; reserva que cruza a meia-noite aparece nos dois dias; `data` ou `visao` inválidos caem no padrão (hoje, dia); `profissional` inválido ou de outro salão responde 404, e para o profissional o parâmetro é ignorado; reserva de outro profissional ou de outro salão no detalhe responde 404. A grade nunca mostra telefone (só o detalhe, conforme `cliente.contato`); cliente anonimizada aparece como "cliente removida". A agenda abre mesmo com o salão suspenso.
- **Demonstração para o E2E:** `/dev/agenda` (`?visao=semana`, `?profissional=demo-ana`, `?reserva=demo-r1`), ligada pela `VITRINE_COMPONENTES=true`, com os mesmos componentes e dados em memória relativos a hoje (404 com a variável desligada).
- **E2E:** `npx playwright test e2e/agenda.spec.ts e2e/agenda-sem-js.spec.ts` (build prévio e porta 3000 livre; 375×812, axe 4.14.0, teclado e sem JavaScript).
- **Fuso:** `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/agenda src/app/painel/agenda tests/integration/agenda/fuso.test.ts || break; done`.
- **Plano e volume (D-028):** `npx vitest run --project integration tests/integration/agenda/repo.test.ts --silent=false` imprime o `EXPLAIN` da listagem com 60.000 reservas (desde a D-050 sobre `reserva_item`: Index Scan em `reserva_item_salao_id_profissional_id_inicio_idx` ou `reserva_item_salao_id_inicio_idx`, limite inferior `inicio >= de - 1 dia`, sem Seq Scan) e `tests/integration/agenda/consultar.test.ts` confere 6 instruções SQL por consulta, qualquer que seja o volume.
- **Situação das mensagens (D-043):** o detalhe da reserva lista as mensagens para a cliente, com o canal de cada uma (somente leitura, sem reenvio) e a grade do dia e da semana marca a reserva com falha de envio vigente (`EXISTS` no mesmo comando; `consultarAgenda` segue com 6 instruções). Demonstrações sem banco: `/dev/agenda` e `/dev/mensagens-reserva` (`VITRINE_COMPONENTES=true`). E2E: `npx playwright test e2e/mensagens-situacao.spec.ts e2e/mensagens-situacao-sem-js.spec.ts` (build prévio e porta 3000 livre; 375×812, axe 4.14.0, teclado, locale en-US e sem JavaScript).

## Reserva manual e encaixe

Entrega da D-029 (E3.4). Sem migração, variável de ambiente nem dependência nova.

- **Onde:** `/painel/agenda/nova` (botão "Nova reserva" na agenda, que leva a data e o profissional da vista; `?profissional=`, `?data=AAAA-MM-DD` e `?hora=HH:MM` pré-preenchem). O **gestor** registra para qualquer profissional ativo do salão; o **profissional**, só para si (outro do mesmo salão: 403; de outro salão ou inexistente: 404). Funciona sem JavaScript, sem PRG: o aviso e os erros voltam na resposta do POST, com os dados preservados.
- **Encaixe:** o servidor (`src/server/reservas/reserva-equipe.ts`, ação `criarReservaManual` com capacidade `agendar`) converte data e hora **locais do salão** em UTC e calcula, sob a trava do profissional, os motivos: `fora_da_jornada` (o atendimento inteiro precisa caber em UM intervalo da jornada do dia; atravessar a meia-noite conta como fora), `bloqueado` (bloqueio próprio ou do salão) e `fora_do_funcionamento` (funcionamento definido; "não informado" nunca é motivo). Com motivo e sem "Confirmo o encaixe", **nada é gravado** e a resposta lista todos os motivos; confirmando, grava `encaixe = true`. Sem motivo grava `encaixe = false`, mesmo fora da grade ou da antecedência de 2 h. Início no passado é sempre recusado.
- **Vários serviços (D-050):** o formulário tem uma linha por serviço (serviço, profissional e hora; "Adicionar outro serviço"/"Remover" por POST, também sem JavaScript, até 10 linhas), todos na mesma data e sem sobreposição entre si. O profissional só registra linhas para si (403 antes de gravar). O aviso de encaixe lista os motivos de cada linha e uma única caixa ("Confirmo o encaixe destes serviços") vale para todas; `encaixe = true` só nos serviços com motivo.
- **Sobreposição:** continua recusada sempre (só a exclusion constraint `reserva_item_sem_sobreposicao`, por profissional sobre os serviços, decide; mensagem sem revelar quem ocupa). A equipe não é limitada pelas 3 reservas futuras por número nem pela janela de dias. Risco aceito: bloqueio criado entre a detecção e o INSERT.
- **Consentimento:** a equipe declara `mensagens_reserva` por uma caixa opcional (texto da D-023). Sem o aceite a reserva é criada sem linha de consentimento e os avisos seguintes (remarcação, cancelamento, lembrete) nascem `nao_enviada`, sem job. Criar a reserva não envia mensagem (D-056).
- **Idempotência:** a chave UUID nasce no render do servidor (campo oculto); o aviso de encaixe não a consome e o duplo envio devolve a mesma reserva.
- **Demonstração para o E2E:** `/dev/reserva-nova` (`?modo=profissional`), ligada pela `VITRINE_COMPONENTES=true`, com os mesmos componentes e uma ação que só valida (404 com a variável desligada).
- **Testes e E2E:** `tests/integration/reservas/equipe/` (PostgreSQL real). `npx playwright test e2e/reserva-nova.spec.ts e2e/reserva-nova-sem-js.spec.ts` (build prévio e porta 3000 livre; 375×812, axe 4.14.0, teclado e sem JavaScript).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/reservas/equipe/concorrencia.test.ts || break; done` (10 encaixes sobrepostos em paralelo: 1 criada e 9 `horario_indisponivel`); fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/reservas tests/integration/reservas/equipe || break; done`.

## Remarcar, cancelar e marcar o resultado

Entrega da D-030 (E3.5), refeita **por serviço** na D-050 (E3.6): cada serviço (item) da reserva tem profissional, horário e status próprios e as ações valem para um serviço por vez; o gestor tem também "Cancelar todos". Os itens abaixo marcados D-050 prevalecem sobre o texto original da D-030.

- **Por serviço (D-050):** no detalhe, cada parada do roteiro tem **Remarcar**, **Cancelar** e **Concluído / Não compareceu** conforme o status daquele serviço; a abertura é por GET (`?remarcar=<itemId>#remarcar`, `?cancelar=<itemId>#cancelar`, `?cancelar=todos#cancelar-todos`) e a confirmação é um POST ("Sim, cancelar este serviço", "Sim, cancelar todos"), sem diálogo e sem JavaScript; o sucesso é PRG `?resultado=remarcado|cancelado|concluido|nao_compareceu|todos_cancelados` com `#resultado`. Remarcar é `UPDATE` **do serviço** (hora, profissional e, opcionalmente, outro serviço com snapshot novo; outra data só se for o único serviço não cancelado; serviço que já existe na reserva, mesmo cancelado, é recusado); nunca apaga serviços. Remarcar um serviço, cancelar um serviço e "Cancelar todos" incrementam `reserva.revisao` e registram uma mensagem (`remarcacao` ou `cancelamento` do serviço; em "Cancelar todos", um único `cancelamento`). "Cancelar todos" é só do gestor (operação `reserva.cancelar_todos`) e cancela os serviços `confirmado` que ainda não terminaram. O status, o início e o fim da reserva são derivados dos serviços (confirmado > concluído > não compareceu > cancelado). Concluir o último serviço pendente que torna a reserva `concluido` registra o convite de avaliação. O profissional age só nos próprios serviços e não vê os dos outros. Cancelar, marcar status e "Cancelar todos" não travam o profissional.
- **Onde:** no detalhe da reserva (`/painel/agenda/reservas/[id]`) aparecem só as ações que a máquina de status permite agora: **Remarcar**, **Cancelar** (em dois passos, "Cancelar reserva" e depois "Confirmar cancelamento" ou "Manter reserva", sem diálogo de JavaScript) e **Marcar como concluída / não compareceu**. Funciona sem JavaScript: erros e avisos voltam na resposta do POST, com os dados preservados; o sucesso é PRG (`?resultado=remarcada|cancelada|concluida|nao_compareceu`). O gestor age em qualquer reserva do salão; o profissional só nas próprias (outro profissional: 403; outro salão, inexistente ou id malformado: 404 igual) e não troca de profissional.
- **Máquina (`src/server/reservas/status.ts`, pura):** `confirmado → cancelado` só com `agora < fim`; `confirmado → concluido|nao_compareceu` só com `agora >= inicio`; `concluido ↔ nao_compareceu` nos dois sentidos; `cancelado` é final; repetir o mesmo status é recusado. Só `confirmado` remarca.
- **Remarcar:** `UPDATE` da MESMA reserva numa transação, com as travas canônicas (salão `FOR SHARE` → profissional(is) `FOR NO KEY UPDATE` em ordem de id → serviços `FOR SHARE` → cliente `FOR KEY SHARE` → reserva `FOR UPDATE`). A própria posição não conflita (10:00–11:00 → 10:30–11:30); a exclusion constraint continua sendo a garantia final (`horario_indisponivel`, reserva intacta). Fora da jornada, bloqueio ou funcionamento pede a confirmação de encaixe, como na reserva manual. Serviços mantidos conservam o snapshot de preço e duração; os acrescentados usam o cadastro atual; `ocupado_ate = fim + intervalo`. Sem mudança, `recusado/sem_alteracao` e nada é gravado. Incrementa `revisao` e registra a mensagem `remarcacao` (substitui as pendentes anteriores) na mesma transação.
- **Cancelar:** grava `cancelada_em`, não incrementa a revisão e registra `cancelamento`; o horário volta à disponibilidade. (D-050: o cancelamento é por serviço e **incrementa** a revisão; `cancelada_em` da reserva só é gravado quando o último serviço não cancelado é cancelado.)
- **Concluir:** registra o convite de avaliação (revisão 0; sem consentimento do convite nasce `nao_enviada`). `concluido → nao_compareceu` substitui só o convite ainda pendente; a volta a `concluido` não cria nem reenvia convite. Gancho da E4.5 em `src/server/reservas/marcar-status.ts`.
- **Mensagens:** sempre pelo outbox na mesma transação; `enfileirarMensagens` só depois do commit (falha da fila só loga `mensagem.fila_indisponivel`). Cliente anonimizada: todas as operações valem e a mensagem nasce `cancelada_anonimizacao`.
- **Política:** as três operações consultam `deps.politica` (remarcar = `agendar`; cancelar e marcar = `cancelar`), o gancho da E6.4.
- **Demonstração para o E2E:** `/dev/reserva-acoes` (`?vista=futura|iniciada|concluida|cancelada`), ligada pela `VITRINE_COMPONENTES=true`, com os mesmos componentes e ações que só validam (404 com a variável desligada).
- **Testes e E2E:** `tests/integration/reservas/alteracao/` (PostgreSQL real). `npx playwright test e2e/reserva-acoes.spec.ts e2e/reserva-acoes-sem-js.spec.ts` (build prévio e porta 3000 livre; 375×812, axe 4.14.0, teclado e sem JavaScript).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/reservas/alteracao/concorrencia-itens.test.ts || break; done` (D-050: operações por serviço em paralelo, troca cruzada de profissionais, cancelar × remarcar, cancelar × desativação, com `pg_stat_activity`); fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/reservas tests/integration/reservas/alteracao/fuso-itens.test.ts || break; done`.

## Termos, Privacidade e consentimento

- **Páginas:** `/termos` e `/privacidade` (públicas, estáticas, sem JavaScript nem banco). Cada uma mostra a versão, a data de vigência e um aviso destacado de que o **texto é provisório**: são textos próprios, ainda sem revisão jurídica, que precisam ser revisados antes de produção. A Privacidade tem a seção `#avaliacoes` (dados publicados, retirada, denúncia e pedido de anonimização).
- **Onde mudar:** os textos ficam em `src/config/termos.ts` (versão `VERSAO_TERMOS`, vigência e as três caixas de consentimento) e `src/config/termos-documentos.ts` (seções dos dois documentos). **Mudar qualquer texto exige mudar `VERSAO_TERMOS`** e acrescentar o novo hash em `HASHES_POR_VERSAO` (`src/config/termos.test.ts`): o teste de guarda falha com o hash calculado na mensagem. Nunca altere a entrada de uma versão antiga.
- **Registro:** cada aceite grava uma linha em `consentimento` com finalidade (`mensagens_reserva`, `convite_avaliacao`, `publicacao_avaliacao`), origem (`publico`/`equipe`), a versão vigente lida do servidor e o instante UTC. A equipe só declara `mensagens_reserva`; o convite e a publicação da avaliação são sempre da própria cliente (o banco recusa o contrário). Não há revogação por tela: a cliente pede ao salão ou à plataforma.
- **Para as próximas demandas:** a reserva chama `registrarConsentimentoDaReserva` (`src/server/consentimento/servico.ts`) dentro da transação; `consentimentoVigente` e `temConsentimentoDeMensagens` (`leitura.ts`) respondem ao convite de avaliação e às mensagens; o formulário público usa `CaixasConsentimento` (`src/components/consentimento/`).
- **Demonstração para o E2E:** `/dev/consentimento`, ligada pela `VITRINE_COMPONENTES=true`, com o mesmo componente e uma ação que só valida (404 com a variável desligada).
- **E2E:** `npx playwright test e2e/termos-privacidade.spec.ts e2e/consentimento.spec.ts e2e/consentimento-sem-js.spec.ts` (build prévio e porta 3000 livre).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/consentimento/concorrencia.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/consentimento src/config/termos.test.ts || break; done`.

## Remarcar pelo link

Entrega da D-058. Migração `20261230120000_reserva_remarcacao_cliente` (parecer em `docs/demandas/D-058/dba.md`).

- **Link:** `APP_URL/<slug>/remarcar/<token>`, individual por reserva, sempre o mesmo e sem tabela (HMAC com `AVALIACAO_SEGREDO`). `gerarLinkRemarcacao` (`src/server/remarcacao-publica/link.ts`) o monta; ele vai no lembrete por WhatsApp (D-056) e em nenhuma outra mensagem.
- **Página:** mostra o agendamento e deixa escolher outro dia, horário e profissional para os mesmos serviços, com a mesma disponibilidade da página do salão; funciona sem JavaScript. Preço e duração não mudam. Até 2 horas antes, até 5 vezes por dia, e só com o salão podendo agendar; fora disso, a página só consulta. Cancelar e trocar serviços seguem com o salão.
- **Equipe:** a reserva ganha a marca "Remarcado pelo link" na agenda e no detalhe, e o worker avisa o gestor por e-mail (fila `aviso-remarcacao`).
- **Demonstração:** `/dev/remarcar` (`VITRINE_COMPONENTES=true`; `?vista=…`). **E2E:** `e2e/remarcar*.spec.ts` (vitrine) e `e2e/publico-remarcar.spec.ts` (banco).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/reservas/visita/concorrencia.test.ts || break; done`.

## Avaliações verificadas

Entrega da D-032 (E4.5). Migração `20261122000000_avaliacao` (tabelas `avaliacao_convite` e `avaliacao`; parecer em `docs/demandas/D-032/dba.md`).

- **Convite:** ao concluir a reserva a E3.5 registra o convite, que vai por e-mail desde a D-056 (com o consentimento `convite_avaliacao` e se a cliente tiver e-mail). O **worker** gera o link no envio (`src/server/avaliacoes/convite.ts`, injetado em `src/worker/handlers/whatsapp-reserva.ts`): `APP_URL/<slug>/avaliar/<token>`, com `token = base64url(HMAC-SHA256(AVALIACAO_SEGREDO, "convite-avaliacao:" + salaoId + ":" + reservaId))`. É determinístico (reenvio e retentativa geram o mesmo link), só o SHA-256 do token fica gravado e a validade é de **30 dias** a partir da primeira geração (não renova). O token nunca vai a `mensagem.parametros`, tentativas, logs nem ao payload do job. Rotacionar `AVALIACAO_SEGREDO` invalida os links ainda não usados.
- **Página `/<slug>/avaliar/<token>`:** a cliente (sem conta) dá nota de 1 a 5, comentário opcional (até 1000 caracteres) e autoriza a publicação (texto da D-023, finalidade `publicacao_avaliacao`); funciona sem JavaScript. Link malformado, desconhecido, de outro salão, usado, vencido, invalidado, de reserva que não está `concluido` ou de cliente anonimizada recebe **a mesma resposta** ("Link inválido ou expirado."), sem dados da reserva. A rota responde `Referrer-Policy: strict-origin`, `Cache-Control: no-store` e `X-Robots-Tag: noindex` (`next.config.ts`).
- **Envio:** uma avaliação por reserva, de reserva `concluido`; transação que toma reserva `FOR SHARE` → cliente `FOR SHARE` → convite `FOR UPDATE` (10 envios simultâneos do mesmo link geram exatamente 1 avaliação). Limite por IP no escopo `avaliacao` (`PROTECAO_LIMITE_IP_AVALIACAO`, **também na abertura da página**, então atrás de proxy configure `TRUSTED_PROXY_HOPS`) e Turnstile. Salão suspenso lê e envia normalmente.
- **Publicação:** imediata, na `/<slug>`, com nome "Primeiro nome + inicial" e mês/ano no fuso do salão; média com 1 casa (`round` do PostgreSQL) e contagem das visíveis; as 10 mais recentes. Visível = não retirada **e** reserva `concluido` **e** cliente não anonimizada (um único predicado em `src/server/repos/avaliacao-publica.ts`): corrigir a reserva para `nao_compareceu` oculta a avaliação e a volta a `concluido` a reexibe. Anonimizar a cliente apaga nome e comentário e invalida os convites. Denúncia e retirada pelo super admin: ver "Denúncias e moderação de avaliações".
- **Demonstração para o E2E:** `/dev/avaliacao` (`?vista=invalido`), ligada pela `VITRINE_COMPONENTES=true`, com o mesmo formulário e ação que só valida.
- **E2E:** `npx playwright test e2e/avaliacao.spec.ts e2e/avaliacao-sem-js.spec.ts` (build prévio e porta 3000 livre; sem banco; idioma do navegador em inglês).
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/avaliacoes/concorrencia.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/lib/format.test.ts src/server/avaliacoes tests/integration/avaliacoes || break; done`; pipeline com worker real: `npx vitest run --project integration tests/integration/avaliacoes/convite.test.ts`.

## Denúncias e moderação de avaliações (E8.4)

Entrega da D-035. Migração `20261124000000_avaliacao_denuncia` (tabela `avaliacao_denuncia`, enum `motivo_denuncia_avaliacao`, `UNIQUE (salao_id, id)` em `avaliacao`; parecer em `docs/demandas/D-035/dba.md`). Nenhuma variável de ambiente nova.

- **Denúncia pública:** em cada avaliação da `/<slug>` há "Denunciar avaliação" (`<details>`, funciona sem JavaScript): motivo (`ofensivo`, `falso`, `spam`, `dados_pessoais`, `outro`) e detalhe opcional de até 500 caracteres, que só o super admin lê. Ordem: validar, limite por IP no escopo `denuncia` (`PROTECAO_LIMITE_IP_DENUNCIA`; atrás de proxy configure `TRUSTED_PROXY_HOPS`), Turnstile, `INSERT`. Sucesso, duplicada, acima do teto de 20 pendentes, avaliação retirada, de outro salão, inexistente ou id malformado recebem **a mesma resposta** ("Recebemos sua denúncia", PRG com `?denuncia=recebida`) e só o primeiro caso grava. A avaliação continua visível. Do denunciante guarda-se só `ip_hash` = HMAC-SHA256 do IP com `RATE_LIMIT_SEGREDO` (rotacioná-lo só quebra o dedupe das pendentes). No máximo uma denúncia pendente por avaliação e IP (índice único parcial, `ON CONFLICT … DO NOTHING`, nunca se captura 23505).
- **Moderação:** `/admin/avaliacoes` (fila: filtros GET por salão e estado `visível`/`retirada`/`com denúncia pendente`, 20 por página, mais recentes primeiro, datas em UTC rotuladas) e `/admin/avaliacoes/[id]` (retirar, restaurar, arquivar uma ou todas as denúncias pendentes). Só super admin com TOTP: sem sessão redireciona a `/admin/entrar`, gestor e profissional veem "Acesso negado". As ações são `defineAcaoAdmin` (`src/server/tenant/define-acao-admin.ts`; lê o cookie `ab_admin`): 401 sem sessão, 403 para qualquer sessão de salão ou admin sem TOTP, também em POST direto. Gestor e profissional não têm rota nem ação que edite ou apague avaliação.
- **Retirar/restaurar:** exigem motivo de 3 a 300 caracteres, sem e-mail nem telefone óbvios (o motivo vai para a auditoria: não coloque dados pessoais). Retirar define `retirada_em`/`retirada_por`, resolve as denúncias pendentes (`resolucao = 'retirada'`) e some da página, da média e da contagem; restaurar volta tudo e não reabre denúncias. Cada ação grava `avaliacao.retirar`, `avaliacao.restaurar` ou `avaliacao.denuncia_resolver` (arquivar, `resolucao = 'mantida'`) na **mesma transação**, com antes/depois; se a auditoria falhar, nada muda. Repetir a operação (retirar uma retirada, restaurar uma visível) é recusado sem escrever nem auditar. Nada é enviado a ninguém (sem mensagem, e-mail ou job).
- **Travas:** moderar toma `avaliacao … FOR UPDATE` (nunca o salão); a denúncia só insere (`FOR KEY SHARE` da FK), então retirar, restaurar, arquivar e denunciar em paralelo não geram impasse.
- **Demonstrações para o E2E (sem banco):** `/dev/denuncia` e `/dev/moderacao` (`?vista=detalhe`), ligadas pela `VITRINE_COMPONENTES=true`, com os mesmos componentes e ações que só validam.
- **Testes:** `npx vitest run src/server/denuncias src/app/admin src/app/dev` e `npx vitest run --project integration tests/integration/denuncias`; E2E: `npx playwright test e2e/denuncia.spec.ts e2e/denuncia-sem-js.spec.ts e2e/moderacao.spec.ts e2e/moderacao-sem-js.spec.ts` (build prévio e porta 3000 livre; idioma do navegador em inglês). Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/denuncias/concorrencia.test.ts tests/integration/denuncias/denunciar.test.ts || break; done`.

## Auditoria (serviço de escrita, E8.1)

`src/server/auditoria/` registra as ações do super admin na tabela `auditoria` (somente inserção: triggers do banco rejeitam UPDATE/DELETE/TRUNCATE). A consulta é `/admin/auditoria` (D-045, E8.3; só leitura).

- `registrarAuditoria(ctx: AdminContext, entrada, r)` grava na MESMA transação da mutação (`r` obrigatório): se a gravação falha, a mutação é desfeita. O ator é sempre `ctx.usuarioId` e o resultado, `sucesso`.
- `registrarFalhaAuditoria(entrada)` grava `falha` em conexão própria; chame no `catch`, depois do rollback.
- `acao` e `entidade` vêm de listas fechadas em `tipos.ts` (acrescente por PR). `antes`/`depois`: JSON puro, até 6 níveis e 16 KiB; chaves suspeitas de segredo (`senha`, `token`, `totp`, ...) fazem a gravação FALHAR, nunca são redigidas. Grave só campos de negócio escolhidos, sem PII em valores livres.
- Testes: `npx vitest run src/server/auditoria` e `npx vitest run --project integration tests/integration/auditoria`.

## Salões no painel do super admin (D-044, E8.2)

`/admin/saloes` (lista) e `/admin/saloes/[id]` (detalhe) só para super admin com TOTP (sem sessão: `/admin/entrar`; gestor e profissional: "Acesso negado"; id malformado ou desconhecido: 404). Todas as ações são `defineAcaoAdmin` (`src/server/admin/saloes.acao.ts`), sem migração, variável ou CI novos.

- **Lista:** nome, endereço atual, estado da assinatura vigente (salão só com `encerrada` = "Sem assinatura"), selo "Suspenso manualmente" e e-mail do gestor; busca por nome (sem acento/caixa), endereço atual ou e-mail do gestor (`%`, `_`, `\` literais); filtros por estado e suspensão; 20 por página em UMA instrução SQL.
- **Editar** (um só formulário): nome, endereço (o anterior vira histórico), fuso, regras da agenda (mesmas validações da E2.5) e nome/e-mail do gestor. Trocar o e-mail desfaz a confirmação, revoga as sessões do gestor, invalida tokens pendentes e envia o link ao novo endereço depois do commit. Senha nunca é lida nem alterada. Valores iguais não gravam nem auditam.
- **Suspender/reativar:** só `salao.suspenso_manual_em`, nunca a assinatura nem sessões. Suspender pede motivo (5 a 280, sem e-mail/telefone) e confirmação em duas etapas por POST; o motivo fica só na auditoria. Reativar o salão **não** reativa uma assinatura suspensa.
- **Estender o teste:** assinatura `em_teste` com vínculo e fim com mais de 5 min; N de 1 a 90 dias (`^[1-9]\d?$`); chama `adiarProximaCobranca` FORA de transação e grava com comparação otimista do fim. Falha do provedor ou corrida: nada muda localmente e uma auditoria `falha` fica gravada. **No Mercado Pago real (D-046) o adiamento usa `PUT /preapproval/{id}` com `next_payment_date`, que a documentação não confirma: se o provedor não refletir a data, a extensão falha, é auditada com o código `adiamento_nao_suportado` e nada muda localmente.** Se o provedor adiou mas o estado local mudou, a divergência exige conferência manual.
- **Auditoria:** `salao.atualizar`, `salao.suspender`, `salao.reativar`, `salao.estender_teste`, `usuario.atualizar_email`, na mesma transação.
- **Testes:** `npx vitest run src/server/admin src/app/admin/saloes src/app/dev/admin-saloes` e `npx vitest run --project integration tests/integration/admin-saloes`; demonstração `/dev/admin-saloes` (`?vista=detalhe|detalhe-suspenso|detalhe-sem-assinatura|detalhe-ativa`; na vitrine, 13/14/15 dias simulam falha do provedor, "mudou" e divergência); E2E: `npx playwright test e2e/admin-saloes.spec.ts e2e/admin-saloes-sem-js.spec.ts`. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/admin-saloes/concorrencia.test.ts || break; done`.

## Assinatura, mensagens e auditoria no painel do super admin (D-045, E8.3)

Três telas de **leitura** e uma única escrita, só para super admin com TOTP (sem sessão: `/admin/entrar`; gestor e profissional: "Acesso negado"). Sem migração, variável ou job de CI novos (parecer do DBA em `docs/demandas/D-045/dba.md`). O menu do admin mostra Salões, Mensagens e Auditoria.

- **`/admin/saloes/[id]/assinatura`:** resumo da assinatura (sem o id do provedor: só "vinculada ao Mercado Pago" sim/não), as 50 transições e os 50 eventos de webhook mais recentes do salão, no **fuso do salão**. O rejeitado se distingue por texto e forma. Eventos sem `salao_id` não aparecem em tela nenhuma. Link "Assinatura e eventos" e "Auditoria deste salão" no detalhe do salão.
- **`/admin/mensagens`:** fila global (20 por página, filtros GET por situação, salão e tipo; tentativas em `?detalhe=<id>`). **Telefone sempre mascarado** (`+55 (71) 9****-1234`; cliente removida: "Cliente removida"): a máscara é feita no servidor e o DTO não carrega o E.164. Nunca aparecem parâmetros, link do convite, id do provedor, `erro_detalhe`, chave de idempotência, id da reserva/cliente nem nome da cliente. O `erro_codigo` só aparece no formato `^[a-z0-9_]{1,40}$`.
- **Reenviar:** só mensagem `falhou` e ainda vigente. `?confirmar=<id>` (GET) abre a confirmação, "Confirmar reenvio" é POST e o resultado volta por PRG em `?reenvio=ok|ok_fila|recusada|obsoleta|anonimizada|inexistente`; funciona sem JavaScript. Numa transação: `mensagem FOR UPDATE` → `pendente` → auditoria `mensagem.reenviar` (antes `{estado:'falhou'}`, depois `{estado:'pendente', tipo, revisao}`); a fila só é usada depois do commit com a chave `reserva:tipo:revisao`, e o adaptador é chamado uma vez, pelo worker. Recusa pura não audita; cliente removida vira `cancelada_anonimizacao` e é auditada. Vale também para salão suspenso. O `reenviarMensagem` da equipe (E7.3) não mudou.
- **`/admin/auditoria`:** consulta paginada com filtros GET por salão, ator (e-mail exato), ação, resultado e período (dias civis em `America/Sao_Paulo`, convertidos por `src/server/tempo/fuso.ts`); antes/depois em `<details>` com diff por campo e JSON recolhido. **Ler não grava auditoria.** As telas globais usam `America/Sao_Paulo` com o deslocamento visível.
- **Limites:** página máxima 500 (acima, vale 500); o filtro de salão é um `Select` até 100 salões e, acima disso, um campo de código (UUID); filtro inválido é ignorado com aviso, nunca erro. Sem exportação, sem expurgo, sem tela global de eventos de webhook.
- **Testes:** `npx vitest run src/server/admin src/app/admin src/app/dev/admin-mensagens src/components/ui` e `npx vitest run --project integration tests/integration/admin` (inclui o plano com ~100 mil mensagens e ~200 mil auditorias, `[CA-15]`); demonstração `/dev/admin-mensagens` (`?vista=auditoria|assinatura|assinatura-vazia|assinatura-mais`); E2E: `npx playwright test e2e/admin-mensagens.spec.ts e2e/admin-mensagens-sem-js.spec.ts` (build prévio e porta 3000 livre). Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/admin/concorrencia-reenvio.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/admin src/lib/format.test.ts || break; done`.

## Super admin e TOTP (E1.5)

Acesso da operação da plataforma, só com senha **e** código TOTP (RFC 6238, HMAC-SHA1, 6 dígitos, 30 s, ±1 janela). Não há cadastro público: a única forma de criar a conta é o script abaixo (e, depois, o seed).

- **Criar a conta:** defina `SUPERADMIN_EMAIL` e `SUPERADMIN_PASSWORD` (12 a 1024 caracteres) no `.env` e rode `npm run superadmin:criar`. Imprime só `criado` ou `existente` (nunca a senha) e sai com 0; é idempotente (rodar de novo não troca a senha nem reseta o TOTP). E-mail que já é de gestor ou profissional: sai com 1 e nada muda. Com o compose: `docker compose exec -e SUPERADMIN_EMAIL=… -e SUPERADMIN_PASSWORD=… app node dist/scripts/superadmin-criar.js` (o `dist/` vai na imagem).
- **Primeiro acesso:** em `/admin/entrar`, senha correta sem TOTP leva ao cadastro: QR code (SVG gerado no servidor, sem serviço externo e sem JavaScript) e a chave em texto. O segredo só é ativado depois de confirmar um código válido. Os próximos acessos pedem senha e código.
- **Sessão própria:** cookie `ab_admin` (httpOnly, SameSite=Strict, Path `/admin`, Secure em produção), 30 min de inatividade e teto de 8 h, sem a renovação de 7/30 dias do salão. A etapa do código vale 10 min. Cada código só vale uma vez (anti-replay em `usuario.totp_ultimo_passo`). Limites por janela fixa de 15 min: 10 falhas de senha por e-mail e 5 falhas de código por usuário (a 6ª é recusada mesmo com o código certo).
- **Chave:** `ADMIN_TOTP_CHAVE` cifra o segredo (AES-256-GCM, AAD = id do usuário). Perdê-la ou trocá-la invalida todos os TOTP (reset manual na tabela de variáveis, seção "Proteção da página pública").
- **Auditoria:** `login.sucesso` e `totp.cadastrar` na mesma transação da sessão; `login.falha_senha` e `login.falha_totp` em conexão própria. Nunca guardam senha, código nem segredo.
- **Demonstração e testes:** `/dev/admin-entrar` (`?vista=codigo|cadastro`; `VITRINE_COMPONENTES=true`) e `npx playwright test e2e/admin-entrar.spec.ts e2e/admin-entrar-sem-js.spec.ts`; integração em `tests/integration/auth/admin/`. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/auth/admin/concorrencia.test.ts || break; done`.

## Integrações (adaptadores)

Cada serviço externo fica atrás de uma **porta** (`src/server/integrations/<serviço>/port.ts`), com um adaptador `simulado` e um `real`. O adaptador é escolhido por uma variável de ambiente. A lógica de negócio pede as portas a `integracoes()` (`src/server/integrations/registry.ts`) e nunca importa um adaptador ou o SDK de um provedor.

| Integração | Seletor | `simulado` (padrão) | `real` |
|---|---|---|---|
| E-mail (conta e avisos da reserva; app e worker) | `EMAIL_ADAPTER` | grava cada mensagem na tabela `email_log` | SMTP (`nodemailer`), configurado pelas variáveis `SMTP_*` e `EMAIL_FROM` |
| Cloudflare Turnstile | `TURNSTILE_ADAPTER` | aceita só o token de teste documentado abaixo | `siteverify` da Cloudflare, com `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY` |
| Armazenamento de fotos | `STORAGE_ADAPTER` | arquivos em `ARMAZENAMENTO_DIR` (padrão `.armazenamento`) | compatível com S3 (`@aws-sdk/client-s3`), configurado pelas variáveis `S3_*` |
| Mercado Pago (assinaturas) | `MP_ADAPTER` | estado nas tabelas `sim_mp_*` e checkout em `/dev/mp-checkout` | API de Assinaturas (preapproval) do Mercado Pago, com `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `MP_PREAPPROVAL_PLAN_ID` (D-046; ainda não validado no sandbox) |
| WhatsApp Cloud API (só o lembrete) | `WHATSAPP_ADAPTER` | registra cada chamada em `sim_whatsapp_chamada` | adaptador real: D-047 (WhatsApp Cloud API; ver "Credenciais para os serviços reais") |

- **Valores aceitos:** `simulado` ou `real`. Vazio ou ausente vale `simulado`. Com o `.env.example` sem alterações, os cinco ficam no modo simulado, sem nenhuma credencial.
- **Validação na inicialização:** o `check-env` (entrypoint da app e do worker) e o próprio worker validam o ambiente **antes** de migrar ou de processar qualquer coisa. Se faltar ou estiver inválida alguma variável exigida pelo modo `real`, o processo sai com código diferente de 0, e o log nomeia as variáveis, nunca os valores. Exemplo: `EMAIL_ADAPTER=real` sem `SMTP_HOST` nomeia `SMTP_HOST`. Com o `.env.example` sem alterações (em que `EMAIL_FROM` também está vazio), a saída real é `check-env: Variáveis de ambiente ausentes ou inválidas: EMAIL_FROM, SMTP_HOST`. `MP_ADAPTER=real` exige `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `MP_PREAPPROVAL_PLAN_ID` e `APP_URL` com `https://` (todas as ausentes são nomeadas juntas; `APP_URL` http só vale no simulado); `WHATSAPP_ADAPTER=real` exige `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` e `WHATSAPP_TEMPLATE_LEMBRETE` (todas as ausentes ou inválidas são nomeadas juntas; `WHATSAPP_API_VERSION` e `WHATSAPP_TEMPLATE_IDIOMA` têm padrão, mas se informadas precisam ser válidas).
- **No modo simulado**, as variáveis do provedor são ignoradas, mesmo com valores inválidos.
- **Modos ativos no log:** a app imprime `check-env: ambiente válido (adaptadores: armazenamento=simulado, email=simulado, mp=simulado, turnstile=simulado, whatsapp=simulado)`, e o worker emite o evento JSON `worker.adaptadores` antes do primeiro heartbeat (`docker compose logs app worker`).
- **Build:** o `next build` não valida o ambiente e não precisa de `.env`. O registro só lê as variáveis no primeiro uso, em runtime.
- **Lint (RN-16):** fora de `src/server/integrations/**` e dos testes, a regra `no-restricted-imports` proíbe importar os SDKs dos provedores (`nodemailer`, `mercadopago`, `@cloudflare/*`, …) e os arquivos `real`/`simulado` dos adaptadores. A única exceção é `src/app/dev/**`, que pode usar o MP simulado. A regra `no-restricted-syntax` também proíbe escrever as URLs dos provedores (`challenges.cloudflare.com`, `api.mercadopago.com`, `graph.facebook.com`) fora das integrações.
- **Valores do plano:** o preço (R$ 39,99 por mês, `PRECO_MENSAL_CENTAVOS = 3999`) e o teste grátis (`DIAS_TESTE = 30`) ficam só em `src/config/plano.ts`. A promoção de inauguração (`PROMOCAO`) também está lá, mas por enquanto só aparece na página inicial: a cobrança ainda usa o preço normal.

### Adaptadores simulados

Os simulados que guardam estado usam o PostgreSQL. Assim, app, worker, Vitest e Playwright, que são processos diferentes, enxergam o mesmo estado.

> **Aviso:** o modo simulado é só para desenvolvimento e testes. **Não publique** uma instalação com `MP_ADAPTER=simulado` ou com outro seletor em `simulado`. Com o MP simulado, quem souber o ID de uma assinatura consegue autorizá-la em `/dev/mp-checkout`, e os e-mails e mensagens não saem de verdade. Além disso, o `POST /dev/mp-checkout/decisao` não verifica a origem da requisição (não tem proteção CSRF): um formulário de outro site consegue postar nele. Por isso, nunca publique com nenhum seletor em `simulado`. O bloqueio dos simulados em ambiente publicado fica para a etapa de publicação.

**Turnstile simulado.** Aceita só o token `XXXX.DUMMY.TOKEN.XXXX`, quantas vezes ele for apresentado, e recusa qualquer outro. `chaveDoSite()` devolve a chave de site de teste `1x00000000000000000000AA`. Os dois valores são os de teste documentados pela Cloudflare. Não há acesso à rede.

**E-mail simulado.** Cada e-mail enviado vira uma linha em `email_log`, com o destinatário, o assunto e o corpo em texto (o `html`, opcional, não é guardado). Para ler os últimos e-mails, por exemplo, para abrir um link de convite ou de recuperação de senha:

```bash
docker compose exec postgres psql -U agenda -d agenda_beleza -c "SELECT criado_em, destinatario, assunto, corpo FROM email_log ORDER BY criado_em DESC LIMIT 5"
```

Com outro usuário ou outra base no `.env`, troque `-U agenda -d agenda_beleza` pelos valores de `POSTGRES_USER` e `POSTGRES_DB`.

**Mercado Pago simulado.**
- `criarAssinatura` grava uma assinatura `pendente` em `sim_mp_assinatura`, com o valor do plano, e devolve a `urlCheckout` `${APP_URL}/dev/mp-checkout?assinatura=<id>`.
- **Checkout simulado** (`/dev/mp-checkout?assinatura=<id>`): a página mostra "Assinatura Plim", o valor (R$ 39,99 por mês), os 30 dias grátis e os botões "Autorizar assinatura" e "Desistir". Ela não pede nenhum dado de cartão, funciona só pelo teclado e tem `noindex`. As duas decisões redirecionam (303) para a `urlRetorno` **gravada** na criação da assinatura, com o parâmetro `preapproval_id=<id>`, como o Mercado Pago faz. Nenhum endereço vindo do formulário é usado. "Autorizar" passa a assinatura para `autorizada`, com a próxima cobrança em 30 dias. Uma assinatura que não está pendente não muda.
- A rota `/dev/mp-checkout` (e o `POST` em `/dev/mp-checkout/decisao`) **só existe com `MP_ADAPTER=simulado`**: com outro valor, responde 404 sem consultar o banco. Um ID inexistente ou inválido também dá 404.
- **Disparos dos eventos do provedor:** são funções de controle do adaptador, usadas pelos testes (não há tela para isso). Cada disparo devolve a notificação de webhook no formato do MP (`x-request-id` e `x-signature` com HMAC-SHA256), que `validarWebhook` aceita. O segredo do simulado é `segredo-do-webhook-simulado`, público e sem valor fora daqui.

  ```ts
  import { criarMercadoPagoSimulado } from '@/server/integrations/mercadopago/simulado';

  const mp = criarMercadoPagoSimulado({ appUrl: 'http://localhost:3000' });
  await mp.autorizar(id);                   // pendente → autorizada; próxima cobrança em 30 dias
  await mp.aprovarCobranca(id);             // pagamento aprovado; próxima cobrança + 1 mês
  await mp.falharCobranca(id);              // pagamento recusado; estado e data não mudam
  await mp.cancelar(id);                    // → cancelada
  await mp.forcarErro('cancelarAssinatura'); // a próxima chamada dessa operação, de qualquer processo, lança ErroProvedor sem efeito
  ```

  Um disparo inválido para o estado atual (por exemplo, cobrar uma assinatura pendente) lança `OperacaoInvalidaNoProvedor` sem efeito. Os adiamentos de `adiarProximaCobranca` ficam em `sim_mp_adiamento` (`listarAdiamentos(id)`). `urlAtualizarMeioPagamento(id)` (D-042) devolve a URL do checkout simulado e não tem efeito; numa assinatura `cancelada` lança `OperacaoInvalidaNoProvedor`.

**WhatsApp simulado.** Cada chamada de `enviarModelo` vira uma linha em `sim_whatsapp_chamada`, com o destinatário, o modelo, os parâmetros, a chave de idempotência e o resultado, inclusive as que falham. O simulado **não** deduplica (isso é da fila de mensagens). Para forçar falhas:

```ts
import { criarWhatsAppSimulado } from '@/server/integrations/whatsapp/simulado';

const wa = criarWhatsAppSimulado();
await wa.forcarFalhas(2, 'temporaria');   // as 2 próximas chamadas, de qualquer processo, lançam ErroEnvioTemporario
await wa.forcarFalhas(1, 'permanente');   // a seguinte lança ErroEnvioPermanente
await wa.listarChamadas({ chaveIdempotencia: 'reserva:lembrete:0' });
```

Cada falha forçada é consumida por uma única chamada, mesmo com envios concorrentes. As falhas pendentes ficam em `sim_whatsapp_falha_forcada`.

**Limpeza das tabelas dos simulados.** Desde a D-056 o `email_log` guarda também os avisos enviados às clientes. As tabelas `sim_*` guardam e-mails de gestores e telefones e nomes de clientes, e não entram na anonimização. Para esvaziá-las, **só na base local de desenvolvimento ou de teste** (o comando é destrutivo e não deve ser usado em nenhuma outra base):

```bash
docker compose exec postgres psql -U agenda -d agenda_beleza -c "DELETE FROM sim_mp_pagamento; DELETE FROM sim_mp_adiamento; DELETE FROM sim_mp_assinatura; DELETE FROM sim_mp_erro_forcado; DELETE FROM sim_whatsapp_chamada; DELETE FROM sim_whatsapp_falha_forcada;"
```

A ordem importa: pagamentos e adiamentos antes das assinaturas. A alternativa é `docker compose down -v`, que apaga o volume inteiro. As bases dos testes de integração são descartadas ao fim de cada execução e não precisam de limpeza.

## Fila de jobs e worker

O worker (`src/worker/main.ts` → `src/worker/iniciar.ts`) é um processo separado do Next.js, ligado ao mesmo banco. Ele consome a fila do [pg-boss](https://github.com/timgit/pg-boss) (versão fixada `12.38.0`), que fica no schema **`pgboss`**, separado do `public` gerido pelo Prisma. Nenhuma migração Prisma toca em `pgboss`.

- **Quem instala:** só o worker cria e migra o schema `pgboss` (no `start()`) e cria as filas. A app nunca o faz: antes do primeiro início do worker, enfileirar falha com `ErroFilaIndisponivel` (motivo `schema_ausente` ou `fila_inexistente`).
- **Filas** (`src/server/queue/filas.ts`, contratos; `src/worker/handlers/`, um arquivo por fila; `src/worker/handlers/registry.ts`, a lista):

  | Fila | Política | Payload | Agendamento (UTC) | Situação |
  |---|---|---|---|---|
  | `exemplo` | `standard` | `{ esperaMs?: 0..60000 }` | — | funcional (verificação manual) |
  | `whatsapp-reserva` | `exclusive`, chave obrigatória (`reserva:tipo:revisao`) | `{ mensagemId: uuid }` | — | funcional (D-024, ver "Mensagens para a cliente") |
  | `assinatura-prazos` | `exclusive` | `{}` | `*/5 * * * *` | stub (E6.3) |
  | `reconciliar-mensagens` | `exclusive` | `{}` | `* * * * *` | funcional (D-024) |
  | `lembretes` | `exclusive` | `{}` | `*/5 * * * *` | funcional (D-056, ver "Mensagens para a cliente") |
  | `aviso-remarcacao` | `exclusive` | `{ salaoId, remarcacaoId }` | — | funcional (D-058): e-mail ao gestor |

  No início, o worker cria as filas que faltam, recusa iniciar se a política de uma fila existente divergir (`worker.falha_inicio`, `motivo: politica_divergente`; a política é imutável), aplica o retry do ambiente (`updateQueue`), registra um consumidor por fila e sincroniza os agendamentos: cria ou atualiza os crons e remove os que não estão mais no registro. Reiniciar não duplica nada.
- **Enfileirar** (`enfileirar(fila, payload, { chave })` de `src/server/queue/client.ts`):
  - **só depois do commit** da transação de negócio. O cliente tem conexão própria (pool de 2), não aceita transação e não participa dela;
  - o payload é validado antes de qualquer I/O: objeto estrito só com IDs (UUID), sem dados pessoais. Campo extra, id inválido ou payload que não é objeto lançam `ErroPayloadInvalido`, sem criar job;
  - `chave` vira a `singletonKey`. Nas filas `exclusive`, enquanto houver um job com a mesma chave em `created`, `retry` ou `active`, um novo `enfileirar` devolve `{ criado: false, motivo: 'chave_em_uso' }`; depois que ele termina (concluído ou falho), a chave pode ser usada de novo. Sem chave, uma fila `exclusive` aceita um job pendente por vez (é o que impede varreduras sobrepostas nos crons). A deduplicação definitiva das mensagens fica no banco de domínio (`UNIQUE (reserva_id, tipo, revisao)`, D-024);
  - falha de banco ou de schema vira `ErroFilaIndisponivel`, sem URL nem senha, e o cliente não tenta de novo.
- **Novas tentativas** (valem para todo job, inclusive os dos crons; padrões no `.env.example`):

  | Variável | Faixa | Padrão | Significado |
  |---|---|---|---|
  | `QUEUE_RETRY_LIMIT` | 0 a 20 | `4` | novas tentativas depois da 1ª execução (4 = 5 execuções no total) |
  | `QUEUE_RETRY_DELAY_SECONDS` | 1 a 3600 | `30` | atraso `d` antes da 1ª nova tentativa |
  | `QUEUE_RETRY_BACKOFF` | `true`/`false` | `true` | backoff exponencial com jitter |

  Com backoff, a k-ésima espera fica entre `d·2^(k−1)` e `d·2^k` segundos. Com os padrões: [30, 60], [60, 120], [120, 240] e [240, 480] s, ou seja, de 7,5 a 15 min até a falha definitiva. Sem backoff, todas as esperas valem `d`. Valor inválido faz `check-env` e o worker falharem na inicialização nomeando a variável. A falha de um job não derruba o worker: esgotadas as tentativas, o job fica `failed`, consultável por id até a retenção.
- **Encerramento:** no SIGTERM ou SIGINT, o worker para de buscar jobs e espera até **25 s** os que estão em andamento (`stop({ graceful: true, timeout: 25000 })`); um 2º sinal é ignorado. Se todos concluírem, sai com 0 (`worker.encerrado`). Se o prazo estourar, sai com 1 (`worker.encerramento_forcado`): o job interrompido volta para nova tentativa e **consome uma tentativa**, então os handlers reais precisam ser idempotentes. O compose usa `stop_grace_period: 30s`.
- **Eventos de log** (uma linha JSON com `em` em UTC; nunca o payload, a `DATABASE_URL` ou credenciais): `worker.adaptadores`, `worker.iniciado` (lista de filas), `worker.heartbeat` (a cada 30 s), `worker.exemplo_iniciado`, `worker.job_concluido` e `worker.job_falhou` (fila, id, tentativa e, na falha, nome e mensagem do erro), `worker.erro_fila` e `worker.aviso_fila` (erros e avisos do pg-boss, inclusive queda de conexão: o worker continua e volta a buscar quando o banco responde), `worker.encerrando`, `worker.encerrado`, `worker.encerramento_forcado`, `worker.erro_encerramento`, `worker.ambiente_invalido` e `worker.falha_inicio` (saída 1). Na app, um erro do pg-boss vira `fila.erro`.
- **`application_name`:** as conexões aparecem em `pg_stat_activity` como `agenda-beleza:worker` e `agenda-beleza:app`. Se a `DATABASE_URL` trouxer `?application_name=…`, ele vence o do pg-boss e esses nomes somem do diagnóstico: não o use nas URLs.
- **Retenção (padrões do pg-boss):** um job `active` expira em 15 min, um job em `created`/`retry` é apagado em 14 dias e um job encerrado é apagado 7 dias depois. A limpeza é feita pelo worker em execução: com o worker parado, nada é apagado. O histórico de tentativas das mensagens não vem do pg-boss (é do domínio: `mensagem_tentativa`, D-024).

### Verificar o worker manualmente

- **Sem Docker:** `npm run worker` num terminal e `npm run fila:exemplo -- 3000` em outro. O log mostra `worker.exemplo_iniciado` e, 3 s depois, `worker.job_concluido`. Ctrl-C encerra com 0.
- **Encerramento gracioso no compose (CA-4 da D-008):**
  ```bash
  docker compose up -d --wait
  docker compose exec worker node dist/scripts/enfileirar-exemplo.js 20000   # job de 20 s
  docker compose logs -f worker      # espere worker.exemplo_iniciado; depois, em outro terminal:
  time docker compose stop worker    # menos de 30 s
  docker compose ps -a worker        # Exited (0)
  ```
  O log termina com `worker.encerrando`, `worker.job_concluido` e `worker.encerrado`.

### Conexões, privilégios e upgrade

- **Conexões em produção:** o pool do pg-boss usa conexões do mesmo cluster que o Prisma. Mantenha `instâncias_app × (10 + 2) + worker × (10 + 4) + 3 ≤ max_connections − superuser_reserved_connections − reserved_connections` (10 = Prisma por processo; 2 e 4 = pg-boss na app e no worker; 3 = `migrate deploy`, psql e administração). No compose (97 utilizáveis): 1 app + 1 worker = 29. Esta versão prevê **um** worker por banco.
- **Privilégios:** o papel do worker precisa de `CREATE` no database (ele cria o schema `pgboss` e fica dono dele). Com um papel único para app e worker (compose e v1), nada mais é necessário. Com papéis separados:
  ```sql
  GRANT CREATE ON DATABASE <base> TO <papel_worker>;
  -- depois do 1º start do worker (o schema precisa existir):
  GRANT USAGE ON SCHEMA pgboss TO <papel_app>;
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO <papel_app>;
  ALTER DEFAULT PRIVILEGES FOR ROLE <papel_worker> IN SCHEMA pgboss
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO <papel_app>;
  ```
  O papel da app não precisa de `CREATE` nem de ser dono de nada em `pgboss`.
- **Upgrade do pg-boss:** a versão é exata (o `config.test.ts` confere `package.json` e lock) porque o `start()` do worker migra o schema `pgboss` sozinho, e o cliente da app (`migrate: false`) exige a mesma versão de schema. Toda mudança de versão é uma demanda própria, revisada pelo DBA: comparar `pgboss.schema` do `package.json` do pacote novo com o antigo; se mudar, ler o SQL de `getMigrationPlans(schema, versãoAtual)` (locks e tempo em volume), trocar app e worker **juntos** (mesma imagem) e documentar a reversão com `getRollbackPlans(schema, versãoNova)`, aplicada antes de voltar à imagem anterior. Evidência: `SELECT version FROM pgboss.version` antes e depois, e o `tests/integration/worker/schema.test.ts` verde.
- **Reverter numa base local:** `docker compose down -v`. `DROP SCHEMA pgboss CASCADE` (com o worker parado) remove só a fila, sem tocar em `public`.

## Mensagens para a cliente (outbox, envio, tentativas e backoff)

Pipeline da D-024 (E7.1), com os canais da D-056. O pipeline não tem tela nem rota próprias: as demandas de reserva (E3.2, E3.4, E3.5), de avaliação (E4.5), de anonimização (E5.2), de situação (E7.3) usam as funções abaixo (o super admin usa `reenviarMensagemAdmin`, D-045). O envio é do worker, que por isso precisa das mesmas `EMAIL_ADAPTER`, `SMTP_*`, `EMAIL_FROM` e `APP_URL` da app. Os dois canais são ligados por `WHATSAPP_ADAPTER=real` e `EMAIL_ADAPTER=real` (ver "Credenciais para os serviços reais"); o padrão local é `simulado`.

- **Canal por tipo (D-056):**

  | Evento | Canal | Sem e-mail cadastrado |
  |---|---|---|
  | Reserva criada | nenhum: a confirmação é a própria tela | — |
  | `lembrete` | WhatsApp até `LIMITE_LEMBRETES_WHATSAPP_MES` (300, em `src/config/lembretes.ts`) por salão e por mês civil no fuso do salão; acima disso, e-mail | acima do limite, `nao_enviada` / `limite_mensal` |
  | `remarcacao`, `cancelamento`, `convite_avaliacao` | e-mail | `nao_enviada` / `sem_email` |

  O canal é decidido no registro, gravado em `mensagem.canal` e não muda depois. O endereço é o da cliente no momento do envio. A falta de e-mail nunca impede a operação: o detalhe da reserva mostra o motivo, para a equipe avisar por telefone. Dois lembretes registrados ao mesmo tempo na borda do limite podem passar juntos: a trava é de custo, não exata.
- **Linhas antigas:** `confirmacao` não é mais registrada (`registrarMensagem` recusa com `RangeError`); uma `confirmacao`, `remarcacao`, `cancelamento` ou `convite_avaliacao` de WhatsApp ainda na fila termina `nao_enviada` / `canal_desativado`, sem chamar o provedor.
- **Contato do salão:** todas as mensagens dizem com quem falar para mudar algo: o WhatsApp do salão, senão o telefone, senão a página `APP_URL/<slug>`. O lembrete por WhatsApp leva também o link individual para remarcar (D-058, `gerarLinkRemarcacao`), como `<número> ou mude pelo link <link>`; ele vale até 2 horas antes e só falta quando a reserva já não pode mudar por ele. Os e-mails não levam o link, porque o e-mail da cliente não é verificado.

- **Tipos e chave:** `remarcacao`, `cancelamento`, `convite_avaliacao` e `lembrete` (`confirmacao` só em linhas antigas). Uma mensagem por `reserva:tipo:revisao` (`<reservaId>:<tipo>:<revisao>`): é a `UNIQUE` do banco, a `singletonKey` do pg-boss e a chave de idempotência entregue ao adaptador. Revisões: `confirmacao` e `convite_avaliacao` = 0; `remarcacao` e `cancelamento` = `reserva.revisao` (≥ 1: desde a D-050 remarcar um serviço, cancelar um serviço e "Cancelar todos" incrementam a revisão antes de registrar, e `reserva_item.revisao` guarda a revisão da última mudança de cada serviço).
- **Estados:** `pendente` → `enviando` → `enviada`; `falhou` (só sai por reenvio manual); `nao_enviada` (sem consentimento da finalidade, sem e-mail, limite do mês, fora do prazo ou canal desativado); `substituida` (obsoleta ou trocada por evento posterior); `cancelada_anonimizacao` (cliente anonimizada). `enviada`, `nao_enviada`, `substituida` e `cancelada_anonimizacao` são finais.
- **Como a reserva grava a mensagem** (`src/server/mensagens/`): dentro da transação do evento, `registrarMensagem(ctx, { reservaId, tipo }, agora, r)` (outbox: `INSERT … ON CONFLICT DO NOTHING`, sem rede); **depois do commit**, `enfileirarMensagens([...])`, que nunca lança (falha da fila vira o log `mensagem.fila_indisponivel`, só com IDs, e a reconciliação recupera). Desde a D-050 `registrarMensagem` aceita `reservaItemId` (só em `remarcacao`/`cancelamento` de um serviço; nulo na confirmação, no convite e em "Cancelar todos") e não substitui nada: quem chama roda `substituirNaoVigentes`, que marca `substituida` toda `pendente` da reserva que deixou de ser vigente pelo predicado único `PREDICADO_VIGENTE` (`src/server/repos/mensagem.ts`): a confirmação vale enquanto a reserva está `confirmado`; remarcação e cancelamento, enquanto existe serviço com a revisão da mensagem em `confirmado` ou `cancelado`, respectivamente; o convite, enquanto a reserva está `concluido`.
- **Elegibilidade:** `remarcacao` e `cancelamento` exigem consentimento da finalidade `mensagens_reserva`; `convite_avaliacao`, o da finalidade `convite_avaliacao`. Avaliada no registro (nasce `nao_enviada`, sem job) e de novo no envio. Cliente anonimizada nunca recebe.
- **Envio** (`enviarMensagem`, chamado pelo handler `whatsapp-reserva`): três tempos curtos e **nenhuma transação aberta durante a chamada ao adaptador**: reivindica `pendente → enviando` (atômico, só uma execução vence), lê reserva/serviços/salão/cliente e confere se a mensagem ainda é vigente; chama a porta; fecha a tentativa e o estado. Cada chamada ao adaptador é uma linha em `mensagem_tentativa`. O telefone ou e-mail é o da cliente no momento do envio e os parâmetros vêm da reserva no fuso do salão. Cada serviço aparece com horário, nome e profissional ("09:00 Escova com Ana"), em ordem de início: o lembrete lista os confirmados; a remarcação e o cancelamento, os da revisão da mensagem (textos em `src/server/mensagens/emails.ts`, sem nome nem telefone da cliente).
- **Tentativas e backoff:** falha temporária (`ErroEnvioTemporario`, erro desconhecido ou `NaoImplementado`) devolve a mensagem a `pendente` e o handler lança um erro fixo para o pg-boss reagendar com `QUEUE_RETRY_LIMIT`/`QUEUE_RETRY_DELAY_SECONDS`/`QUEUE_RETRY_BACKOFF`; esgotadas as tentativas (`retryLimit + 1` do próprio job) vai a `falhou` e o job termina `completed`. Falha permanente (`ErroEnvioPermanente`, endereço inválido ou recusado pelo servidor de e-mail) vai a `falhou` na hora. Credencial de e-mail recusada é temporária: é falha do operador. Nada disso altera a reserva.
- **Reconciliação** (cron de 1 min, só olha `mensagem`; prazos em `src/server/mensagens/config.ts`, sem variável de ambiente): `pendente` com `atualizado_em` há mais de **2 min** é reenfileirada com a mesma chave (se já há job, nada se faz); `enviando` há mais de **5 min** vira `falhou/resultado_incerto` (o envio pode ter ocorrido: **nunca** reenvia sozinha). Lotes de 100, mais antigas primeiro. Um sucesso tardio do adaptador corrige `resultado_incerto` para `enviada`. O prazo de 5 min fica acima do timeout máximo do adaptador real (60 s, E7.2) e abaixo da expiração de 15 min do job.
- **Lembrete (D-056):** o cron `lembretes` (5 min, worker) lembra a cliente `LEMBRETE_ANTECEDENCIA_HORAS` antes do primeiro serviço confirmado (inteiro de 1 a 72, padrão 24; use 24, 48 ou 72, porque outro valor pode avisar de madrugada).
  - **Quando cria:** um por reserva e por revisão, enquanto o início estiver entre a antecedência e a antecedência menos 3 h (tolerância a paradas do worker). Reserva marcada ou remarcada com menos de antecedência + 3 h (27 h no padrão) não recebe lembrete. Remarcar para longe gera um lembrete novo; cancelar só um serviço, não. Lotes de 500 por execução.
  - **Conteúdo:** `salao`, `data`, `itens` e `contato`, só com os serviços ainda confirmados no momento do envio.
  - **Consentimento:** exige o aceite de mensagens da reserva dado na versão `2026-12-31` dos termos ou depois (`VERSAO_COM_LEMBRETE`), a primeira que cita o lembrete. Com aceite anterior, nasce `nao_enviada` com `sem_consentimento_lembrete`; um aceite novo da cliente em outra reserva libera as reservas dela que ainda não foram decididas.
  - **Atraso:** no envio, inclusive em retentativa e no reenvio do super admin, um lembrete que passou da janela termina `nao_enviada` com `fora_do_prazo`, sem chamar o provedor.
  - **Log:** `lembrete.varredura` (contagens) e `lembrete.registro_falhou` (só ids).
  - **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/mensagens/lembretes-concorrencia.test.ts tests/integration/mensagens/lembretes.test.ts || break; done`.
- **Reenvio manual:** `reenviarMensagem(ctx, mensagemId, agora)` aceita só `falhou` e ainda vigente do salão do contexto; volta a `pendente` (mantém as tentativas) e enfileira depois do commit. Devolve `reenfileirada` ou `recusada` (`nao_falhou`, `obsoleta`, `cliente_anonimizada`). Quem pode chamar (e a auditoria do super admin) é decisão da E7.3/E8.3: a função não verifica papel. `mensagensDaReserva(ctx, reservaId)` devolve a situação (sem destinatário, parâmetros nem id do provedor).
- **Link do convite de avaliação:** nunca é gravado (nem em `parametros`, tentativa, log, erro ou payload do job). O handler recebe um `GeradorLinkAvaliacao` e só o mantém em memória até a chamada ao adaptador. O gerador é injetado em `src/worker/handlers/whatsapp-reserva.ts` (D-032); sem ele o convite terminaria `falhou` com `link_indisponivel` (reenviável). No modo simulado o corpo do e-mail, com o link, fica em `email_log`.
- **Log:** só `mensagemId`, `tipo`, `revisao`, `tentativa`, `estado` e `erroCodigo` (eventos `mensagem.enviada`, `mensagem.tentativa_falhou`, `mensagem.encerrada`, `mensagem.nao_reivindicada`, `mensagem.nao_encontrada`, `mensagem.fechamento_ignorado`, `mensagem.reconciliacao` com contagens). Nunca telefone, e-mail, nome, parâmetros, link nem a mensagem crua de um erro.
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/mensagens/concorrencia.test.ts tests/integration/mensagens/idempotencia.test.ts tests/integration/mensagens/substituicao.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/mensagens src/lib/format.test.ts || break; done`.

## Criação de reserva (serviço de domínio)

Entrega da D-025 (E3.2), com o modelo por serviço da D-050 (E3.6). A reserva manual da equipe (E3.4, ver "Reserva manual e encaixe") e a página pública (E4.1/E4.2) chamam `criarReserva(ctx, entrada, deps?)` (`src/server/reservas/criar-reserva.ts`, sem `'use server'` e sem `next/*`).

- **Entrada (D-050):** `itens: { servicoId, profissionalId, inicio }[]` (1 a 10, sem serviço repetido). Cada serviço vira um item com profissional, início, fim (`inicio + duração`), `ocupado_ate` (`fim + intervalo`), status e encaixe próprios; todos na mesma data local do salão, sem sobreposição entre si (outra data: `invalido`; cruzamento: `horario_indisponivel` com causa `entre_itens`). `reserva.status`, `inicio` e `fim` são derivados dos itens (`derivarReserva`, `src/server/reservas/itens.ts`). Migração `20261127000000_reserva_item_autonomo` (ver "Migrações" e o cabeçalho do arquivo, com guarda e reversão manual): pare app e worker antes de aplicá-la.

- **Resultado discriminado, nunca exceção de negócio:** `criada`, `repetida`, `horario_indisponivel` (causa `revalidacao`, `entre_itens` ou `23P01`, com os índices dos itens que falharam), `servico_indisponivel`, `profissional_indisponivel`, `invalido` (campos `itens`, `nome`, `telefone`, `chave` e `porItem[k]`), `consentimento_ausente`, `chave_reutilizada`, `recusado` (motivo da E4.2) e `salao_indisponivel`. Só 401/403/404 são `ErroDeDominio`; `RangeError` é erro de programação (`agora` inválido, `encaixe` no público).
- **O que grava, numa só transação (tudo ou nada):** cliente (`upsertCliente`, por salão + telefone E.164), reserva `confirmado` com `revisao 0` (envelope dos itens), itens `confirmado` num único `INSERT` com o **snapshot** de preço e duração lido sob trava e consentimento (D-023). Nenhuma mensagem é registrada nem enfileirada (D-056): a confirmação é a própria tela.
- **Revalidação no servidor:** dentro da transação, com UMA chamada a `consultarDisponibilidadePorServico` (D-050; substitui `consultarDisponibilidade` da D-018) sobre o leitor da transação, com os demais itens como já escolhidos: funcionamento do salão, jornada, bloqueios, grade, antecedência, janela e intervalo. Não há segunda implementação da regra. O `encaixe` (`modo: 'encaixe'`, só equipe) pula essa revalidação, mas mantém as travas, `inicio >= agora` e a constraint; os motivos de encaixe de todos os itens são decididos em lote (`decisor-encaixe.ts`).
- **Conflito de horário:** o banco decide. O `23P01` da exclusion `reserva_item_sem_sobreposicao` (por profissional sobre os itens, desde a D-050; reconhecido por SQLSTATE **e** nome, depois do rollback) vira `horario_indisponivel` com `causa: '23P01'` e `itens: []`. A segunda exclusion, `reserva_item_mesma_reserva_sem_sobreposicao`, é só defesa em profundidade e nunca é traduzida (se disparar, é defeito).
- **Idempotência:** `chaveRequisicao` (UUID do formulário público) com `UNIQUE (salao_id, chave_requisicao)`: a repetição devolve `repetida` com o mesmo `id` sem revalidar; chave de outra reserva (outro conjunto de serviço, profissional e horário) devolve `chave_reutilizada` sem expor nada.
- **Ordem de travas** (sem ciclo; E3.5 deve repeti-la): salão `FOR SHARE` → profissional `FOR NO KEY UPDATE` (D-050: todos os profissionais dos itens, em ordem de id) → serviços `FOR SHARE` por `id` (com os vínculos dos pares serviço × profissional) → cliente (upsert) → reserva → itens → consentimento → mensagem. O salão `FOR SHARE` não conflita com outras reservas, só com quem grava regras, slug, perfil ou funcionamento. O profissional é tomado com `FOR NO KEY UPDATE` (DEF-1): serializa as reservas do mesmo profissional e evita o `40P01` dos speculative tokens do `ON CONFLICT` com a exclusion; E3.4/E3.5 devem fazer o mesmo em todo comando que insira ou atualize `reserva` para status ocupante (criar, reagendar, voltar a `confirmado`); cancelar pode manter `FOR SHARE`.
- **Risco aceito:** a exclusion constraint **não cobre `bloqueio`**, e criar um bloqueio só toma `FOR KEY SHARE` no profissional. Um bloqueio criado entre a revalidação e o INSERT pode coexistir com a reserva. Não se trava para não serializar a agenda; a tela de bloqueios já mostra as reservas cobertas.
- **Pontos de extensão:** `deps.antesDaReserva` (E4.2: limite de reservas futuras, entre o upsert e o INSERT), `deps.politica` (E6.4: estado da assinatura; hoje `permitirTudo`) e `deps.enfileirar`. `deps.aposRevalidar` é só de teste (barreira de concorrência) e nada em produção o define.
- **Log:** evento `reserva.criar` só com `reservaId`, `salaoId`, `itens` (quantidade; desde a D-050 sem `profissionalId`), `origem`, `modo`, `resultado`, `causa` e `repetida`; nunca nome, telefone, chave, aceites nem mensagem do banco.
- **Estabilidade:** `for i in $(seq 10); do npx vitest run --project integration tests/integration/reservas/concorrencia.test.ts tests/integration/reservas/idempotencia.test.ts tests/integration/reservas/travas.test.ts || break; done`; fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/reservas tests/integration/reservas/fuso.test.ts tests/integration/reservas/itens.test.ts || break; done`.

## Página pública do salão e reserva

Entrega da D-026 (E4.1), com o fluxo por serviço da D-050 (E3.6). A cliente (sem conta) abre `/<slug>` no celular, vê o perfil do salão e reserva um ou mais serviços na mesma data, cada um com o profissional e o horário que escolher. Não há migração, variável de ambiente nem dependência nova.

- **Rota:** `src/app/(publico)/[slug]/page.tsx` (dinâmica, `ƒ` no build; `/termos` e `/privacidade` seguem estáticas). O slug é resolvido só por `resolverSalaoPorSlug` (atual ou histórico): **slug histórico responde 308** para `/<slugAtual>` preservando a query; inexistente, malformado, com maiúsculas ou em `SEGMENTOS_RESERVADOS` responde 404 sem consultar o banco. Rotas estáticas têm precedência sobre `[slug]`.
- **Perfil:** nome (`<h1>`), fotos, descrição, serviços, equipe, horário de funcionamento, endereço, contato, formas de pagamento e comodidades. Campo vazio omite a seção; nada interno (e-mail do gestor, ids além dos necessários) é exposto. Não há seção de avaliações (E4.5).
- **Fluxo (cada passo é um GET; o último é uma Server Action):** serviços → dia (14 por página; só dias em que **cada** serviço tem horário) → um passo **por serviço**, na ordem em que foram escolhidos (profissional e horário juntos, com filtro opcional de profissional; só aparecem os que executam aquele serviço, e horários que cruzariam um serviço já escolhido somem) → dados (nome, telefone, e-mail e consentimento da D-023) → confirmação com o roteiro do dia (serviço, profissional, início e fim de cada um e o total). "Alterar" reabre o passo de um serviço com o horário pré-selecionado. O estado vive só na query string (`s` repetido na ordem de escolha, `data`, `de`, `h0`..`h9` = `<profissionalId>_<instante UTC>` por serviço, `f` (filtro), `alterar`, `enviado`, `aviso`); parâmetro inválido volta ao passo anterior, nunca vira 500. Funciona sem JavaScript. Os horários vêm só de `consultarDisponibilidadePorServico` (fuso do salão); a UI não os calcula.
- **Reserva:** `reservarPelaPagina` (`src/server/reserva-publica/servico.ts`) chama `criarReserva` com `modo: 'normal'` (nunca encaixe). `chaveRequisicao` é gerada no render do passo de dados e reenviada em campo oculto: o duplo envio devolve a mesma confirmação. Serviço ou profissional indisponíveis redirecionam para o passo com `?aviso=<código fechado>`; horário tomado no envio devolve, na resposta da ação (nunca na URL), a reescolha só dos serviços que caíram, com os horários atualizados e os dados digitados preservados; erros por campo ficam na resposta, com os valores digitados.
- **"Agendamento indisponível":** `agendamentoDisponivel` (`src/server/reserva-publica/agendamento.ts`, função pura) decide por suspensão manual (`salao.suspenso_manual_em`), pela capacidade `agendar` da tabela única do estado efetivo (D-038, sem lista própria de estados: `pendente`, `suspensa`, `encerrada` e `cancelada` vencida bloqueiam; `em_teste`, `ativa`, `em_carencia` e `cancelada` vigente permitem; salão sem assinatura é disponível) e ausência de serviço ofertável. Nesse estado a página mostra perfil e fotos, o aviso e nenhum formulário, e a ação recusa antes de qualquer escrita.
- **Pontos de extensão:** `deps.antesDaReserva` (usado pela proteção, ver a próxima seção) e `deps.politica` (E6.4) de `criarReserva`.
- **Demonstração para o E2E:** `/dev/reserva` (`?vista=indisponivel`, `?vista=vazio`, e desde a D-050 `?vista=reescolha`, `?vista=confirmada` e `?vista=conflito`), ligada pela `VITRINE_COMPONENTES=true`, com o mesmo componente, dados em memória e uma ação que só valida (404 com a variável desligada).
- **Testes:** `tests/integration/reserva-publica/` (PostgreSQL real; `http.test.ts` sobe o `next start`, constrói o app se faltar `.next`, e prova o 308 com `fetch(redirect: 'manual')`). Fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/reserva-publica src/app/dev/reserva tests/integration/reserva-publica || break; done`. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/reserva-publica/concorrencia.test.ts || break; done`.

## Proteção da página pública

Entrega da D-027 (E4.2). Sem migração. Módulo `src/server/protecao/` sobre `rate_limit_janela` (`incrementarJanela`, janela fixa em UTC). Ordem na reserva: salão indisponível (não consome cota) → limite por IP → Turnstile → limite por número → transação, com o limite de **3 reservas futuras confirmadas por número e salão** conferido em `antesDaReserva` (depois do upsert que trava a cliente: tentativas paralelas do mesmo número se serializam aí e a segunda enxerga a primeira; a requisição repetida, com a mesma chave, nunca é recusada nem consome o número).

| Variável | Padrão | Efeito |
|---|---|---|
| `TRUSTED_PROXY_HOPS` | `0` | 0 a 10. `0` ignora `X-Forwarded-For`; o App Router não expõe o IP do socket, então **todos caem no balde `desconhecido`** (limite global). Atrás de proxy/CDN, informe quantos (ex.: `1`): vale a N-ésima entrada de `X-Forwarded-For` contada da direita. Valor inválido falha no `check-env` |
| `RATE_LIMIT_SEGREDO` | vazio | HMAC das chaves por número (mínimo 32 caracteres). **Obrigatório com `NODE_ENV=production`**; fora dela há um padrão de desenvolvimento. O compose local traz um valor próprio. Trocá-lo zera as contagens por número |
| `AVALIACAO_SEGREDO` | vazio | HMAC dos links de avaliação enviados por e-mail e dos links para remarcar que vão no lembrete (mínimo 32 caracteres; app e worker). **Obrigatório com `NODE_ENV=production`**; fora dela há um padrão de desenvolvimento. O compose local traz um valor próprio. **Rotação invalida os links de avaliação ainda não usados** (o hash gravado deixa de casar) **e todos os de remarcação** |
| `ADMIN_TOTP_CHAVE` | vazio | chave AES-256-GCM (32 bytes: base64 ou 64 hex; gere com `openssl rand -base64 32`) que cifra os segredos TOTP do super admin (D-034). **Obrigatória com `NODE_ENV=production`**; o compose local traz um valor próprio. **Perder ou trocar a chave invalida todos os TOTP**: reset manual = `UPDATE usuario SET totp_segredo_cifrado = NULL, totp_ativado_em = NULL, totp_ultimo_passo = NULL WHERE papel = 'super_admin'` e novo cadastro no próximo login |
| `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` | vazio | lidas só por `npm run superadmin:criar` (cria o super admin se não existir, imprime `criado` ou `existente`; senha de 12 a 1024 caracteres). Não são exigidas pelo `check-env` |
| `PROTECAO_JANELA_SEGUNDOS` | `900` | janela fixa (60 a 86400); permite rajada de até 2x na virada |
| `PROTECAO_LIMITE_IP_RESERVA` / `_DISPONIBILIDADE` / `_AVALIACAO` / `_DENUNCIA` | `10` / `60` / `5` / `5` | por IP e janela |
| `PROTECAO_LIMITE_NUMERO` | `5` | tentativas de reserva por número e salão na janela |

- **Chaves:** `pub:<escopo>:ip:<sha256(ip)>` e `pub:reserva:tel:<HMAC(RATE_LIMIT_SEGREDO, salaoId:E.164)>`; nunca IP nem telefone em claro. A chamada K+1 é negada.
- **API reutilizável (E4.5, E8.4):** `limitarPorIp(ip, 'avaliacao' | 'denuncia', agora)` devolve `{ permitido: true }` ou `{ permitido: false, reiniciaEm }`; escopos não compartilham contador. O IP vem de `extrairIp(headers, hops)`.
- **Sem 429 HTTP na página:** a página GET e a Server Action não fixam status; o limite aparece como aviso em pt-BR ("Muitas tentativas…") e, na consulta limitada, nenhum horário é calculado. O 429 real só caberia em route handler.
- **Turnstile:** verificação no servidor pela porta, com falha fechada. Simulado: campo `cf-turnstile-response` com o token documentado (campo oculto, funciona sem JavaScript; na vitrine `/dev/reserva` há um seletor para token inválido ou ausente). Real: script oficial com `TURNSTILE_SITE_KEY`; **exige JavaScript**.
- **Limpeza:** o worker apaga de hora em hora (UTC, minuto 17, fila `limpar-rate-limit`) as janelas anteriores a `agora - (maior janela + 1 h)`, em lotes de 1000; idempotente.
- **Efeito colateral aceito:** mais de `PROTECAO_LIMITE_NUMERO` envios idênticos simultâneos do mesmo número, antes de qualquer commit, ficam limitados.
- **Testes:** `tests/integration/protecao/`. Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/protecao/concorrencia.test.ts || break; done`. E2E: `npx playwright test e2e/protecao.spec.ts e2e/protecao-sem-js.spec.ts`.

## Assinatura: início e teste após autorização (E6.1, D-040)

O gestor abre **Assinatura** no menu (`/painel/assinatura`) e toca em "Assinar" (só aparece sem assinatura ou com a assinatura `pendente`). O sistema cria a assinatura `pendente` do salão, cria a assinatura no provedor (o `external_reference` é o `salaoId`; valor e prazo vêm de `src/config/plano.ts`) e leva o gestor ao checkout. Ao voltar, `/painel/assinatura/retorno` **ignora a query string** e consulta o provedor: só uma autorização confirmada por ele inicia o teste, que termina 30 dias **depois da autorização** (não do instante da consulta). Reprocessar o retorno não muda nada. A chamada ao provedor nunca ocorre com transação aberta; iniciar em paralelo deixa uma única assinatura vigente (quem perde a corrida cancela a que criou e vê "tente novamente"). Nenhum dado de cartão trafega ou é gravado.

- Fluxo simulado (`MP_ADAPTER=simulado`): "Assinar" leva a `/dev/mp-checkout`; "Autorizar assinatura" volta ao retorno e o salão passa a `em_teste`.
- Demonstração sem banco: `/dev/assinatura` (veja a seção da D-042 abaixo; com `VITRINE_COMPONENTES=true`).
- Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/assinatura/concorrencia-iniciar.test.ts || break; done` (10 inícios e 10 retornos em paralelo, sem `23505` nem impasse).
- Testes: `tests/integration/assinatura/{repo-iniciar,iniciar,concorrencia-iniciar,seguranca-iniciar}.test.ts`; E2E: `npx playwright test e2e/assinatura.spec.ts e2e/assinatura-sem-js.spec.ts`.

## Assinatura no painel (E6.5, D-042)

`/painel/assinatura` (só o gestor, em **qualquer** estado: a capacidade `assinatura` vale até suspensa e encerrada) é um "extrato de conta" em coluna única: a frase do estado, a data decisiva, o plano (R$ 39,99/mês, de `src/config/plano.ts`), as ações e os últimos 12 pagamentos (data, valor e Aprovado/Recusado, sem ids). Datas só por `formatarData` no fuso do salão; o estado exibido é o efetivo (`decidirEstadoEfetivo`, o mesmo da política operacional) e vem de uma única leitura (`lerTelaAssinatura`).

| Estado | Ação principal | Cancelar |
|---|---|---|
| sem assinatura | Assinar | não |
| `pendente` | Continuar assinatura (checkout) | sim (encerra) |
| `em_teste` | nenhuma | sim (mantém o acesso até o fim do teste, sem cobrança) |
| `ativa` | Atualizar meio de pagamento | sim (acesso até o fim do período pago) |
| `em_carencia`, `suspensa` | Regularizar pagamento | sim (encerra) |
| `cancelada` | nenhuma | não |
| `encerrada` (inclui `cancelada` com o acesso vencido) | Assinar novamente | não |
| suspenso pela administração | nenhuma | não |

- **Cancelar em duas etapas, sem dialog e sem JavaScript:** "Cancelar assinatura" é um link GET (`?cancelar=1`, sem POST nem chamada ao provedor) que abre a confirmação na própria página; só "Sim, cancelar assinatura" faz POST. A ação cancela no provedor **fora de transação** e só então aplica `aplicarEventoAssinatura({ tipo: 'cancelamento' })` (ponto único de mudança de estado). Falha do provedor: "Erro de pagamento: Não foi possível concluir agora. Nada foi alterado; tente novamente." e o estado fica intacto. Se o provedor cancelou e o banco falhou, o gestor vê "tente novamente" (log `assinatura.cancelar_pos_provedor_falhou`); repetir é idempotente e o webhook ou o retorno convergem. Cancelar duas vezes (ou depois do webhook) mostra "Sua assinatura já estava cancelada." sem nova transição.
- **Regularizar / atualizar meio de pagamento:** a porta do Mercado Pago ganhou `urlAtualizarMeioPagamento(id)` (simulado: a URL de `/dev/mp-checkout`, com `forcarErro('urlAtualizarMeioPagamento')`; real: o `init_point` da assinatura no Mercado Pago, D-046). Nada é gravado: o estado só muda por webhook ou pela consulta do retorno (D-040). Em `pendente` reaproveita `iniciarAssinatura`.
- **Assinar novamente:** `iniciarAssinatura` encerra (evento `prazo`) uma `cancelada` com o acesso vencido sob a trava, sem esperar o job, e cria a nova `pendente`; a antiga fica no histórico. Reativar uma `cancelada` dentro do prazo não existe na v1.
- **Segurança:** nenhuma ação recebe id de assinatura (o alvo é sempre a do salão da sessão); o vínculo com o provedor nunca vai à tela; `estadoVisto` (campo oculto da etapa 2) é só dica de UX (valor fora da lista fechada é ignorado; diferente do real → "A assinatura mudou. Atualizamos as informações."). Profissional recebe 403; sem sessão, redireciona a `/entrar`. Nenhum dado de cartão.
- **Migração:** `20261126000000_sim_mp_operacao_atualizar_meio_pagamento` (`ALTER TYPE "sim_mp_operacao" ADD VALUE`, só afeta as tabelas `sim_*`; parecer em `docs/demandas/D-042/dba.md`).
- **Demonstração sem banco:** `/dev/assinatura?situacao=sem_assinatura|pendente|em_teste|ativa|em_carencia|suspensa|cancelada|encerrada|manual`, mais `&cancelar=1` (etapa 2), `&resultado=cancelada|encerrada|ja_cancelada|mudou|erro` e `&historico=0..12` (as ações respondem "Erro de pagamento", sem provedor nem banco).
- **Testes:** `tests/integration/assinatura/{cancelar,cancelar-concorrencia,cancelar-seguranca,regularizar,tela,iniciar-nova,repo-detalhe}.test.ts` (PostgreSQL real e MP simulado), `src/server/assinatura/cancelar-tipos.test.ts`, `src/app/painel/assinatura/*.test.ts(x)` e `src/app/dev/assinatura/page.test.tsx`; E2E: `npx playwright test e2e/assinatura.spec.ts e2e/assinatura-sem-js.spec.ts` (sem banco, 375×812, teclado, axe 4.14.0, sem JavaScript). Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/assinatura/cancelar-concorrencia.test.ts || break; done` (cancelar × cancelar, cancelar × webhook × retorno e cancelar × iniciar, sem impasse nem `23505`). Fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/assinatura src/app/painel/assinatura src/app/dev/assinatura || break; done`.

## Assinatura: webhooks do Mercado Pago (E6.2, D-041)

`POST /api/webhooks/mercadopago` (sem cookie nem CSRF; a origem é validada pela porta `integracoes().mercadoPago`). **URL a cadastrar no Mercado Pago:** `<APP_URL>/api/webhooks/mercadopago`. Em produção, o proxy reverso deve repassar os cabeçalhos `x-request-id` e `x-signature` e o corpo sem alterá-lo (o HMAC do Mercado Pago real usa `data.id` da query, `x-request-id` e `ts`, não o corpo; a porta ainda recebe `corpoBruto`).

Ordem: validar a origem, **persistir** em `webhook_evento` (a chave de deduplicação é o `x-request-id`; só eventos válidos deduplicam, então um evento forjado com o mesmo id não bloqueia o legítimo), consultar o provedor fora de transação e aplicar o efeito só por `aplicarEventoAssinatura`. O estado consultado vence o payload. Nunca é bloqueado por salão suspenso (é do sistema).

| Resposta | Quando |
|---|---|
| 200 `{"ok":true}` | processado, ignorado (assinatura desconhecida, recurso inexistente, pendente), repetido ou outra entrega em andamento |
| 401 `{"erro":"nao_autorizado"}` | origem inválida (registrada como `rejeitado`); também acima de 120 inválidos por minuto (global, sem persistir) |
| 400 / 413 | JSON inválido / corpo acima de 16 KiB (contado em streaming; só metadados são gravados) |
| 503 + `Retry-After: 60` | falha transitória do provedor ou do banco; a linha fica `erro` e a reentrega do MP a reprocessa (também reprocessa `recebido` há mais de 2 min) |

O `payload` guarda só uma lista branca (`id`, `type`, `action`, `live_mode`, `data.id`, `date_created`) com sequências de 13 ou mais dígitos redigidas.

- Como simular: com `MP_ADAPTER=simulado`, as funções de controle do adaptador (`autorizar`, `aprovarCobranca`, `falharCobranca`, `cancelar`) devolvem a notificação assinada; envie-a como `POST` (query `data.id`/`type`, cabeçalhos e corpo dela). Exemplos em `tests/integration/assinatura/apoio-webhook.ts`.
- Estabilidade: `for i in $(seq 10); do npx vitest run --project integration tests/integration/assinatura/webhook-concorrencia.test.ts tests/integration/assinatura/webhook.test.ts || break; done` (3 entregas paralelas, mesmo pagamento em notificações distintas, webhook x retorno x job de prazo, sem `23505` nem impasse).
- Testes: `src/server/assinatura/webhook-{decisao,estatico}.test.ts` e `tests/integration/assinatura/webhook{,-repo,-concorrencia}.test.ts`.

## Somente leitura e página indisponível (E6.4, D-038)

Um salão `pendente`, `suspensa`, `encerrada` (inclui `cancelada` vencida) ou suspenso manualmente fica somente leitura. **Uma única política, no servidor** (`src/server/assinatura/politica-operacao.ts`) lê o estado efetivo do salão (`estadoEfetivoDoSalao`, D-037) e responde `capacidades[capacidade]` da tabela `TABELA_CAPACIDADES` (`src/domain/assinatura/capacidades.ts`, a única fonte). Ela é aplicada em `defineAcao` (toda ação de equipe, inclusive o `POST /api/painel/fotos`), em `criarReserva` (contexto de equipe e público/sistema) e em remarcar/cancelar/marcar status; a UI nunca é o controle.

| Situação | leitura | configurar | agendar | cancelar | assinatura | lgpd |
|---|---|---|---|---|---|---|
| `pendente` | sim | sim | **não** | sim | sim | sim |
| `em_teste`, `ativa`, `em_carencia`, `cancelada` vigente, sem assinatura | sim | sim | sim | sim | sim | sim |
| `suspensa`, `encerrada`, suspensão manual | sim | **não** | **não** | sim | sim | sim |

- **Recusa:** a ação responde `{ ok: false, erro: 'acesso_negado', status: 403 }` (o motivo interno só vai ao log); `criarReserva` pública devolve `salao_indisponivel`. A decisão é tomada antes de qualquer trava ou escrita (a chave de requisição não é consumida). **Falha fechada:** erro ao ler o estado, capacidade desconhecida ou valor não booleano nega (nunca 500) e registra só o `salaoId` (`politica.estado_ilegivel`).
- **O que continua:** cancelar reserva futura (grava a mensagem `cancelamento` no outbox e enfileira depois do commit, mesmo com o salão suspenso), marcar concluído/não compareceu, anonimizar cliente (`lgpd`), toda a leitura (agenda, clientes, configurações, jornada, bloqueios), login e troca de senha, o envio de avaliação por link e a denúncia pública. O super admin (`defineAcaoAdmin`) fica fora da política de salão.
- **Leitura do estado:** um comando por ação (dois em criar/remarcar, que também se protegem quando chamados direto), fora de transação e **sem trava**: a política roda antes das travas e não entra em ciclo com `salao` → `assinatura`. Sem cache entre requisições: a mudança de estado vale na chamada seguinte. Uma reserva já em andamento quando o estado muda pode concluir (risco aceito).
- **Página pública:** `agendamentoDisponivel` deriva de `capacidades.agendar` (sem lista paralela). Salão não operável responde 200 com perfil, fotos, avaliações, serviços e equipe, o aviso "Agendamento indisponível" e nenhum formulário de reserva (só o de denúncia de avaliação).
- **Faixa do painel:** `PanelLayout` renderiza `AvisoDoPlano` (componente servidor em `src/app/painel/_aviso/`, dentro de `Suspense`, antes do conteúdo) com o texto de `avisoDoPlano` (`src/server/assinatura/aviso.ts`) por estado e papel; a data da carência/acesso sai no fuso do salão (`formatarData`). Sem faixa em `em_teste`, `ativa` e sem assinatura. O profissional vê o texto sem a frase de ação ("Fale com o gestor do salão."). Os botões de escrita **não** são ocultados: o servidor recusa. Vitrines `/dev/*` passam `aviso={null}`.
- **Vitrine sem banco:** `/dev/aviso-plano?estado=pendente|em_carencia|cancelada|suspensa|encerrada|manual|ativa|em_teste|sem_assinatura&papel=gestor|profissional` (404 sem `VITRINE_COMPONENTES=true`).
- **Testes:** `npx vitest run src/server/assinatura src/server/reserva-publica src/components/layout` (tabela estados × capacidades, textos, jsdom) e `npx vitest run --project integration tests/integration/politica` (varredura do registro `*.acao.ts` em cada situação, criar/remarcar/cancelar/marcar/anonimizar, página pública, faixa nas páginas do painel, upload de fotos, provas estáticas); `npx playwright test e2e/aviso-plano.spec.ts` (375×812, axe 4.14.0, teclado, sem banco). Fuso: `for tz in UTC America/Sao_Paulo; do TZ=$tz npx vitest run src/server/assinatura src/app/dev/aviso-plano || break; done`. Uma ação nova precisa de capacidade em `defineAcao` e de entrada na tabela da varredura (`tests/integration/politica/varredura.test.ts`), senão a varredura reprova.

## Interface e acessibilidade

Base visual e de navegação (D-009). Toda tela compõe estas peças; não crie cores, fontes, formatadores nem caminhos próprios.

### Tema (`src/app/globals.css`)

Tokens em `:root`, com nomes em pt-BR. **Só o `globals.css` tem literais de cor** (`#rrggbb`, dentro do `:root`). Componentes e layouts usam apenas `var(--…)`, e os testes `src/app/globals.test.ts` e `src/components/conformidade.test.ts` conferem isso.

| Grupo | Tokens |
|---|---|
| Fundo e superfície | `--cor-fundo`, `--cor-superficie`, `--cor-superficie-alt` |
| Texto | `--cor-texto`, `--cor-texto-suave` |
| Bordas | `--cor-borda-controle` (controles, contraste ≥ 3:1), `--cor-borda-sutil` (divisores) |
| Ações | `--cor-primaria`, `--cor-primaria-forte`, `--cor-sobre-primaria`, `--cor-perigo`, `--cor-perigo-forte`, `--cor-sobre-perigo` |
| Foco | `--cor-foco`, `--foco-largura` (3px), `--foco-afastamento` |
| Alertas | `--cor-{info,sucesso,aviso,erro}-{fundo,texto}` |
| Tipografia | `--fonte-titulo`, `--fonte-corpo`, `--texto-sm` … `--texto-3xl`, `--altura-linha` |
| Espaço e forma | `--espaco-1` … `--espaco-16` (base 0,25 rem), `--raio`, `--raio-grande`, `--largura-conteudo`, `--largura-lateral`, `--alvo-minimo` (44 px) |

- Contraste WCAG AA de todos os pares conferido por teste (texto ≥ 4,5:1; bordas de controle e foco ≥ 3:1). Nenhum token do tema interno (todos menos `--cor-inicio-*`) tem matiz em [290°, 360°) com saturação ≥ 20% (sem rosa genérico).
- **Ponto de quebra único:** `@media (min-width: 48rem)` (768 px), mobile-first. Nenhuma outra media query de largura é aceita.
- Foco visível por `:focus-visible` (contorno de 3 px). Nunca use `outline: none`/`0`. `prefers-reduced-motion: reduce` desliga transições.

### Fontes

| Uso | Família | Arquivo (`src/app/_fontes/`) | Origem | sha256 |
|---|---|---|---|---|
| Títulos | Fraunces (variável) | `fraunces-latin-opsz-normal.woff2` | `@fontsource-variable/fraunces@5.3.0` | `7234ed86…e0d783` |
| Corpo e controles | Source Sans 3 (variável) | `source-sans-3-latin-wght-normal.woff2` | `@fontsource-variable/source-sans-3@5.3.1` | `19143dca…60c7d5` |
| Página inicial `/`, inteira | Outfit (variável) | `outfit-latin-wght-normal.woff2` | `@fontsource-variable/outfit@6.0.0` | `9e30df84…998ccc` |

As três têm licença SIL OFL 1.1 (`OFL-Fraunces.txt`, `OFL-SourceSans3.txt` e `OFL-Outfit.txt`, ao lado dos arquivos). Elas são carregadas por `next/font/local` (`src/app/fontes.ts`; a Outfit, em `src/app/(inicio)/fonte.ts`, para as telas internas não a baixarem), então o build não acessa servidor de fontes. Os pacotes **não** ficam instalados. Para atualizar, extraia os arquivos numa pasta temporária vazia e confira o sha256, que `src/app/fontes.test.ts` e `src/app/(inicio)/fonte.test.ts` verificam:

```bash
npm pack @fontsource-variable/fraunces@5.3.0 @fontsource-variable/source-sans-3@5.3.1
mkdir -p fraunces sourcesans   # o -C do tar exige a pasta existente
tar -xzf fontsource-variable-fraunces-5.3.0.tgz -C fraunces      # package/files/fraunces-latin-opsz-normal.woff2 + package/LICENSE
tar -xzf fontsource-variable-source-sans-3-5.3.1.tgz -C sourcesans  # package/files/source-sans-3-latin-wght-normal.woff2 + package/LICENSE
sha256sum fraunces/package/files/fraunces-latin-opsz-normal.woff2 sourcesans/package/files/source-sans-3-latin-wght-normal.woff2
```

### Página inicial (`src/app/(inicio)/`)

A `/` tem paleta e fonte próprias; as telas internas continuam no tema acima. Cada parte da marca muda em um só lugar:

| O que trocar | Onde |
|---|---|
| Nome | `siteConfig.name`, em `src/lib/site.ts`; vale para o produto todo (telas, e-mails, autenticador, Mercado Pago, Termos) |
| Título da aba da `/` | `siteConfig.nomeCompleto`, em `src/lib/site.ts` |
| Frase que abre toda confirmação de horário | `siteConfig.confirmacao`, em `src/lib/site.ts` (página inicial e confirmação da reserva) |
| Título principal e descrição | `siteConfig.inicio`, em `src/lib/site.ts` |
| Cores | tokens `--cor-inicio-*`, em `src/app/globals.css` (nome por papel; `sobre-*` é o texto do fundo de mesmo nome) |
| Fonte | `src/app/(inicio)/fonte.ts` e o arquivo em `src/app/_fontes/` |
| Palavra desenhada e letra p com estrela | `src/lib/marca.ts` (só a geometria); `PalavraDaMarca`, em `src/components/layout/`, desenha a palavra na `/` e nos cabeçalhos internos |
| Ícones da aba e do celular | gerados: `npm run icones` (abaixo) |
| Mascote das dúvidas | `src/app/(inicio)/plim-atendendo.svg` |

Trocar o nome também exige rever a concordância ("o", "no", "do"), publicar nova versão dos Termos (`src/config/termos.ts`) e redesenhar a palavra e os ícones.

**Ícones:** `src/app/icon.svg`, `favicon.ico` (16 e 32 px) e `apple-icon.png` (180 px) não são editados à mão. Depois de mudar `src/lib/marca.ts` ou as cores `--cor-inicio-{principal,sobre-principal,destaque}`, rode `npm run icones` (usa o Chromium do Playwright: `npx playwright install chromium`) e versione os três arquivos. `src/lib/marca.test.ts` falha se `icon.svg` não bater com a fonte.

Os contrastes da paleta atual e de uma alternativa são conferidos em `src/app/globals.test.ts`. Preço, promoção e dias de teste vêm de `src/config/plano.ts`.

### Formatação (`src/lib/format.ts`)

Fonte única de formatação de exibição. Um teste recusa `Intl.NumberFormat` e `toLocale*String` em `src/`, e `Intl.DateTimeFormat` nas camadas de exibição. `src/server` pode usar `Intl.DateTimeFormat` para cálculo.

- `formatarMoeda(centavos)` → `R$ 79,00` (U+00A0 depois de `R$`, aritmética inteira; negativo, fração e não finito lançam `RangeError`). `formatarMoedaSemSimbolo(centavos)` → `79,00` (valor inicial do campo de preço).
- `formatarDuracao(minutos)` → `45 min`, `1 h`, `1 h 30 min` (inteiro maior que zero). `formatarLista(nomes)` → `A`, `A e B`, `A, B e C`.
- `formatarData`, `formatarHora` e `formatarDataHora(instante, fuso?)` → `dd/mm/aaaa`, `HH:mm` e `dd/mm/aaaa HH:mm`, no fuso IANA do salão (padrão `FUSO_PADRAO = 'America/Sao_Paulo'`, igual ao `@default` de `salao.fuso`), independentes do `TZ` do processo.
- `formatarDeslocamentoUtc(instante, fuso?)` → `UTC−03:00`.

### Componentes (`src/components/ui/`, sem barril)

Importe cada um pelo caminho: `@/components/ui/Button`, `Field`, `Select`, `Checkbox`, `ConfirmDialog`, `Alert`, `EmptyState`, `ErrorState`, `DataList` e `SlotGrid`.

- `Button`: variantes `primaria`, `secundaria`, `perigo` e `discreta`; `type="button"` por padrão; `ocupado` (com `disabled` e `aria-busy`); `desabilitadoFocavel` (`aria-disabled`, continua focável e bloqueia o clique).
- `Field`, `Select` e `Checkbox`: rótulo associado, `ajuda`, `erro` (com `aria-invalid`, `aria-describedby` e "Erro:" visível) e `obrigatorio` (escrito no rótulo).
- `ConfirmDialog`: `<dialog>` nativo com `showModal()`; foco inicial em Cancelar; ciclo de foco explícito; Esc cancela; clique no fundo não fecha; `onConfirmar` assíncrono deixa o diálogo ocupado e chama a ação uma vez; o foco volta à origem (ou ao `main`).
- `Alert` (`erro` com `role="alert"`, demais com `role="status"`), `EmptyState` e `ErrorState` (só recebem texto, nunca o `Error`).
- `DataList`: tabela semântica que empilha as linhas abaixo de 48 rem. **Limitação conhecida:** o Safari remove a semântica de tabela quando `tr`/`td` mudam de `display`. Chromium e Firefox preservam. Na v1, o `DataList` é usado só no painel da equipe.
- `SlotGrid`: rádios nativos num `fieldset`, com uma parada de Tab por grupo e setas para mudar a seleção. Mostra só os instantes recebidos (UTC), em `HH:mm` no fuso do salão. Rótulos repetidos (fim de horário de verão) ganham o deslocamento UTC.

### Layouts e navegação

- `@/components/layout/PublicLayout`: `variante="plataforma"` (padrão: Entrar e Criar conta) ou `variante="salao"` com `nomeSalao` (sem links de equipe). Rodapé com Termos de Uso e Política de Privacidade.
- `@/components/layout/PanelLayout`: props `papel` (`gestor` | `profissional`, vindo da sessão no servidor), `nomeSalao`, `caminhoAtual?` (padrão `usePathname()`) e `areaUsuario?`. Um papel inválido não mostra nenhum item. A navegação por papel é só interface: a autorização continua no servidor.
- `@/components/layout/AdminLayout`: navegação do super admin, com `caminhoAtual?`, `areaUsuario?` e `rotuloArea?`.
- Os três têm o link "Pular para o conteúdo" (1º focável), `header`, `nav` com nome próprio e um `main#conteudo` com `tabindex="-1"`. Abaixo de 48 rem, a navegação do painel e do admin fica atrás do botão "Menu" (um *disclosure*, que não prende o foco).
- `src/config/navegacao.ts` é a fonte única dos caminhos (`ROTAS`, com funções que codificam parâmetros), da navegação por papel (`NAVEGACAO_PAINEL`, `NAVEGACAO_ADMIN`, `itensDoPainel`) e do item ativo (`itemAtivo`). `SEGMENTOS_RESERVADOS` lista os primeiros segmentos de rota (`painel`, `admin`, `entrar`, …, `api`, `_next`). **E1.1/E2.5 devem recusar ou desviar slugs de salão que colidam com eles.** Toda pasta nova de primeiro nível em `src/app` precisa entrar em `ROTAS` (um teste confere).

### Vitrine `/dev/componentes` e E2E de acessibilidade

- A vitrine mostra todos os componentes, variantes e estados, com dados fictícios. O layout é escolhido por `?layout=publico|publico-salao|painel|admin&papel=gestor|profissional&caminho=/painel/…`.
- Ela só responde com `VITRINE_COMPONENTES=true` no processo do servidor, lido na requisição, ou em `next dev`. Sem isso, inclusive na imagem Docker e no `next start` padrão, responde **404**. O mesmo build serve os dois casos. Valores diferentes de `true`/`false` (`TRUE`, `1`) fazem o `check-env` recusar o ambiente na inicialização. Nunca ligue a variável em produção.
- O `playwright.config.ts` liga a variável no `webServer`. Se um `next start` sem a variável já estiver na porta 3000 (o `reuseExistingServer`, fora da CI), o teste falha com a mensagem "ligue VITRINE_COMPONENTES=true no servidor ou libere a porta 3000".
- `e2e/a11y-base.spec.ts` cobre: o menu móvel só pelo teclado; o diálogo com Tab, Shift+Tab, Esc e Enter, e o fundo inerte; as larguras de 320, 375 e 1280 px sem rolagem horizontal; o foco visível e o alcance por Tab de todos os interativos; alvos de 44 × 44 px; o texto a 200%; o movimento reduzido; as fontes aplicadas; e o axe (`@axe-core/playwright` e `axe-core` fixados em 4.14.0, etiquetas WCAG 2.0/2.1 A e AA, zero violações, nenhuma regra desligada).

```bash
npm run build && npx playwright test e2e/a11y-base.spec.ts   # porta 3000 livre
```

## CI

O workflow `CI` (`.github/workflows/ci.yml`, GitHub Actions) roda em todo pull request e em todo push em `main`. São seis jobs independentes e paralelos: a falha de um não esconde o resultado dos outros, e qualquer falha deixa o workflow vermelho. Cada job de Node usa o Node do `.nvmrc` (com cache do npm) e roda `npm ci` → `npm run db:generate` → gate, ou seja, os mesmos comandos da seção "Testes".

| Job (nome do check) | Comando local equivalente | Artefato |
|---|---|---|
| `lint` | `npm run lint` | n/a |
| `typecheck` | `npm run typecheck` | n/a |
| `build` | `npm run build` | n/a |
| `testes` | `docker compose up -d postgres`, `npm run db:migrate:deploy` e `npm run test:coverage` (falha abaixo de 90% de linhas) | `cobertura` (`coverage/`: `index.html`, `lcov.info`, `coverage-summary.json`) |
| `e2e` | `npx playwright install chromium` e `npm run test:e2e` (service `postgres:17`; base `_e2e` com seed recriada a cada execução; uma compilação no job; cache dos navegadores pela versão do `@playwright/test`) | `playwright-report` (relatório HTML) e `playwright-traces` (`test-results/`, só quando um teste falha) |
| `docker` | `docker compose config`, `docker build --target final .` (sem push) e `sh docker/smoke.sh` (sobe o compose do zero com `--build --wait`, exige `GET /api/health` 200 e `Referrer-Policy: strict-origin` em `/confirmar-email` e `/redefinir-senha`; porta 3000 livre). Na CI o job termina com `docker compose down -v` | n/a |

- **Nomes dos checks:** na interface do PR aparecem como `CI / <job> (pull_request)` ou `(push)`. Os seis nomes (`lint`, `typecheck`, `build`, `testes`, `e2e`, `docker`) são os que a proteção de `main` vai exigir. Não os renomeie sem atualizar esta seção e a proteção.
- **Artefatos:** ficam 14 dias no run. Baixe pela aba *Summary* do run, na seção *Artifacts*, ou com `gh run download <id-do-run> -n cobertura -D <pasta fora do repositório>` (ou `-n playwright-report`, `-n playwright-traces`). Os uploads rodam também quando o gate falha.
- **Nenhum segredo necessário:** o workflow não usa `secrets.` e não define nenhum `*_ADAPTER`, então todas as integrações ficam nos adaptadores simulados. A senha `agenda_dev` do service é a de desenvolvimento do `.env.example`, num container descartado ao fim do job. O token do workflow só tem `contents: read`.
- **PostgreSQL da CI:** o service usa `postgres:17`, a mesma imagem de `docker-compose.yml`. Mudar uma exige mudar a outra.
- **Concorrência:** um push novo no mesmo PR (ou em `main`) cancela o run anterior ainda em andamento.
- **Pendência manual (proteção de `main`):** o plano atual do repositório (privado, sem GitHub Pro/Team) não oferece proteção de branch nem rulesets, então um check vermelho **não** impede o merge. A decisão é do responsável pelo repositório: (a) assinar GitHub Pro/Team e exigir os seis checks acima em `main`; (b) tornar o repositório público e exigir os mesmos checks; ou (c) manter a disciplina manual de nunca mesclar com check vermelho.

## Credenciais para os serviços reais

Nenhuma credencial é necessária para rodar ou testar o projeto: tudo funciona com os adaptadores simulados. Elas só são exigidas quando o seletor do serviço vai para `real`. As variáveis ficam no `.env` (declaradas, vazias, no `.env.example`). **Nunca versione valores reais.**

Os seletores são `EMAIL_ADAPTER`, `WHATSAPP_ADAPTER`, `MP_ADAPTER`, `TURNSTILE_ADAPTER` e `STORAGE_ADAPTER` (`simulado` | `real`).

### E-mail transacional (`EMAIL_ADAPTER=real`, SMTP)

Credenciais: um provedor de e-mail transacional com acesso SMTP e um remetente verificado no provedor. Preencha na app **e no worker**: a app envia os e-mails da conta (confirmação, senha, convites) e o worker, os avisos da reserva (D-056).

| Variável | Obrigatória | Conteúdo |
|---|---|---|
| `SMTP_HOST` | sim | servidor SMTP do provedor |
| `SMTP_PORT` | não | porta de 1 a 65535. Padrão: **587**, ou **465** com `SMTP_SECURE=true` |
| `SMTP_SECURE` | não | `true` (TLS implícito, normalmente na 465) ou `false` (padrão: STARTTLS) |
| `SMTP_USER` | em par | usuário SMTP; informe junto com `SMTP_PASSWORD` (os dois ou nenhum) |
| `SMTP_PASSWORD` | em par | senha ou chave SMTP (**credencial**) |
| `EMAIL_FROM` | sim | remetente: `email@dominio` ou `Nome <email@dominio>`. O nome não vem do código: use o do produto (`Plim <…>`) |

- Com usuário e senha e `SMTP_SECURE=false`, a conexão **exige** STARTTLS (`requireTLS`): um servidor que não oferece TLS é recusado, e a senha nunca é enviada em texto claro.
- `enviada` quer dizer aceita pelo servidor SMTP: uma devolução posterior (caixa inexistente) não volta ao sistema. Se a resposta do servidor se perder, o aviso pode chegar duas vezes.
- Os tempos-limite de conexão, saudação, socket e DNS são de 10 s cada. Erros de envio não carregam a senha nem a resposta do servidor.

### Cloudflare Turnstile (`TURNSTILE_ADAPTER=real`)

Credenciais: um widget Turnstile criado no painel da Cloudflare para o domínio da aplicação.

| Variável | Obrigatória | Conteúdo |
|---|---|---|
| `TURNSTILE_SITE_KEY` | sim | chave pública do widget (do site). É lida pelo servidor a cada requisição, e não no build, por isso não usa `NEXT_PUBLIC_` |
| `TURNSTILE_SECRET_KEY` | sim | chave secreta usada no `siteverify` (**credencial**) |

- O `siteverify` tem tempo-limite de 5 s. Se a Cloudflare estiver indisponível, a validação devolve "indisponível", sem lançar erro.

### Armazenamento de fotos (`STORAGE_ADAPTER=real`, compatível com S3)

**Não validado contra um provedor real:** os testes cobrem o adaptador com um cliente injetado e um servidor S3 falso local (sem rede). Credenciais: um bucket compatível com S3 (AWS S3, Cloudflare R2, MinIO etc.) e uma chave de acesso com permissão **só** de `PutObject`, `GetObject` e `DeleteObject` nesse bucket.

| Variável | Obrigatória | Conteúdo |
|---|---|---|
| `S3_ENDPOINT` | sim | URL `http`/`https` do serviço (na AWS, o endpoint regional) |
| `S3_REGIAO` | sim | região (`auto` no Cloudflare R2) |
| `S3_BUCKET` | sim | nome do bucket |
| `S3_ACCESS_KEY_ID` | sim | chave de acesso |
| `S3_SECRET_ACCESS_KEY` | sim | segredo da chave (**credencial**) |
| `S3_URL_PUBLICA` | não | URL pública do bucket ou da CDN (`https`, ou `http` em `localhost`), **sem listagem**; com ela a leitura pública devolve essa URL em vez de `/api/fotos/<id>` |
| `S3_FORCE_PATH_STYLE` | não | `true` (padrão, compatível com MinIO e R2) ou `false` (endereçamento virtual, aceito pela AWS) |

- O objeto é gravado sem ACL pública (a política de leitura é do bucket) e com `Content-Type: image/webp`. O adaptador nunca lista o bucket.
- Se usar `S3_URL_PUBLICA`, o bucket ou a CDN **não podem listar objetos**; isso é configuração do operador. A foto removida pode continuar visível pelo cache da CDN.

### Mercado Pago (`MP_ADAPTER=real`)

Adaptador real da D-046, sobre `fetch` (sem SDK), em `src/server/integrations/mercadopago/`. **PENDENTE DE VALIDAÇÃO NO SANDBOX (E9.3):** o código foi validado só por testes de contrato com servidor HTTP local; nenhuma credencial real foi usada.

| Variável | Uso |
|---|---|
| `MP_ACCESS_TOKEN` | access token da aplicação (credencial; só em memória, nunca em log nem erro) |
| `MP_WEBHOOK_SECRET` | segredo de assinatura das notificações (HMAC-SHA256) |
| `MP_PREAPPROVAL_PLAN_ID` | id do plano de assinatura |
| `APP_URL` | com `MP_ADAPTER=real` deve começar com `https://` (a falha nomeia `APP_URL`) |

Passos:
1. Crie uma aplicação no painel do Mercado Pago ("Suas integrações") e copie o access token e o segredo de assinatura dos webhooks.
2. Crie o plano de assinatura: R$ 39,99, `frequency` 1, `frequency_type` `months`, `currency_id` `BRL` e `free_trial` de 30 dias (`frequency` 30, `frequency_type` `days`). O código não envia preço nem teste: vêm do plano.
3. Publique a app em HTTPS e cadastre `<APP_URL>/api/webhooks/mercadopago` como URL de notificações. Notificações de assinatura (`subscription_preapproval`, `subscription_authorized_payment`) são definidas na criação da assinatura; o adaptador envia `notification_url` com essa URL. O proxy reverso deve repassar `x-request-id` e `x-signature`.
4. O webhook só é aceito com assinatura válida e `ts` dentro de 5 minutos (`ts` em segundos ou milissegundos).
5. Nenhum dado de cartão passa pela aplicação: o pagador informa o cartão no checkout do Mercado Pago (`init_point`).

PENDENTE DE VALIDAÇÃO NO SANDBOX (não confirmado na documentação oficial; o spike E9.3 confere cada item):
- `POST /preapproval` com `preapproval_plan_id` e SEM `card_token_id` (`com_plano`, padrão): a documentação diz que, com plano, a assinatura é criada com cartão. Se o MP recusar, troque `ESTRATEGIA_CRIACAO` para `sem_plano` em `mercadopago/mapeamento.ts` (envia `auto_recurring` e `free_trial` com os valores de `src/config/plano.ts`); se o MP bloquear criação sem plano na conta, é preciso redirecionar ao `init_point` do plano (muda D-040/D-041).
- `PUT /preapproval/{id}` com `next_payment_date` (adiar): sem confirmação; o adaptador relê e, se a data não mudar, falha com `adiamento_nao_suportado`.
- `PUT` com `status: cancelled` e as enumerações de `authorized_payments` (`processed`, `recycling`, `cancelled`, `rejected`): estado desconhecido vira erro do provedor e nunca decide.
- `X-Idempotency-Key` em `/preapproval`: o `POST` de criação só é repetido (uma vez, mesma chave) em 429 ou falha de conexão, nunca em 5xx ou timeout.
- Unidade do `ts` (aceitos segundos e milissegundos) e `data.id` em minúsculas (tentadas as duas formas).
- `notification_url` no corpo da criação e `init_point` quando se cria sem plano.
- Semântica de `date_created`, `last_modified` e `next_payment_date`.

### WhatsApp Business Platform (`WHATSAPP_ADAPTER=real`)

Adaptador real da D-047, sobre `fetch` (sem SDK), em `src/server/integrations/whatsapp/` (`POST https://graph.facebook.com/{versão}/{phone-number-id}/messages`, mensagem de modelo). **PENDENTE DE VALIDAÇÃO NA META (E9.3):** o código foi validado só por testes de contrato com servidor HTTP local; nenhuma credencial real foi usada.

| Variável | Uso |
|---|---|
| `WHATSAPP_ACCESS_TOKEN` | token de acesso (credencial; só em memória, nunca em log nem erro) |
| `WHATSAPP_PHONE_NUMBER_ID` | id do número de telefone da conta (só dígitos) |
| `WHATSAPP_API_VERSION` | versão da Graph API; opcional, padrão `v25.0` (constante `VERSAO_API_PADRAO`) |
| `WHATSAPP_TEMPLATE_LEMBRETE` | nome do **1 template aprovado**, o do lembrete (`^[a-z0-9_]{1,512}$`) |
| `WHATSAPP_TEMPLATE_IDIOMA` | idioma do template; opcional, padrão `pt_BR` |

Passos:
1. Crie a conta do WhatsApp Business Platform (Cloud API), registre o número e gere um token de acesso permanente.
2. Cadastre e aprove **1 template** (`lembrete`) com o texto, a categoria (UTILITY), as variáveis e o exemplo de `docs/whatsapp-templates.md`. A ordem das variáveis é fixa: `salao`, `data`, `itens`, `contato`. Valor vazio vai como `-`. **Atenção (D-056):** aprove o modelo e preencha `WHATSAPP_TEMPLATE_LEMBRETE` **antes** de publicar a versão: com `WHATSAPP_ADAPTER=real` e a variável vazia, a app e o worker não iniciam. As quatro variáveis dos modelos antigos (confirmação, remarcação, cancelamento e convite) não existem mais e podem ser apagadas do ambiente.
3. Preencha as variáveis acima e use `WHATSAPP_ADAPTER=real` (app e worker). Faltando alguma, o `check-env` e o worker saem com código diferente de 0 nomeando as variáveis.
4. Erros: permanentes (número inválido, template inexistente ou pausado, parâmetros inválidos, não entregue) vão a `falhou` sem nova tentativa; temporários (rede, tempo limite de 10 s, HTTP 5xx, 429/limite de taxa, `error.code` de indisponibilidade e de credencial/configuração, como 401/403/190) voltam a `pendente` com backoff e, esgotadas as tentativas, a `falhou` (reenviável pelo super admin). O adaptador **nunca** repete a chamada sozinho. Lista fechada de `erro_codigo` do adaptador: `limite_de_taxa`, `provedor_indisponivel`, `configuracao_invalida`, `numero_invalido`, `destinatario_recusado`, `nao_entregue`, `modelo_invalido`, `parametros_invalidos`, `requisicao_invalida`, `resposta_inesperada`, `resposta_invalida`, `parametro_ausente`, `rede`, `timeout`.
5. **Duplicidade aceita:** a Cloud API não tem chave de idempotência em `/messages`; se a chamada expirar depois de a Meta aceitar o pedido (ou a resposta 2xx vier malformada), a mensagem é reenviada e pode chegar duas vezes. A chave `reserva:tipo:revisao` garante a unicidade dentro do sistema e não vai à Meta.

PENDENTE DE VALIDAÇÃO NA META (não confirmado na documentação oficial; o spike E9.3 confere cada item):
- Corpo `type: "template"`, `template.language.code` e `components[{type:"body",parameters:[{type:"text",text}]}]`: só confirmados por exemplos de terceiros e pelo guia de templates (que diz apenas que o número de strings deve igualar o de parâmetros do modelo).
- Normalização dos parâmetros (sem `\n`, `\t` e sem mais de 4 espaços seguidos) e limite de 1024 caracteres por parâmetro: sem fonte oficial; parâmetro vazio vai como `-` por defesa (o código 132012 não é confirmado para esse caso).
- HTTP associado a cada `error.code`: a página oficial de erros não o informa; a classificação usa `error.code` primeiro e o HTTP só como reserva (5xx e 429 sempre temporários). O código 131030 não consta da página oficial (fonte secundária: só número de teste fora da lista permitida); 131047 e 132012 têm sinal conflitante.
- Ausência de chave de idempotência (confirmada só por silêncio da documentação).
- `to` só com dígitos (a Meta aceita `+`, `-`, parênteses e espaços; escolhido o formato sem ambiguidade).
- `message_status` (`held_for_quality_assessment`, `paused`) é tratado como aceito, desde que haja `messages[0].id`.
- Versão padrão `v25.0` (vigente até 07/2028 segundo o changelog); a Meta pode descontinuá-la antes, e então `WHATSAPP_API_VERSION` a sobrescreve.
- Categoria UTILITY do lembrete: a Meta pode reclassificá-lo como MARKETING (custo maior).
- Texto do lembrete terminado em `{{4}}.`: a Meta recusa variável no fim do texto; com pontuação depois dela é aceito segundo a Twilio, sem confirmação na Meta. Se recusar, acrescente uma frase curta ao fim.

## Riscos

- **Custo por mensagem do WhatsApp (Meta):** a Meta cobra por mensagem de modelo entregue (a cobrança é por mensagem, não mais por conversa), com preço que depende da categoria do modelo e do país do destinatário. Desde a D-056 só o lembrete vai por WhatsApp (categoria UTILITY, mais barata que MARKETING): no máximo um por reserva e revisão, e 300 por salão no mês; os demais avisos vão por e-mail. Valores conferidos em 28/12/2026: desde 01/10/2026 o modelo UTILITY é cobrado também dentro da janela de 24 h ([preços da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)); para o Brasil, 0,68 centavo de dólar por mensagem na página oficial, ou R$ 0,0350 (MARKETING: R$ 0,3217), sem tributos, segundo duas fontes de terceiros que citam a tabela da Meta ([TabNews](https://www.tabnews.com.br/tobachat/quanto-custa-cada-mensagem-da-api-oficial-do-whatsapp-no-brasil-tabela-da-meta-em-reais-outubro-de-2026), [Synergy Connect](https://synergyconnect.com.br/blog/tabela-oficial-meta-whatsapp)). O texto não pode ser promocional nem persuasivo, ou vira MARKETING ([categorias](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)). Se a Meta reclassificar o lembrete como MARKETING, o custo sobe. Consulte a tabela de preços vigente da Meta para o Brasil antes de ativar o modo real e acompanhe o consumo no painel da Meta: o volume cresce com o número de salões e de reservas. A trava de 300 lembretes por salão limita o gasto por salão, não o total.
- **Mensagem duplicada:** a Cloud API não tem chave de idempotência; um tempo limite depois de a Meta aceitar o pedido pode gerar o reenvio de uma mensagem (e cobrança dela). Ver "WhatsApp Business Platform".
- **Contas e credenciais de terceiros:** o modo real depende de contas aprovadas e pagas (Mercado Pago, Meta, SMTP, Cloudflare, bucket S3). Segredos só no provedor da implantação ou no `.env` local, nunca versionados. Trocar `ADMIN_TOTP_CHAVE` invalida todos os TOTP.
- **Sem proteção de `main`:** o plano atual do repositório não permite exigir os checks (ver "CI").
- **Sem implantação definida:** o compose é só para desenvolvimento e testes locais; a publicação em servidor ainda não existe.

## O que não foi validado

- **Mercado Pago real:** o adaptador (D-046) foi validado apenas por testes de contrato com servidor HTTP local. Nenhuma chamada foi feita ao sandbox ou à produção do Mercado Pago; os itens pendentes estão em "Mercado Pago (`MP_ADAPTER=real`)".
- **WhatsApp Cloud API real:** o adaptador (D-047) foi validado apenas por testes de contrato com servidor HTTP local. Nenhuma mensagem foi enviada à Meta, e nenhum modelo foi aprovado; os itens pendentes estão em "WhatsApp Business Platform (`WHATSAPP_ADAPTER=real`)".
- **Armazenamento S3 real:** só contrato com cliente injetado e servidor S3 falso local.
- **SMTP e Turnstile reais:** cobertos por testes com servidores locais e clientes injetados; não foram exercitados contra os provedores.
- Enquanto esses itens não forem validados em sandbox, use os adaptadores `simulado` ou trate o modo `real` como experimental.
