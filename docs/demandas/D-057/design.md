# D-057: desenho técnico do e-mail da cliente na reserva

Base: `spec.md` (S-1 a S-5 mantidas) e as decisões do líder. Branch empilhada na D-053. Um desenvolvedor, tarefas em sequência.

- **DBA:** acionado. A coluna, os CHECKs e a migração `20261128000000_cliente_email` são dele; vale o SQL que ele entregar, com o parecer em `dba.md`.
- **DevOps:** dispensado. Não há variável, pacote, serviço, porta nem passo de CI novo.
- **web-designer:** dispensado. É um `Field` existente em três formulários, sem token, layout ou componente novo.

## 1. Solução

O e-mail é mais um dado da cliente, gravado pelo mesmo `INSERT … ON CONFLICT` do nome. A regra de formato passa a viver num módulo puro. A obrigatoriedade sai do tipo do contexto. O e-mail só sai do repositório pela leitura do cadastro, que é do gestor.

Descartado:
- **Flag `emailObrigatorio` em `criarReserva`:** um chamador novo poderia esquecê-la e abrir o fluxo público.
- **E-mail em `ClienteDTO` ou `ClienteVisao`:** os dois servem a lista, a busca e o contato lido pelo profissional (RN-13, RN-14).
- **Reler o cadastro antes do upsert para preservar o e-mail:** abre corrida (CA-11). `COALESCE` no próprio comando resolve.

## 2. Contratos

### 2.1 `src/lib/email.ts` (novo, puro, só `zod`)
```ts
export const EMAIL_MAX = 254;
export const esquemaEmail = z.string().trim().toLowerCase().max(EMAIL_MAX).pipe(z.email());
/** Vazio, ausente ou só espaços → null; inválido → undefined. */
export function normalizarEmailOpcional(v: unknown): string | null | undefined;
```
A regra existe hoje em **quatro** cópias, não uma: `auth/confirmacao-email.ts:50`, `auth/login.ts:53`, `auth/admin/login-admin.ts:45` e `auth/admin/garantir-super-admin.ts:32`. Todas saem. Também passam a importar daqui `auth/cadastro.ts`, `auth/recuperacao-senha.ts`, `admin/saloes-validacao.ts`, `profissionais/{validacao,servico}.ts` e `convites/servico.ts`. Sem reexportação nos módulos antigos. Comportamento idêntico.

### 2.2 Validação da cliente (`src/server/clientes/{tipos,validacao}.ts`)
```ts
MENSAGENS_CLIENTE.emailObrigatorio = 'Informe o e-mail.';
MENSAGENS_CLIENTE.email = 'Informe um e-mail válido, por exemplo nome@exemplo.com.';
type ErrosCliente = { telefone?: string; nome?: string; email?: string };

type ExigenciaDeEmail = 'obrigatorio' | 'opcional';
validarEntradaCliente(
  e: { nome: unknown; telefone: unknown; email?: unknown },
  exigencia: ExigenciaDeEmail,               // sem valor padrão: o compilador cobra cada chamador
): { ok: true; nome: string; telefoneE164: string; email: string | null } | { ok: false; erros: ErrosCliente };
```

| Chamador | Exigência |
|---|---|
| `validarEntradaReserva` | `ctx.tipo === 'tenant' ? 'opcional' : 'obrigatorio'` (qualquer contexto que não seja de equipe exige) |
| `validarFormularioDaEquipe`, `editar`, `/dev/clientes` | `'opcional'` |
| `/dev/reserva` | `'obrigatorio'` |
| `upsertCliente` | `'opcional'`: grava o que já foi validado; a exigência é da reserva |

### 2.3 Entradas e saídas
- `EntradaCriarReserva.cliente`, `EntradaReservaPublica` e `EntradaReservaEquipe` ganham `email: unknown`, **chave obrigatória no tipo**. `EntradaValidada` ganha `email: string | null`; `CampoInvalidoReserva` ganha `'email'`.
- `EntradaUpsertCliente.email?: unknown`. Ausente ou vazio mantém o guardado. O retorno continua `{ id, nome, telefoneE164 }`, sem e-mail (CA-14).
- `EntradaEditarCliente.email?: unknown`. `undefined` mantém o guardado; `''` apaga.
- `reservarPelaPagina`, `criarReservaDaEquipe` e `criarReserva` repassam `email`. A ordem das etapas, as travas e o tratamento de `porChave` não mudam.

### 2.4 Repositório (`src/server/repos/{cliente,tipos}.ts`)
```ts
type ClienteCadastroDTO = ClienteDTO & { email: string | null };
buscarPorId(ctx, id): Promise<ClienteCadastroDTO>;
upsert(ctx, v: { nome; telefoneE164; email: string | null });
atualizar(ctx, id, v: { nome; telefoneE164; email?: string | null }); // ausente = manter; devolve ClienteCadastroDTO
```
- **`upsert`:** `INSERT (…, email) VALUES (…, ${email}::text) … DO UPDATE SET nome = EXCLUDED.nome, email = COALESCE(EXCLUDED.email, cliente.email), atualizado_em = now()`. O `RETURNING` não muda.
- **`atualizar`:** lê `email` no `SELECT … FOR UPDATE`, calcula `novo = v.email === undefined ? atual.email : v.email` e o inclui na comparação de "nada mudou" e no `UPDATE`. A pré-checagem do telefone continua antes da escrita (CA-16).
- **`anonimizar`:** o mesmo `UPDATE` ganha `email = NULL`.
- **Sem e-mail:** `listar`, `renomear`, `buscar`, `buscarContato`, `buscarPorTelefone` e o retorno de `anonimizar` continuam com `CAMPOS`/`ClienteDTO`. `renomear` hoje termina em `buscarPorId`: passa a reler com `CAMPOS`.

### 2.5 Visão do painel
`type ClienteDetalhe = ClienteVisao & { email: string | null }`, usado só em `DetalheCliente.cliente` e no `ok` de `ResultadoEditarCliente`. Anonimizada: `email: null`. `paraVisao` não muda, para que a lista nunca receba o campo; uma função `paraDetalhe` a envolve.

### 2.6 Formulários (campo `name="email"` nos três)

| | Público | Nova reserva | Edição da cliente |
|---|---|---|---|
| Arquivos | `[slug]/{estado,formulario}.ts`, `_componentes/FormularioDados.tsx` | `agenda/nova/{estado.ts,FormularioReservaManual.tsx}` | `clientes/{estado,acoes}.ts`, `FormularioCliente.tsx`, `[id]/page.tsx` |
| Rótulo | "E-mail" | "E-mail da cliente (opcional)" | "E-mail (opcional)" |
| Atributos | `tipo="email"`, `autoComplete="email"`, `obrigatorio`, `maxLength={254}` | `tipo="email"`, `autoComplete="off"`, `maxLength={254}` | `tipo="email"`, `autoComplete="off"` |
| Posição | depois do telefone, antes dos consentimentos | depois do telefone | depois do telefone |

- **Eco cortado em 320 caracteres, não em 254** (público e nova reserva). Cortar em 254 poderia transformar um endereço recusado por tamanho em outro válido, gravado no reenvio.
- **Erros campo a campo:** acrescentar `email` em `paraEstado` do público e da equipe. Sem isso, o erro some e vira a mensagem genérica. Na equipe, entrar também em `CampoGeral`, `ROTULOS_GERAIS` e na lista final de `itensDoResumo`.
- **Edição, campo ausente do POST:** `lerFormularioCliente` usa `fd.has('email')`. Ausente, `entrada.email` e `valores.email` ficam `undefined`, e o componente mostra `estado.valores.email ?? valoresIniciais.email`. Se o eco fosse `''`, um formulário antigo com erro voltaria com o campo vazio e o envio seguinte apagaria o e-mail.
- `ORDEM` e `ROTULOS` de `FormularioCliente` ganham `email`; a `key` do campo segue o padrão dos vizinhos. O sucesso mostra `d.cliente.email ?? ''`.
- A reescolha de horário já reaproveita `valores` e os mesmos campos; nada mais a fazer ali. Confirmação, `ResumoConfirmacao` e URLs não recebem o e-mail.
- `TEXTO_CONFIRMACAO_EXCLUSAO.oQueAcontece[0]`: "O nome, o telefone e o e-mail da cliente serão apagados e não poderão ser recuperados."

### 2.7 Termos e Privacidade
`VERSAO_TERMOS = '2026-12-30-provisorio'`, `VIGENCIA_TERMOS = '2026-12-30'`; nova entrada em `HASHES_POR_VERSAO`, antigas intactas; `TEXTOS_CONSENTIMENTO` não muda. Textos em `termos-documentos.ts`:
- **Termos, `reservas`:** "…informando seu nome, seu número de WhatsApp e seu e-mail. Não é preciso criar conta."
- **Privacidade, `dados-coletados`:** "Para a reserva, coletamos seu nome, seu número de WhatsApp e seu e-mail. …" (o resto igual).
- **Privacidade, `finalidades`** (parágrafo novo, depois do primeiro): "O e-mail fica no seu cadastro do salão escolhido e serve para o salão entrar em contato com você."
- **Privacidade, `seus-direitos`:** "A anonimização apaga seu nome, seu telefone e seu e-mail e mantém…"

## 3. Dados

`cliente.email text NULL`, sem DEFAULT, UNIQUE, índice nem preenchimento. A migração do DBA cria CHECKs próprios: anonimizada sem e-mail, minúsculas e tamanho de 1 a 254. Nenhum é mais rígido que `esquemaEmail`, que já apara, põe em minúsculas e limita. `cliente_anonimizacao_chk` não muda. Mudança aditiva: a versão anterior da app e do worker roda sobre o esquema novo, exceto por um caso. A anonimização antiga não limpa o e-mail e o banco a recusaria com `23514`; por isso a app não deve ficar com versões misturadas.

## 4. Invariantes

| Invariante | Situação |
|---|---|
| Escopo por salão | Atendida: todos os comandos mantêm `salao_id` do contexto (CA-10) |
| Exclusion anti-sobreposição | Não afetada |
| UTC e fuso | Não se aplica |
| Adaptadores | Não se aplica: nenhum e-mail é enviado à cliente |
| Anonimização | Atendida: mesmo `UPDATE` e CHECK (CA-20, CA-21) |
| Salão suspenso | Sem mudança: `configurar` recusa a edição, `lgpd` permite a exclusão |
| Idempotência | Sem mudança: chave repetida sai antes do upsert ou desfaz a transação (CA-12) |
| Auditoria do super admin | Nenhuma ação nova; e-mail fora do painel dele |
| Travas | Sem trava nova; ordem canônica mantida |

## 5. Riscos

- **R-1, troca por terceiros:** quem sabe o telefone pode trocar o e-mail do cadastro. Aceito no spec. O e-mail não serve de identidade nem de prova.
- **R-2, `DETAIL` do PostgreSQL:** uma violação de CHECK em `cliente` traz a linha inteira na causa do erro, com o e-mail. Mitigação: o servidor valida antes e nenhum CHECK é mais rígido. O teste do CA-23 cobre os caminhos normais.
- **R-3, cota por telefone:** a D-027 conta a tentativa antes da validação da cliente (5 por janela). Com mais um campo obrigatório, erros de digitação consomem cota mais vezes. Comportamento atual mantido; mudar a ordem é outra demanda.
- **R-4, página inicial (P-1):** `(inicio)/Duvidas.tsx:18` ainda diz "informa nome e celular" e `page.tsx:115` traz "Quem marca não precisa criar conta". Precisa ser corrigida antes ou junto da entrega; está fora desta demanda.

## 6. Tarefas (sequenciais, responsável: desenvolvedor, salvo T-0)

| Tarefa | Depende | Arquivos sob posse | Concluída quando |
|---|---|---|---|
| **T-0** (dba) migração | — | `prisma/schema.prisma`, `prisma/migrations/20261128000000_cliente_email/`, `tests/integration/db/drift.test.ts`, `dba.md` | migração aplica em base vazia e com dados; drift passa |
| **T-1** regra única | — | `src/lib/email.ts` e teste; os módulos da §2.1 | a busca por `toLowerCase().max(254)` em `src` não acha nada fora de `src/lib/email.ts` (os `z.email()` de `env.ts` e das integrações validam outra coisa e ficam); testes de auth, convites, profissionais e admin passam sem mudar expectativas |
| **T-2** domínio e repositório | T-0, T-1 | `src/server/clientes/*`, `src/server/repos/{cliente,tipos}.ts`, `src/server/reservas/{tipos,validacao,criar-reserva,reserva-equipe}.ts`, `src/server/reserva-publica/{tipos,servico}.ts` | §2.2 a §2.5 com testes; entradas de teste corrigidas |
| **T-3** telas e vitrines | T-2 | os da §2.6; `src/app/dev/{reserva,reserva-nova,clientes}/*` | os três formulários funcionam com e sem JavaScript |
| **T-4** termos | — | `src/config/termos*.ts`, `e2e/termos-privacidade.spec.ts` | teste de hash passa com as entradas antigas intactas |
| **T-5** seed e E2E | T-3 | `prisma/seed.ts`, `prisma/seed/{dados,salao-a,salao-b,complemento-e2e}.ts`, `e2e/suporte/publico.ts`, specs do passo final | clientes identificadas com `<chave>@exemplo.example`; removidas nulas; `npm run test:e2e` passa |
| **T-6** documentação | T-5 | `README.md`, `CLAUDE.md` (parágrafo D-057 curto), `PLAN.md` (17, 41, 60, 62), `docs/GUIA_TESTES_LOCAIS.md` (674-676), `dev.md` | textos citam nome, WhatsApp e e-mail; gates registrados |

**Suporte de teste (T-2):**
- `entradaReserva` de `tests/support/reservas.ts` ganha um e-mail válido, porque `ctxSistema` passa a exigi-lo. Os casos que montam `cliente` à mão são apontados pelo `typecheck`.
- As fábricas continuam criando clientes **sem** e-mail: cobrem a RN-3 em toda a suíte.
- SQL direto de anonimização passa a incluir `email = NULL`. É obrigatório onde a cliente nasce por `criarReserva` ou pela página (`reserva-publica/servico.test.ts:305`, `protecao/reserva-publica.test.ts:97`) e recomendado nos auxiliares (`clientes/apoio.ts`, `bloqueios/apoio.ts`, `tests/support/mensagens.ts:200`). Não enfraquecer o CHECK.

## 7. Testes por CA

| CA | Tarefa | Tipo e arquivo |
|---|---|---|
| 1, 2, 3 | T-2, T-3, T-5 | integração `reserva-publica/{servico,acao}.test.ts`; unidade `formulario.test.ts`; CA-1 também em `e2e/publico-reserva.spec.ts` |
| 4 | T-5 | `e2e/publico-*.spec.ts` com banco e sem JS |
| 5 | T-3, T-5 | integração `reserva-publica/acao.test.ts`; `e2e/publico-conflito-captcha.spec.ts` |
| 6 | T-2 | integração `reserva-publica/servico.test.ts`: compara as duas respostas inteiras |
| 7 | T-5 | `e2e/reserva-publica*.spec.ts` (vitrine, axe, 375×812) |
| 8, 9, 10 | T-2 | integração `clientes/{upsert,edicao,anonimizacao}.test.ts` |
| 11 | T-2 | integração `clientes/concorrencia.test.ts`, 10 repetições |
| 12 | T-2 | integração `reservas/{idempotencia,atomicidade}.test.ts`, `protecao/futuras.test.ts` |
| 13, 14 | T-2, T-3, T-5 | integração `reservas/equipe/{equipe,paginas}.test.ts`; unidade `nova/estado.test.ts`; `e2e/reserva-nova*.spec.ts` |
| 15, 16 | T-2, T-3 | integração `clientes/{edicao,paginas-permissoes}.test.ts`; unidade `clientes/estado.test.ts`, com o campo ausente do POST |
| 17 | T-2 | integração `clientes/{busca-lista,paginas-permissoes}.test.ts` |
| 18 | T-2 | integração: chaves do DTO em `clientes/contato.test.ts`; HTML e DTO em `agenda/paginas.test.ts` e `admin/paginas.test.ts` |
| 19 | T-5 | `e2e/{clientes,reserva-nova}*.spec.ts` |
| 20, 22 | T-2, T-3 | integração `clientes/{anonimizacao,anonimizacao-paginas}.test.ts` |
| 21 | T-2 | integração `db/cliente-unicidade.test.ts` |
| 23 | T-2 | integração, arquivo novo `clientes/email-privacidade.test.ts`: captura `console.*` e varre as tabelas |
| 24 | T-2 | integração, arquivo novo `db/migracao-cliente-email.test.ts`, no molde de `migracao-itens.test.ts` |
| 25 | T-4 | unidade `config/termos.test.ts`; `e2e/termos-privacidade.spec.ts`; integração `consentimento/versao.test.ts` |
| 26 | T-5 | integração `seed/seed.test.ts` |

A unidade cobre ainda `reservas/validacao.ts` nos dois contextos: sistema sem e-mail recusa, equipe sem e-mail aceita. O gate continua em `npm run test:coverage` (90% ou mais), sem exclusão nova.
