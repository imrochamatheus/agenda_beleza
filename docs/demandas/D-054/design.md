# D-054 — Tela inicial do painel: desenho técnico

Autor: arquiteto-software. Entradas: `spec.md` (RN-1..27, CA-1..24) e `web-design.md` (V-1..17, C-1..5).

**Etapas dispensadas.**
- **DevOps:** sem variável, compose, imagem, CI ou script novo.
- **DBA:** sem migração nem índice. São só duas consultas novas, de leitura, filtradas por `salao_id`. Num salão com cerca de 50 profissionais, 200 serviços e o vínculo de todos com todos, medi 8 ms (executores) e 2 ms (fatos), na máquina local e com o log de consultas ligado. Reacionar o DBA se alguma leitura da T-1 passar de 50 ms nesse volume.

## 1. Solução

`/painel` lê tudo no servidor, em `lerInicio(ctx, agora)`. Uma função pura decide os passos, outra monta um modelo só de textos e hrefs, e `TelaInicial` o renderiza. A vitrine `/dev/painel` usa as mesmas funções puras com dados em memória.

```
page.tsx → lerInicio (server/painel/leitura) → DadosDoInicio → montarInicio (_inicio/montagem, pura) → ModeloDoInicio → TelaInicial
                 ├ consultarAgenda (6 SQL, sem mudança)        └ decidirPassos (server/painel/passos, pura)
                 └ repos().inicio, slugAtual, listarJornadas
```

### 1.1 Instruções SQL (medidas com o evento `query` do Prisma no PostgreSQL local)

Mesma contagem com 2 e com 52 profissionais e com 200 serviços a mais.

| Leitura | SQL | Situação |
|---|---|---|
| `resolverTenant` · `buscarIdentidadeDoPainel` | 3 · 2 | existentes |
| `AvisoDoPlano`: estado · configurações | 1 · 1 (mais as 3 da sessão) | existentes |
| `consultarAgenda` | 6 | existente |
| `repos().saloes.slugAtual` | 1 | reuso |
| `repos().agenda.listarJornadas(ctx, null)` | 1 | reuso |
| `inicio.fatosDoSalao` | 1 | nova, `$queryRaw` |
| `inicio.executoresDeServicoOfertavel` | 1, inclusive com resultado vazio | nova, `findMany` só com `id` |
| `lerSemana(ctx, profissionalId)` | 1 | reuso, só no papel profissional |

**Blocos novos: gestor 4 (teto 6), profissional 1 (teto 1).** O estado da assinatura não soma: é a leitura que o aviso já faz (D-1). Não usar `select` com relação aninhada: `buscarIdentidadeDoPainel` mostra que cada relação vira outra instrução, e com lista vazia a contagem mudaria (CA-20).

### 1.2 Decisões

| # | Decisão | Alternativa descartada |
|---|---|---|
| D-1 | Estado compartilhado por requisição com `cache` do React, num módulo novo. A chave é o `salaoId`, porque `ctx` e `agora` são objetos diferentes na página e no aviso e nunca casariam. | Passar `aviso={…}` pela página: a guarda R-2 (`tests/integration/politica/paginas.test.ts`) proíbe `aviso={` em `page.tsx`. Cachear `estadoEfetivoDoSalao`: a política de escrita precisa ler sempre o valor atual. |
| D-2 | O passo do serviço está feito quando há ao menos um executor. Equivale a `ondeServicoOfertavel` ter resultado: um serviço ofertável exige profissional ativo vinculado. | Contar serviços em outra instrução. |
| D-3 | Profissionais ativos vêm de `vista.profissionais`, que para o gestor traz todos, com `ativo`. | Mais uma consulta. |
| D-4 | `AgendaVista` ganha `bloqueiosDoSalao` (aditivo). Hoje o bloqueio do salão só existe dentro das colunas; sem coluna (salão novo, ninguém com jornada nem atendimento) ele se perderia e a RN-12 falharia. | Segunda leitura de bloqueios. |
| D-5 | Só `LinkBotao` da assinatura vai para `components/ui`. `AcoesDaReserva.tsx` **não** o importa, ao contrário do que diz o web-design: tem uma função local própria, com a variante `perigo`. Fica como está. | Unificar os dois: fora do escopo. |
| D-6 | A ausência de `APP_URL` é tratada como valor inválido (caminho relativo). A página lê `process.env.APP_URL`, sem `validarEnv`, que lançaria por outra variável. | `validarEnv(process.env).APP_URL`. |
| D-7 | Se `agendar` foi lido como negado e só os passos falharam, vale a frase "Agendamento indisponível" (precedência da RN-24). A frase neutra fica para estado desconhecido, ou para passos desconhecidos com `agendar` permitido. | Frase neutra também com negação conhecida: esconderia um fato lido. |

C-2 a C-5 seguem o web-design. S-1 mantida.

## 2. Interfaces

### 2.1 Servidor
```ts
// src/server/assinatura/estado-da-requisicao.ts — só para RENDERIZAÇÃO; política e ações continuam em estadoEfetivoDoSalao
const memoria = cache(() => new Map<string, Promise<EstadoBruto>>());
export async function estadoEfetivoDaRequisicao(ctx: ContextoDeLeituraDeAgenda, agora: Date): Promise<EstadoEfetivo>;
// salaoId = exigirLeituraDeAgenda(ctx) → lê o mapa ou repos().assinaturas.lerEstadoBruto(ctx) → decidirEstadoEfetivo(bruto, agora)
```
Guarda o estado **bruto**, e cada chamador aplica o próprio `agora`. Fora de uma renderização RSC, `cache` só repassa a chamada (conferido em `node_modules/react`, 19.3.1): cada chamada recebe um mapa novo, sem vazamento entre requisições nem entre testes.

```ts
// src/server/repos/inicio.ts → Repos.inicio (só leitura; todo método começa por exigirEscopo(ctx))
export type FatosDoSalao = {
  funcionamento: FuncionamentoDTO;              // COLUNAS_FUNCIONAMENTO + funcionamentoDaLinha
  temDescricao: boolean;
  temEndereco: boolean;                         // endereco_logradouro IS NOT NULL (salao_endereco_completo_chk: 0 ou 6 campos)
  temContato: boolean;                          // telefone_e164 ou whatsapp_e164
  temFoto: boolean; temServicoAtivo: boolean;   // EXISTS por salao_id
};
export interface RepoInicio {
  fatosDoSalao(ctx: ContextoEscopado): Promise<FatosDoSalao>;            // sem linha → NaoEncontrado
  executoresDeServicoOfertavel(ctx: ContextoEscopado): Promise<string[]>;
  // profissional.findMany({ where: { salaoId, ativo: true, servicos: { some: { servico: ondeServicoOfertavel(salaoId) } } }, select: { id: true } })
}

// src/server/painel/passos.ts — pura; importa só tipos e janelasDoDia
export type ChavePasso = 'assinatura' | 'profissional' | 'servico' | 'jornada';   // ajuste de 29/12/2026 pedido pelo dono
export type Causa = 'assinatura_pendente' | 'servico_sem_executor' | 'jornada_sem_executor' | 'fora_do_funcionamento';
export type Recomendado = 'perfil' | 'funcionamento' | 'fotos';
export type PassoEssencial = { chave: ChavePasso; feito: boolean; causa: Causa | null; profissionalId: string | null };
export type EntradaDosPassos = {
  profissionaisAtivos: readonly string[]; executores: readonly string[];
  jornadas: ReadonlyMap<string, SemanaHoraria>; funcionamento: Funcionamento;
  fatos: Omit<FatosDoSalao, 'funcionamento'>; situacao: SituacaoOperacional;
};
export type DecisaoDosPassos = {
  essenciais: PassoEssencial[];                 // sempre 4, a começar por `assinatura`
  configurado: boolean;                         // profissional, serviço e jornada (não a assinatura)
  recomendados: Recomendado[];                  // só pendentes, na ordem da RN-19
  faltaNoPerfil: ('descricao' | 'endereco' | 'contato')[];
};
export function decidirPassos(e: EntradaDosPassos): DecisaoDosPassos;

// src/server/painel/leitura.ts
export type DadosDoInicio = {
  vista: AgendaVista; agora: Date;
  estado: EstadoEfetivo | null;                 // null = leitura falhou
  gestor: { passos: DecisaoDosPassos | null; slug: string | null } | null;   // null = papel profissional
  proprio: { profissionalId: string; temJornada: boolean | null } | null;    // null = sem perfil
};
export async function lerInicio(ctx: TenantContext, agora: Date): Promise<DadosDoInicio>;

// src/server/painel/endereco.ts — pura
export function enderecoDoSalao(appUrl: string | undefined, slug: string): { texto: string; absoluto: boolean };
// new URL(ROTAS.salaoPublico(slug), appUrl), só http(s); exceção ou outro protocolo → caminho relativo
```

**Passo da jornada em `decidirPassos`.** Candidatos = executores; sem nenhum, os profissionais ativos.
- Sem executor: feito se algum ativo tem intervalo de jornada. O funcionamento não entra (RN-16).
- Com executor: feito se `janelasDoDia(jornada[d], funcionamento.definido ? semana[d].intervalos : null)` não é vazio para algum candidato em algum dia.
- Causa: algum candidato tem jornada → `fora_do_funcionamento`; nenhum tem, mas outro ativo tem → `jornada_sem_executor`; senão `null`.
- `profissionalId` só quando há exatamente um candidato.

### 2.2 Leituras e falhas (RN-25)
Papel por `pode(ctx.papel, 'salao.configurar') === 'salao'`, nunca por `profissionalId`.

1. `Promise.all([consultarAgenda(ctx, {}, agora), estado, blocoDoPapel])`.
2. `blocoDoPapel` lê **em sequência**: gestor = slug, fatos, executores, jornadas; profissional = `lerSemana`. São no máximo 3 frentes ao mesmo tempo, porque `consultarAgenda` já usa várias conexões e o pool tem 10.
3. Depois da vista, `decidirPassos` recebe os ativos dela.

| Leitura | Se falhar |
|---|---|
| sessão, identidade, `consultarAgenda` | propaga, como hoje (C-5) |
| estado | `estado: null`: sem passos, sem "Nova reserva", frase neutra |
| fatos, executores ou jornadas (um só bloco), ou exceção em `decidirPassos` | `passos: null` e `temJornada: null` |
| slug | `slug: null` |
| `lerSemana` | `temJornada: null`, sem mensagem de jornada |

Os quatro últimos engolem **qualquer** erro num auxiliar único, `tentar(leitura, ctx, fn)`. Ele registra `console.warn(JSON.stringify({ evento: 'painel.leitura_falhou', leitura, salaoId, erro: e.name }))`, sem mensagem, stack, nome, slug ou URL. As leituras não chamam `redirect`, `cookies` nem `headers`; nenhum erro de controle do Next passa por ali.

### 2.3 Interface
```ts
// src/app/painel/_inicio/montagem.ts — pura
export type RotasDoInicio = { agenda: string; novaReserva: string; reserva: (id: string) => string };  // reais ou da vitrine
export function montarInicio(d: DadosDoInicio, o: { nomeUsuario: string; appUrl: string | undefined; rotas: RotasDoInicio }): ModeloDoInicio;

export type LinkDoInicio = { rotulo: string; href: string };
export type ModeloDoInicio = {
  saudacao: string;
  passos: { progresso: string; itens: { chave: ChavePasso; titulo: string; estado: 'feito' | 'atual' | 'pendente'; texto: string | null; acao: LinkDoInicio }[] } | null;
  dia: {
    data: string; total: string | null; condicoes: string[];
    acoes: { novaReserva: { href: string; primaria: boolean } | null; verAgenda: string };
    paradas: ParadaDoRoteiro[]; vazio: string | null; mais: LinkDoInicio | null;
    naoMarcados: { texto: string; href: string } | null;
    jornada: { aviso: string | null; cadastrar: string | null; minha: string | null };
  };
  pagina: { frase: string; endereco: { texto: string; href: string; copiar: boolean } | null } | null;  // null = profissional
  opcionais: { chave: Recomendado; rotulo: string; href: string; apoio: string }[];
};
```
- Textos literais em `_inicio/textos.ts`, iguais aos do web-design §6. Datas e listas só por `format.ts`; dias grátis por `DIAS_TESTE`.
- Reusar: `nomeDaCliente`, `hrefDoBloco`, `TEXTO_FALHA_NA_GRADE`, `hrefAgenda`, `hrefNovaReserva`, `nomeDoProfissional`, `textoDaData`, `recortarNoDia`, `formatarMinutosDoDia` e `formatarFaixaDeMinutos`.
- Itens = blocos de todas as colunas, sem `cancelado`, por início, nome do profissional e `itemId`. "Com {profissional}" só se `d.gestor !== null`.
- Passos só com `estado?.capacidades.configurar` e `passos` lido. Os opcionais só com todos os essenciais feitos. "Nova reserva" só com `estado?.capacidades.agendar`.
- Todos os componentes são síncronos (os testes usam `renderToStaticMarkup`); só `CopiarLink` tem `'use client'`.
- `PaginaPainel()` continua sem argumentos; não lê `searchParams` nem `headers()`.

`RoteiroDoDia`: campos opcionais `cliente` e `href` e a variante `falha` (web-design §4.1). Sem eles, HTML igual byte a byte.

## 3. Limites que os testes e o lint cobram
- **ESLint:** Prisma só em `src/server/repos/**` (fora dele, só `import type`).
- **`components/conformidade.test.ts`:** em `src/components` e `app/dev/componentes`, nada de `@/server` em runtime, cor literal ou `tabIndex` positivo; em todo CSS, só `(min-width: 48rem)` e nenhum `outline` removido. `_inicio` não entra na varredura de cor: estender `src/components/agenda/css.test.ts` ao novo CSS.
- **`agenda/estatico.test.ts`:** `server/agenda` segue só leitura. Não nomear arquivo em `src/server` com `publico` se ele importar a agenda (por isso `endereco.ts`).
- **`politica/paginas.test.ts`:** `page.tsx` usa `PanelLayout` e não contém `aviso={`. A vitrine fica fora dessa pasta e passa `aviso` explícito.
- **`format.fonte-unica` e `navegacao.test`:** sem `Intl`/`toLocale*`; `ROTAS.devPainel = '/dev/painel'` não cria item de menu nem segmento reservado novo.
- **D-053 (marca) em paralelo:** nenhuma edição em `globals.css`, fontes, `site.ts` ou `components/layout`. O nome do produto só por `siteConfig.name`, no título da vitrine. Contraste e V-1/V-2 devem ser remedidos quando as branches se juntarem.

## 4. Vitrine `/dev/painel`
Molde: `/dev/agenda` (404 sem `VITRINE_COMPONENTES`, lido antes dos parâmetros; `force-dynamic`; `noindex`). As 20 vistas do web-design §8; valor desconhecido, repetido ou herdado (`toString`) → 404. `demonstracao.ts` monta `DadosDoInicio` com relógio fixo, `montarVista`, `decidirPassos` e `decidirEstadoEfetivo`; nunca escreve um `ModeloDoInicio` à mão. As rotas vão para `/dev/agenda` e `/dev/reserva-nova`; a primeira parada usa a reserva `demo-r1`, que já existe lá, para o clique da V-4 abrir uma página real. `aviso` = `FaixaDoPlano` do estado, ou `null`.

## 5. Invariantes

| Invariante | Situação |
|---|---|
| Escopo por salão | `exigirEscopo` nos métodos novos; nada vem da URL |
| Papel | gestor ou profissional pela matriz; os dados do gestor não são lidos para o profissional |
| Exclusion constraint, idempotência, auditoria, webhooks | não se aplicam: a tela só lê (CA-23) |
| UTC e fuso do salão | "hoje" de `consultarAgenda`; horas por `partesLocais` e `format.ts` |
| Adaptadores | não se aplica: nenhum provedor é chamado |
| Soft delete e anonimização | só ativos nos passos; profissional inativo com atendimento aparece; `TEXTO_CLIENTE_REMOVIDA` |
| Salão suspenso | leitura liberada; sem passos nem "Nova reserva"; a recusa real continua em `defineAcao` |

## 6. Riscos

| Risco | Mitigação |
|---|---|
| R-1. O Vitest não executa o `cache` real, então o compartilhamento (C-1) não é provado ali | unitário com `vi.mock('react')` e `cache` com memória; mais a conferência da T-6 no build real, pelo log do PostgreSQL |
| R-2. Falha simulada (CA-21) | `vi.mock('@/server/repos')` que envolve o módulo real e faz **um** método lançar; o banco continua real |
| R-3. `:has()` no hover da parada | só decoração; sem suporte, o link e o foco funcionam |
| R-4. `.linkDaParada::after` cobre a parada | não combinar `href` com `acoes` (comentário no tipo e teste) |
| R-5. Vista e passos vêm de instantes ligeiramente diferentes | aceito (spec §6) |

## 7. Testes

| CA | Unidade | Integração (PostgreSQL) | E2E |
|---|---|---|---|
| 1–6 | `passos`, `montagem` | `leitura` com dados reais, em sequência | vistas `novo`, `meio`, `causa-*`, `pronto`, `completo` |
| 7 | `passos` × `TABELA_CAPACIDADES` | 9 situações por `aplicarSituacao`; paridade com `decidirAgendamento` | `pendente`, `suspenso` |
| 8–10 | `montagem` (0, 8, 9 itens e truncada; RN-10/11; bloqueio sem coluna) | itens nos 6 estados; 201 itens | `vazio`, `terminou`, `fechado*`, `cheio`, `truncado` |
| 11 | `montagem` em dois `TZ` | `leitura` em Manaus e Noronha | — |
| 12–17 | — | página renderizada: papéis, salões A e B, sem sessão, super admin, anonimizada | `profissional*` |
| 18 | `endereco` | slug trocado; `APP_URL` inválida | `sem-endereco` |
| 19 | `CopiarLink` (jsdom): sucesso, recusa, API ausente | HTML do servidor sem o botão | com e sem JS; área de transferência negada |
| 20 | `estado-da-requisicao` | contador com 0/1/20 profissionais, 0/1/50 serviços e 0/1/100 atendimentos, por papel | — |
| 21 | `montagem` com nulos | R-2: cada leitura, com verificação do log | `falha` |
| 22, V-1..17 | `RoteiroDoDia`: HTML anterior fixado | — | axe, teclado, geometria em 375, 768 e 1280 px, todas as vistas |
| 23 | — | `impressaoDoSalao` e contagem de `mensagem` antes e depois | — |
| 24 | — | suítes `auth`, `jornadas` e `politica` sem alteração | — |

CA-20 na integração: medir `lerInicio` (gestor = 6 + 1 + 4 = 11; profissional = 6 + 1 + 1 = 8) e a página inteira, constante entre volumes. Sem o `cache` real, a página conta o estado duas vezes; o teste comenta isso e não afirma compartilhamento.

E2E com banco: um spec só de leitura faz login real com a gestora do Studio Aurora e confere hidratação, "Copiar link" e axe em `/painel`. A cobertura ≥ 90% vem das funções puras e dos testes de página; nenhuma exclusão nova.

**Playwright nesta máquina.** O projeto pede o Chromium 1255 e há o 1243. **Não alterar `playwright.config.ts`.** Criar `playwright.local.config.ts` na raiz, que espalha a config do projeto, também em `projects[0].use`, e acrescenta `launchOptions: { executablePath: '/opt/pw-browsers/chromium' }`. Incluí-lo em `.git/info/exclude`, usar `npx playwright test -c playwright.local.config.ts` depois do build e de `node dist/e2e/preparar-banco.js`, e apagá-lo antes do lint, do typecheck e do commit. Uma execução por vez.

## 8. Tarefas (um desenvolvedor, em sequência; sem paralelismo)

| T | Arquivos | Conclusão |
|---|---|---|
| **T-1** Leituras | criar `src/server/repos/inicio.ts`, `src/server/assinatura/estado-da-requisicao.ts` + teste, `tests/integration/painel/repo.test.ts`; alterar `repos/index.ts`, `painel/_aviso/AvisoDoPlano.tsx` (só trocar a função de estado), `server/agenda/{tipos,montagem}.ts` + teste (D-4) | 1 SQL por método, inclusive vazio; isolamento A/B; paridade com `listarServicosPublicos`; `consultarAgenda` segue com 6 |
| **T-2** Decisão (dep. T-1) | criar `src/server/painel/{passos,endereco,leitura}.ts` + unitários, `tests/integration/painel/leitura.test.ts` | CA-1..7, 11, 18, 20 e 21 no servidor; 11 e 8 instruções |
| **T-3** Componentes de base | alterar `components/ui/RoteiroDoDia.{tsx,module.css,test.tsx}` (só acrescentar testes); mover `LinkBotao.tsx` para `components/ui` com `LinkBotao.module.css`; ajustar `painel/assinatura/{AcoesDaAssinatura,ConteudoDaAssinatura.test}.tsx` (só o import) e `Assinatura.module.css`; exemplo em `dev/componentes/Vitrine.tsx` | V-16; testes de assinatura e conformidade verdes |
| **T-4** Tela (dep. T-2, T-3) | criar `src/app/painel/_inicio/{TelaInicial,BlocoDoDia,PassosEssenciais,PassosOpcionais,EnderecoPublico,CopiarLink}.tsx`, `montagem.ts`, `textos.ts`, `Inicio.module.css` + testes, `tests/integration/painel/pagina.test.ts`; alterar `painel/page.tsx`, `components/agenda/css.test.ts` | CA-8..10, 12..17, 19, 21, 23 e 24 |
| **T-5** Vitrine e E2E (dep. T-4) | criar `src/app/dev/painel/{page.tsx,demonstracao.ts,page.test.tsx}`, `e2e/{painel-inicio,painel-inicio-sem-js,painel-inicio-banco}.spec.ts`; alterar `config/navegacao.ts` | CA-19 e CA-22; V-1..15 e V-17 em todas as vistas |
| **T-6** Fechamento (dep. T-5) | `README.md` (tela, vitrine, comandos), `docs/demandas/D-054/dev.md` com o parágrafo proposto para o `CLAUDE.md` (quem o aplica é o líder) | itens abaixo |

**T-6, evidências em `dev.md`:**
- `lint`, `typecheck`, `build` e `test:coverage` (≥ 90%); E2E completo com a config local.
- Unitários de `src/server/painel` e `_inicio` com `TZ=UTC` e `TZ=America/Sao_Paulo`.
- C-1 no build real: com `log_statement = 'all'` só no papel e na base locais (desfazer depois), um GET de `/painel` por papel mostra **uma** leitura de `suspenso_manual_em`.

Depois: tester, com a seção 7 e a revisão visual V-1..V-17.
