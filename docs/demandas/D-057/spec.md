# D-057: e-mail da cliente na reserva

Autor: analista-requisitos. Data: 29/12/2026. Base: branch empilhada sobre a D-053 (marca Plim).

## 1. Problema

O dono do produto pediu: "Quem marca precisa sim cadastrar nome, telefone e e-mail para entrar no banco de dados". Hoje o e-mail não é pedido nem guardado:

- `prisma/schema.prisma:423-440`: `cliente` tem só `nome` e `telefone_e164` como dados pessoais.
- `src/app/(publico)/[slug]/_componentes/FormularioDados.tsx:140`: o passo final pede nome, telefone e consentimento.
- `src/server/clientes/validacao.ts:22-34`: `validarEntradaCliente` só conhece nome e telefone.
- `src/server/repos/cliente.ts:160`: o `INSERT … ON CONFLICT` grava só nome e telefone.
- `src/config/termos-documentos.ts:39,77,104`: Termos e Privacidade citam só nome e número de WhatsApp.

## 2. Objetivo

Toda reserva feita pela página pública registra nome, telefone e e-mail da cliente no cadastro do salão. O gestor vê e corrige o e-mail. A cliente continua sem conta nem senha.

## 3. Escopo

**Entra:** coluna de e-mail e garantia da anonimização no banco; página pública; nova reserva pela equipe; detalhe e edição da cliente; exclusão (anonimização); Termos e Privacidade; seed; vitrines `/dev/reserva`, `/dev/reserva-nova` e `/dev/clientes`; testes; `README.md`, `CLAUDE.md`, `PLAN.md` (linhas 17, 41, 60 e 62), `docs/GUIA_TESTES_LOCAIS.md` (674-676).

**Fica fora:** enviar e-mail à cliente; confirmar que o e-mail existe ou é dela; conta da cliente (também fora da v1 no `PLAN.md`); marketing; busca por e-mail; preenchimento retroativo; textos da página inicial (ver §9, P-1). A etapa web-designer foi dispensada pelo líder: é mais um `Field` existente.

## 4. Regras de negócio

Origem: [U] pedido do usuário, [L] decisão do líder, [P] `PLAN.md` ou `CLAUDE.md`.

**Dado e validação**
- RN-1 [L, P]: a identidade da cliente continua sendo salão + telefone. O e-mail pode se repetir no mesmo salão e nunca é usado para localizar, unir ou recusar uma cliente.
- RN-2 [L]: a regra de e-mail é a que já existe (`esquemaEmail`, `src/server/auth/confirmacao-email.ts:50`; `normalizarEmailOpcional`, `src/server/profissionais/validacao.ts:31`): aparado, minúsculas, até 254 caracteres, formato válido. Não se cria outra cópia da regra. Vazio ou só espaços = sem e-mail (gravado como `NULL`, nunca `''`).
- RN-3 [L]: a coluna aceita nulo. Clientes sem e-mail continuam funcionando em reserva, agenda, edição, mensagens, avaliação e anonimização.

**Página pública**
- RN-4 [U]: o e-mail é obrigatório, com validação no servidor. Vazio e inválido têm mensagens próprias em pt-BR ("Informe o e-mail." e "Informe um e-mail válido, por exemplo nome@exemplo.com."). O erro aparece no campo, junto com os de nome, telefone e aceite. Com erro, nada é gravado.
- RN-5 [L]: o campo "E-mail" vem depois do telefone, com `type="email"`, `autocomplete="email"`, até 254 caracteres e indicação de obrigatório. Funciona sem JavaScript.
- RN-6 [L]: o valor digitado volta em erro, em recusa (limite, captcha) e na reescolha de horário. Ele só viaja no corpo do POST e na resposta.
- RN-7 [L]: a resposta pública é a mesma para telefone já cadastrado ou não. Ela nunca mostra o e-mail guardado nem avisa que foi trocado. A confirmação não exibe o e-mail.

**Gravação**
- RN-8 [L]: numa reserva criada, o e-mail informado preenche ou substitui o guardado, no mesmo comando atômico que já grava o nome.
- RN-9 [L]: sem e-mail informado (só possível pela equipe), o guardado é mantido, inclusive em gravações simultâneas.
- RN-10 [P]: reserva não criada (horário tomado, limite, erro) não altera o e-mail. A repetição com a mesma chave de requisição também não.

**Painel**
- RN-11 [L]: em "Nova reserva", o e-mail é opcional para gestor e profissional. Se preenchido, precisa ser válido. A tela nunca mostra nem insinua o e-mail já guardado.
- RN-12 [L]: em `/painel/clientes/<id>`, o gestor vê e edita o e-mail, que é opcional. Vazio apaga. Mudar só o e-mail conta como alteração; salvar tudo igual não grava nada. A edição não altera reservas nem mensagens.
- RN-13 [L]: lista e busca continuam por nome e telefone e não mostram o e-mail.
- RN-14 [L]: o e-mail não chega ao profissional, à agenda, ao detalhe da reserva nem ao super admin, nem no HTML nem nos dados devolvidos pelo servidor. `lerContatoDaCliente` não ganha o campo.

**Privacidade**
- RN-15 [L]: a anonimização apaga nome, telefone e e-mail no mesmo `UPDATE`. O banco recusa (CHECK) uma cliente anonimizada com e-mail.
- RN-16 [L]: o e-mail não aparece em log, URL, auditoria, mensagem de erro, parâmetros de WhatsApp nem payload da fila. Nenhum e-mail é enviado à cliente.
- RN-17 [L]: Termos e Privacidade dizem que o e-mail é coletado, que serve para o cadastro e o contato do salão, e que a anonimização apaga nome, telefone e e-mail. Não prometem mensagem por e-mail nem marketing. "Não há conta de cliente" continua verdadeiro e fica.
- RN-18 [L]: `VERSAO_TERMOS` = `2026-12-30-provisorio`, `VIGENCIA_TERMOS` = `2026-12-30`, nova entrada em `HASHES_POR_VERSAO`. As entradas antigas e os consentimentos gravados não mudam. Os textos por finalidade (`TEXTOS_CONSENTIMENTO`) não citam os dados coletados e não mudam.

## 5. Critérios de aceitação

**Página pública**
- CA-1: Dado um horário livre, quando a cliente envia nome, telefone, e-mail ` Maria@Exemplo.COM ` e aceite, então a reserva é criada e o cadastro tem `maria@exemplo.com`. (integração e E2E com banco)
- CA-2: Dado o e-mail ausente, vazio, só com espaços, sem `@`, ou com mais de 254 caracteres, quando envia, então vê a mensagem da RN-4 no campo, e nenhuma cliente, reserva, consentimento ou mensagem é gravada. (integração)
- CA-3: Dados nome, telefone, e-mail e aceite inválidos juntos, então os quatro erros aparecem de uma vez e os valores digitados voltam. (integração)
- CA-4: Dado JavaScript desligado, quando envia com erro e depois corrige, então o e-mail volta preenchido e a reserva é concluída. (E2E)
- CA-5: Dado um horário tomado entre a escolha e o envio, então a reescolha mantém o e-mail digitado e a URL não o contém, com e sem JavaScript. (integração e E2E)
- CA-6: Dado um telefone já cadastrado com outro e-mail e um telefone novo, quando se compara a resposta de sucesso e a de erro, então nenhuma difere por causa do cadastro nem contém o e-mail guardado. (integração)
- CA-7: Dado o passo final em 375×812, então não há rolagem horizontal, o axe não acusa violações, a ordem do teclado é nome, telefone, e-mail, consentimentos, e o erro está associado ao campo. (E2E)

**Gravação**
- CA-8: Dada uma cliente sem e-mail e outra com `a@x.com`, quando cada uma reserva pela página com `b@x.com`, então ambas ficam com `b@x.com`, com o mesmo id. (integração)
- CA-9: Dadas duas clientes do mesmo salão com telefones diferentes e o mesmo e-mail, então as duas existem, sem erro. (integração)
- CA-10: Dado o mesmo telefone nos salões A e B, quando reserva, edita ou anonimiza em A, então o e-mail em B não muda, e o gestor de A recebe 404 ao abrir ou editar a cliente de B. (integração)
- CA-11: Dados 10 `upsertCliente` simultâneos do mesmo telefone, parte com e-mail e parte sem, então há uma só cliente, nenhum erro, e o e-mail final é um dos informados, nunca nulo. (integração, 10 repetições)
- CA-12: Dada uma reserva desfeita (horário tomado, limite de futuras) ou uma repetição com a mesma chave e outro e-mail, então o e-mail guardado não muda. (integração)

**Painel**
- CA-13: Dada uma cliente com e-mail, quando a equipe cria reserva com o campo vazio, então o e-mail é mantido; com e-mail válido, é trocado; com inválido, há erro no campo, valores preservados e nada gravado. Vale para gestor e profissional, sem JavaScript também. (integração e E2E)
- CA-14: Dado um profissional que digita o telefone de uma cliente com e-mail, então nem o formulário, nem o erro, nem o resultado revelam o e-mail guardado. (integração)
- CA-15: Dado o gestor no cadastro, quando altera só o e-mail, então ele é gravado e aparece; quando apaga, vira `NULL`; quando é inválido, aparece no resumo de erros com link para o campo; quando nada muda, vê "Nenhuma alteração para salvar." e `atualizado_em` não muda. (integração)
- CA-16: Dada uma edição que troca para o telefone de outra cliente, então a recusa atual continua e nem o e-mail é gravado. (integração)
- CA-17: Dada a busca pelo e-mail de uma cliente, então ela não é encontrada por ele, e a lista não o exibe. (integração)
- CA-18: Dada uma cliente com e-mail, então ele não está no HTML nem nos dados da agenda, do detalhe da reserva, do contato lido pelo profissional ou pelo gestor na agenda, nem das telas do super admin. (integração)
- CA-19: Dado `/painel/clientes/<id>` e `/painel/agenda/nova`, então axe sem violações, uso só por teclado e sem rolagem horizontal em 375 px. (E2E, pelas vitrines)

**Privacidade e dados**
- CA-20: Dada uma cliente com e-mail, quando o gestor a exclui, então nome, telefone e e-mail ficam nulos no mesmo `UPDATE`, reservas e consentimentos ficam, e a página de confirmação avisa que o e-mail também será apagado. (integração)
- CA-21: Dada uma cliente anonimizada, quando um SQL direto grava e-mail nela, ou anonimiza outra sem limpar o e-mail, então o banco recusa com `23514`. (integração)
- CA-22: Dado o mesmo telefone reservando depois da anonimização, então nasce outra cliente com o novo e-mail e a antiga continua sem dados. (integração)
- CA-23: Dada uma execução de criação (com sucesso e com erro), edição e anonimização, então o e-mail não aparece em nenhuma linha de log, em `mensagem`, `mensagem_tentativa`, `auditoria` nem no payload da fila, e `email_log` não ganha linha. (integração)
- CA-24: Dado um banco com clientes ativas e anonimizadas anteriores à migração, quando ela roda, então nenhuma linha se perde ou muda, todas ficam com e-mail nulo, e uma cliente antiga ativa consegue ser editada, reservar e ser anonimizada. (integração)
- CA-25: Dadas `/termos` e `/privacidade`, então dizem o que a RN-17 pede e mostram a vigência 30/12/2026; o teste de hash passa com as duas entradas antigas intactas; um consentimento novo grava `2026-12-30-provisorio`. (unidade, E2E e integração)
- CA-26: Dado o seed em banco vazio, então as clientes identificadas têm e-mail `.example` e as removidas têm nulo; rodar de novo não duplica nem falha. (integração)

Relação com o `PLAN.md`: CA-1 e CA-4 com o critério 2; CA-10 com o 1; CA-11 com o 3; CA-20 a CA-22 com o 7.

## 6. Casos limite

- **Dono do telefone:** quem souber o número de outra pessoa pode trocar o e-mail dela ao reservar. Isso já vale para o nome; Turnstile e limites da D-027 atenuam. Risco aceito, e mais um motivo para não usar o e-mail como identidade nem prova.
- **E-mail só com caracteres aceitos hoje:** a regra existente recusa domínios acentuados (IDN). Mantido.
- **Validação e CHECK:** se o banco também restringir formato, a restrição não pode ser mais rígida que a do servidor, para nunca virar erro 500.
- **Anonimização durante uma reserva:** vale a serialização atual; nunca sobra cliente anonimizada com e-mail.
- **Salão suspenso:** nada muda. A edição é recusada (capacidade `configurar`) e a anonimização continua permitida (`lgpd`).
- **Formulário aberto antes do deploy:** a página pública antiga, sem o campo, recebe o erro de e-mail e mostra o campo. Na edição, campo ausente do POST não deve apagar o e-mail; só o campo presente e vazio apaga.
- **Fuso e virada de dia:** não se aplica, porque o e-mail não depende de data.

## 7. Dependências

D-053 mesclada antes (versão `2026-12-29-provisorio`). Toca contratos de D-022, D-025, D-026, D-029, D-031 e D-023. Sem variável de ambiente, pacote ou credencial nova.

## 8. Impactos prováveis

- **Dados (acionar o DBA):** coluna nova em `cliente`, CHECK da anonimização (recriar `cliente_anonimizacao_chk` ou criar outro), migração posterior a `20261127000000` e `tests/integration/db/drift.test.ts`. Sem índice nem UNIQUE.
- **Infraestrutura e CI:** nenhum previsto; DevOps dispensável.
- **Pontos do código que o arquiteto precisa resolver:**
  - `esquemaEmail` vive em um módulo que importa banco, integrações e ambiente. `clientes/validacao.ts` é puro e usado por vitrines, admin e denúncias; importar a regra de lá quebra essa pureza. Sugestão: mover a regra para um módulo puro (`src/lib/`) e reexportar.
  - Obrigatório no público e opcional na equipe usam a mesma `validarEntradaCliente` (chamada em `reservas/validacao.ts:53`, `reserva-equipe.ts:121`, `clientes/servico.ts:54,123` e `dev/reserva/acoes.ts:25`). A obrigatoriedade precisa ser explícita e não pode ser contornada pelo fluxo público.
  - Os resultados campo a campo descartam chaves desconhecidas: `[slug]/formulario.ts:120` e `agenda/nova/estado.ts:251` perderiam o erro de e-mail em silêncio.
  - `atualizar` (`repos/cliente.ts:213`) compara só nome e telefone para decidir se houve mudança.
- **Testes que anonimizam por SQL direto** passam a falhar se a cliente tiver e-mail: `tests/integration/reserva-publica/servico.test.ts:305` e `tests/integration/protecao/reserva-publica.test.ts:97`, entre outros. Devem limpar o e-mail também, sem enfraquecer o CHECK.
- **E2E que preenchem o passo final público:** `e2e/suporte/publico.ts`, `publico-*.spec.ts`, `reserva-publica*.spec.ts`, `protecao*.spec.ts` e `tester-d050.spec.ts`.

## 9. Dúvidas

**Bloqueantes:** nenhuma.

**Suposições adotadas (não bloqueiam; confirmar com o usuário quando convier):**
- S-1: na reserva feita pela equipe o e-mail é opcional, porque a pessoa pode estar ao telefone ou no balcão. O pedido fala de "quem marca", lido como a cliente na página pública.
- S-2: o e-mail informado na página pública substitui o guardado.
- S-3: lista e busca continuam só por nome e telefone.
- S-4: profissional e super admin não veem o e-mail.
- S-5: nenhum e-mail é enviado à cliente nesta demanda.

**Pendência entre demandas:**
- P-1: a página inicial ficará errada quando esta demanda entrar. `src/app/(inicio)/Duvidas.tsx:18` diz que a pessoa "informa nome e celular", e `page.tsx:115` tem o título "Quem marca não precisa criar conta", que o usuário pediu para tirar. A demanda da página inicial deve corrigir os dois e entrar antes ou junto.
