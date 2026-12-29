# D-056, segunda parte: canais (critérios e desenho)

Bases: `lider.md` ("Segunda parte", C-1 a C-11) e `design.md`. Aqui só o que muda. **DBA acionado** (§3). DevOps dispensado: variáveis só saem, e `EMAIL_*` já chega ao worker por `env_file`. Web-designer dispensado (C-10).

## 1. Solução
O **canal é decidido no registro e gravado na linha**; o T1 nunca o troca. Um só outbox, uma só fila (`whatsapp-reserva` mantém o nome: renomear perderia jobs em voo). A linha segue única por `reserva:tipo:revisao`, sem o canal na chave: é isso que impede lembrete por WhatsApp e por e-mail da mesma reserva.

Descartadas: decidir o canal no T1 (uma retentativa poderia trocar de canal depois de um envio incerto e duplicar); segunda fila ou tabela (C-2); converter na migração as linhas antigas pendentes para e-mail (essas clientes não têm e-mail).

### Decisões
- **E-1, canal aposentado:** linha `whatsapp` cujo tipo não é `lembrete` termina no T1 em `nao_enviada/canal_desativado`. Uma regra cobre `confirmacao` pendente (C-1), os outros três tipos antigos e o reenvio do super admin.
- **E-2, limite:** conta por `criado_em` no mês civil do salão. Contam `pendente`, `enviando`, `enviada` e `falhou/resultado_incerto` (pode ter saído e sido cobrada); as demais não.
- **E-3, credencial de e-mail recusada (`autenticacao`) é temporária**, embora a porta diga permanente: é falha do operador, como `configuracao_invalida` no WhatsApp. Senão uma senha vencida perderia todos os avisos.
- **E-4, contato nunca fica vazio:** WhatsApp do salão → telefone → `APP_URL/<slug atual>` → `APP_URL`.
- **E-5, link de remarcação:** pedido só para `lembrete` por WhatsApp (e-mail não é verificado; revisto na junção com a D-057). Ausente, `null`, vazio, não http(s) ou exceção: segue sem link.
- **E-6, e-mails sem o nome da cliente:** o endereço não é verificado e pode ser de outra pessoa.
- **E-7, consentimento também cobre lembrete por e-mail:** C-4 pode mandá-lo por e-mail, e o texto de C-9 só citaria WhatsApp. O texto do §5 diz "por WhatsApp ou e-mail".

## 2. Critérios de aceitação
- **CB-1** Criar reserva (pública ou equipe) não grava `mensagem` nem enfileira; o resultado `criada` não tem mais `confirmacao`; a tela mostra "Plim, marcado!".
- **CB-2** `registrarMensagem('confirmacao')` lança `RangeError` antes do banco (e o tipo da entrada a exclui).
- **CB-3** Remarcar, cancelar item, cancelar todos e concluir gravam uma linha `email`, com `destinatario_email` e `destinatario_e164` nulo, e enviam pela porta de e-mail; a de WhatsApp não é chamada.
- **CB-4** Lembrete abaixo do limite: linha `whatsapp`, porta do WhatsApp com `salao, data, itens, contato`, a de e-mail não é chamada.
- **CB-5** Cliente sem e-mail: os três tipos de e-mail nascem `nao_enviada/sem_email`, sem job, com o motivo de C-3; a operação na reserva conclui igual. E-mail apagado entre registro e envio: mesmo fim no T1. E-mail corrigido: vale o atual.
- **CB-6** 299 no mês: o 300º sai por WhatsApp; o 301º, por e-mail; sem e-mail, `nao_enviada/limite_mensal`. Outro salão, outro mês, outro tipo, outro canal e encerradas sem envio não contam.
- **CB-7** O mês vira à meia-noite local (São Paulo, Manaus e Noronha; processo em UTC e em São Paulo).
- **CB-8** Mudar o limite, ou ele ser atingido, depois do registro não muda o canal da linha; retentativa e reenvio usam o mesmo.
- **CB-9** Linha antiga `whatsapp` de `confirmacao`, `remarcacao`, `cancelamento` ou `convite_avaliacao`, pendente ou reenviada: `nao_enviada/canal_desativado`, sem tentativa nem chamada. As finalizadas continuam legíveis no painel e na fila do admin.
- **CB-10** `contato` segue E-4, formatado por `formatarTelefone`; com link, `<número> ou <link>`; sem número e com link, só o link.
- **CB-11** Gerador de remarcação ausente, `null` ou com erro: o lembrete sai com o contato sem link. O link não aparece em `mensagem`, tentativa, log, erro nem job.
- **CB-12** Assunto e corpo iguais ao §4, no fuso do salão, sem quebra de linha no assunto mesmo com nome de salão ou serviço malformado; sem nome nem telefone da cliente.
- **CB-13** Falhas de e-mail seguem §3.3: temporária volta a `pendente` com backoff; permanente vai a `falhou` na hora; o corpo, o link e o endereço nunca entram em erro ou log.
- **CB-14** Concorrência e idempotência valem nos dois canais: 10 registros iguais → 1 linha; 2 executores → 1 envio; 10 varreduras → 1 linha por reserva; sem `23505` nem impasse.
- **CB-15** Anonimizar limpa `destinatario_email` de todas as mensagens da cliente e cancela as pendentes. Nenhuma linha terminal criada por T1, substituição ou recusa de reenvio guarda destinatário.
- **CB-16** `WHATSAPP_ADAPTER=real` exige só token, phone id e `WHATSAPP_TEMPLATE_LEMBRETE`; as quatro variáveis antigas são ignoradas e não aparecem no código, em `.env.example` nem no README.
- **CB-17** Consentimento, Termos e Privacidade iguais ao §5, mesma versão, hash refeito, entradas antigas intactas.
- **CB-18** Rótulos e textos do §6 na reserva, na fila do admin e nas vitrines; o admin mostra canal e destinatário mascarado, nunca o e-mail inteiro no DTO ou no HTML.
- **CB-19** Outro salão, id malformado e profissional sem item: mesmas recusas de hoje. Agenda segue com 6 instruções SQL; varredura e plano (CA-28) inalterados.
- **CB-20** Nenhum texto fora de `src/app/(inicio)/**` diz que confirmação, remarcação, cancelamento ou avaliação vai por WhatsApp (teste estático em `src/`, exceto testes, com a lista de frases antigas do §6 e do §5, não um padrão genérico).

## 3. Contratos
### 3.1 Dados (para o DBA)
- Tipo novo `canal_mensagem ('whatsapp','email')`; `mensagem.canal canal_mensagem NOT NULL`. Linhas antigas: `'whatsapp'`, todas. **Sem DEFAULT no fim** (use um só para preencher e retire): quem insere sempre diz o canal.
- `mensagem.destinatario_email text NULL`. Linhas antigas: `NULL`.
- `mensagem_destinatario_canal_chk`: `(canal = 'whatsapp' AND destinatario_email IS NULL) OR (canal = 'email' AND destinatario_e164 IS NULL)`.
- `mensagem_canal_tipo_chk`: `canal = 'whatsapp' OR tipo <> 'confirmacao'`. Não dá para proibir WhatsApp nos outros tipos: as linhas antigas o têm.
- `mensagem_destinatario_email_chk`: a **mesma** regra de formato que a D-057 puser em `cliente.email` (não inventar outra: divergência faria o T1 falhar com 23514).
- `UNIQUE (reserva_id, tipo, revisao)`, `mensagem_item_tipo_chk`, índices e `PREDICADO_VIGENTE` não mudam. `confirmacao` fica no enum. Nenhum UPDATE nas pendentes antigas (E-1).
- **Contagem do limite**, no registro, dentro da transação, sem trava; tipo, canal e estados são literais:
```sql
SELECT count(*)::int FROM mensagem m
 WHERE m.salao_id = $salao::uuid AND m.criado_em >= $de::timestamptz AND m.criado_em < $ate::timestamptz
   AND m.tipo = 'lembrete' AND m.canal = 'whatsapp'
   AND (m.estado IN ('pendente','enviando','enviada') OR (m.estado = 'falhou' AND m.erro_codigo = 'resultado_incerto'))
```
  O índice `mensagem_salao_id_criado_em_idx` já serve; medir com 5.000 mensagens do salão no mês e 500 contagens seguidas. Índice parcial só se passar de ~5 ms cada.
- A migração vem **depois** da de `cliente.email` (D-057). Avaliar a reversão: linhas `email` não cabem no modelo antigo.

### 3.2 Registro e T1
```ts
// mensagens/tipos.ts — união própria, ainda conferida contra o enum; não deriva mais de ModeloWhatsApp
export type TipoMensagem = 'confirmacao' | 'remarcacao' | 'cancelamento' | 'convite_avaliacao' | 'lembrete';
export type TipoRegistravel = Exclude<TipoMensagem, 'confirmacao'>;
export type CanalMensagem = 'whatsapp' | 'email';
export type GeradorLinkRemarcacao = (ctx: SistemaContext, reservaId: string) => Promise<string | null>;
// CODIGOS_ERRO += semEmail 'sem_email', limiteMensal 'limite_mensal', canalDesativado 'canal_desativado'
// config/lembretes.ts
export const LIMITE_LEMBRETES_WHATSAPP_MES = 300;
// mensagens/limite-lembretes.ts (puro; só fuso.ts)
export function mesCivil(agora: Date, fuso: string): { de: Date; ate: Date };
// mensagens/elegibilidade.ts (puro)
export const canalAposentado = (tipo: TipoMensagem, canal: CanalMensagem) => canal === 'whatsapp' && tipo !== 'lembrete';
export function decidirCanal(tipo: TipoRegistravel, lembretesNoMes: number): CanalMensagem;
// decidirElegibilidade: entrada += canal, email: string | null, limiteAtingido?: boolean
// repos/mensagem.ts
contarLembretesNoMes(ctx, janela: { de: Date; ate: Date }): Promise<number>;
```
- **Registro:** `contextoDeRegistro` passa a trazer `email` e `fuso` (JOIN em `salao`, sem trava; `FOR KEY SHARE OF c` igual) → só para lembrete com consentimento válido, `contarLembretesNoMes` → `decidirCanal` → elegibilidade → `inserir` com `canal` e um só destinatário.
- **Elegibilidade, nesta ordem:** anonimizada → consentimento do tipo → destinatário. Canal `email` sem e-mail: `limite_mensal` se for lembrete desviado (`limiteAtingido`, só no registro), senão `sem_email`.
- **T1 (`decidirNoEnvio`):** anonimizada → **canal aposentado** → vigência → prazo → consentimento → destinatário do canal. `iniciarEnvio` lê `m.canal`, grava o destinatário atual só na coluna do canal e devolve `destino: { canal, endereco }` no lugar de `destinatarioE164`. O contexto ganha `email`, `salaoWhatsapp`, `salaoTelefone` e `slugAtual`.
- **`enviarMensagem`:** entre T1 e T2, sem transação, monta o contato e chama `enviarModelo` ou `email.enviar(montarEmail(...))`; T2 igual (`provedor_mensagem_id` recebe o `messageId` ou o id do `email_log`). `DependenciasEnvio` ganha `email: () => PortaEmail`, `appUrl: () => string` e `gerarLinkRemarcacao?`. Os logs ganham `canal`.
- **Worker:** `src/worker/app-url.ts` lê `validarEnv(process.env).APP_URL` (o pipeline e os handlers não leem ambiente); `criarWhatsappReserva` passa `integracoes().email` e o repasse opcional do gerador, **sem** ligá-lo.
- `destinatario_email = NULL` acompanha todo `destinatario_e164 = NULL`: `anonimizarDaCliente` (e no filtro `IS NOT NULL`), `substituirNaoVigentes`, `reenviar` e o terminal do T1.
- **Dependência da D-057 em 3 pontos:** o fragmento SQL único `EMAIL_DA_CLIENTE` (`c.email`) (`repos/mensagem.ts`), usado nos dois contextos; `criarCenarioMensagem` nos testes; a migração. Limpar `cliente.email` ao anonimizar é da D-057.

### 3.3 Erros do e-mail (`classificar` em `envio.ts`)
| Origem | Resultado | `erro_codigo` |
|---|---|---|
| `ErroEnvioEmail` `conexao`, `autenticacao` (E-3) | temporário | `email_conexao`, `email_autenticacao` |
| `ErroEnvioEmail` `recusado`, `outro` | conforme `temporario` | `email_recusado`, `email_outro` |
| `ErroValidacaoEmail` `para` / demais campos | permanente | `email_invalido` / `email_conteudo` |
| qualquer outro | temporário | `erro_desconhecido` |

### 3.4 WhatsApp
`MODELOS_WHATSAPP = ['lembrete']`; `ORDEM_PARAMETROS.lembrete = ['salao','data','itens','contato']`; saem de `ambiente.ts`, `mapeamento.ts`, `.env.example`, README e guia as variáveis `WHATSAPP_TEMPLATE_{CONFIRMACAO,REMARCACAO,CANCELAMENTO,CONVITE_AVALIACAO}`. O nome sugerido `agenda_lembrete` fica (nada foi submetido). Texto de C-5 em `docs/whatsapp-templates.md`; sai o texto dos outros quatro.

## 4. E-mails (`src/server/mensagens/emails.ts`, puro: `montarEmail(tipo, d): { assunto, texto }`)
`{itens}` = uma linha por serviço: `10:00 Escova com Ana`. Itens: os mesmos de `montarParametros`. Todo corpo começa com `Olá!` e linha em branco e termina com linha em branco e:
`Mensagem automática enviada pelo {siteConfig.name} em nome do salão {salao}. Não responda a este e-mail.`

| Tipo | Assunto | Corpo |
|---|---|---|
| `lembrete` | `Lembrete: seu horário no {salao} em {data}` | `Lembrete do seu horário no {salao}, em {data}:` ⏎ `{itens}` ⏎⏎ `Se precisar mudar algo, fale com o salão: {contato}` |
| `remarcacao` | `Seu horário no {salao} foi remarcado para {data}` | `Seu horário no {salao} foi remarcado. O novo dia e hora: {data}` ⏎ `{itens}` ⏎⏎ `Se precisar mudar algo, fale com o salão: {contato}` |
| `cancelamento` | `Horário cancelado no {salao} em {data}` | `Foi cancelado no {salao}, em {data}:` ⏎ `{itens}` ⏎⏎ [se restar item confirmado: `Os outros serviços dessa reserva continuam marcados.` ⏎⏎] `Qualquer dúvida, fale com o salão: {contato}` |
| `convite_avaliacao` | `Como foi seu atendimento no {salao}?` | `Obrigado por ter vindo ao {salao}. Conte como foi por este link, que é só seu:` ⏎ `{link}` ⏎⏎ `Qualquer dúvida, fale com o salão: {contato}` |

"Foi remarcado" é neutro de propósito: serve quando a própria pessoa remarcar (D-058). No simulado o corpo, com o link, fica em `email_log`, como já ocorre com os links de conta.

## 5. Consentimento, Termos e Privacidade
- `mensagens_reserva`, final: `, e concordo em receber o lembrete do meu horário por WhatsApp ou e-mail e os avisos de remarcação e cancelamento por e-mail.`
- `convite_avaliacao`: só troca `por WhatsApp` por `por e-mail`.
- Termos, `reservas` §2: `A reserva fica confirmada quando a tela de confirmação é exibida. O salão pode remarcar ou cancelar a reserva e, se houver e-mail no seu cadastro, você será avisada por ele.`
- Termos, seção `mensagens` (id mantido), título `Mensagens sobre a reserva`: (1) `Ao reservar, você concorda em receber mensagens sobre a própria reserva: o lembrete do horário, por WhatsApp ou e-mail, e os avisos de remarcação e cancelamento, por e-mail. A confirmação aparece na tela ao terminar a reserva. Não enviamos mensagens promocionais.` (2) `O convite para avaliar o atendimento vai por e-mail e só é enviado se você marcar essa opção, que vem desmarcada.`
- Privacidade, `finalidades` §1: `Usamos seus dados para registrar e administrar sua reserva, para enviar o lembrete do horário por WhatsApp ou e-mail e para avisar por e-mail sobre remarcação e cancelamento. Se você aceitar, também enviamos por e-mail o convite para avaliar o atendimento.`
- Privacidade precisa citar o e-mail em `dados-coletados` §1 e em `seus-direitos` §2 (anonimização), e Termos em `reservas` §1. São textos da D-057; se ela não os mudou, mudar aqui: `seu nome, seu número de WhatsApp e seu e-mail` e `apaga seu nome, seu telefone e seu e-mail`. **Refazer o hash só depois do rebase.**

## 6. Rótulos e textos fixos
- `rotuloDaMensagem` recebe `canal`: `enviada`, `falhou`, `pendente` e `enviando` ganham `por WhatsApp` / `por e-mail` no fim ("Lembrete enviado por WhatsApp", "Falha ao enviar remarcação 1 por e-mail", "Cancelamento aguardando envio por e-mail"); os demais estados não citam canal.
- Motivos de `nao_enviada`: `sem_email` "A cliente não tem e-mail cadastrado. Avise por telefone."; `limite_mensal` "O limite de lembretes por WhatsApp deste mês acabou e a cliente não tem e-mail cadastrado. Avise por telefone."; `canal_desativado` "Este aviso não é mais enviado por WhatsApp.". De `falhou`: `email_invalido` e `email_recusado` "O e-mail da cliente não foi aceito. Confira o endereço ou avise por telefone.".

| Onde | Texto novo |
|---|---|
| `SituacaoMensagens.tsx:8,17` | "Nenhuma mensagem para a cliente nesta reserva." / título "Mensagens para a cliente" |
| `FormularioDados.tsx:57` | "Anote os horários. Para reservas marcadas com antecedência, enviamos um lembrete por WhatsApp ou e-mail." |
| `painel/agenda/reservas/[id]/estado.ts:66,67,253,258` | "A cliente será avisada por e-mail, se tiver e-mail cadastrado e tiver aceitado as mensagens."; "A cliente receberá um único e-mail, se…" (mesma condição); nos dois textos de cancelamento, a mesma condição |
| `TelaDeMensagens.tsx:119` | "Será enviada uma nova mensagem por {canal} para esta cliente. Se a anterior chegou, ela receberá duas." |
| admin: fila, detalhe | `MensagemAdminDTO` ganha `canal`; "Para" usa o novo `mascararEmail` de `format.ts` (`a***@dominio.com`; malformado → `—`); `canal` e `destinatario_email` entram nas duas projeções de `admin-mensagens.ts`, sem mudar o plano |
| `dev/componentes/Vitrine.tsx:256,393` | "O horário será marcado na agenda." |
| Vitrines `mensagens-reserva`, `admin-mensagens`, `agenda` (`demonstracao.ts:159`), `reserva-nova` (`demonstracao.ts:112`) | canal por tipo; exemplos de `confirmacao` só como linha antiga; motivos novos |
| Comentários que dizem "mensagens de WhatsApp" (`mensagens/tipos`, `repos/{mensagem,index,tipos}`, `agenda/tipos`, `avaliacoes/convite`) | "mensagens da reserva" |

Não há página de ajuda no produto. **Documentos:** README (l. 105–117, 408, 424, 434, 470, 537–541, 617, 671–692, 696–701, 732, 865, 1015–1055), `PLAN.md` (l. 43, 69, 88–104, 158, 166), `docs/trinks-alinhamento.md` (l. 21, 37, 134, 135, 150, 151, 215, 220, 283, 331, 358, 359), `docs/GUIA_TESTES_LOCAIS.md` (l. 40, 171–189, 261, 445, 511–549, 649–671, 770, 794, 853, 898), `docs/whatsapp-templates.md`, `.env.example`. `CLAUDE.md` é do líder. O README diz que `EMAIL_ADAPTER` e `SMTP_*` agora valem também para o worker.

## 7. Testes
| Grupo existente | O que fazer |
|---|---|
| `mensagens/{concorrencia,idempotencia,reconciliacao,reenvio,repos}` | mesma asserção com `lembrete` (WhatsApp) no lugar de `confirmacao`; `criarCenarioMensagem` com `versaoTermos: VERSAO_TERMOS` (início a 7 dias está no prazo). Duplicar com `remarcacao` (e-mail) os casos de 10 registros, 2 executores e reenvio duplo |
| `mensagens/{envio,itens,substituicao,registro}` | backoff, permanente, anonimização, consentimento, sem PII e esgotamento em `it.each` dos dois canais; confirmação consolidada (CA-37) vira lembrete; CA-38 a 42 por e-mail |
| `mensagens/{convite}`, `avaliacoes/convite` | link lido em `email_log.corpo`; ausência do link em `mensagem`, tentativa, log e job permanece |
| `mensagens/{vigencia,migracao}`, `agenda/falha-mensagem` | paridade mantém os 5 tipos; `migracao` passa a comparar `TipoMensagem` (não `MODELOS_WHATSAPP`) com o enum e o 4º modelo real vira `lembrete` |
| `reservas/**`, `politica/reservas`, `protecao/futuras`, `reserva-publica/servico` | criação: esperar **zero** mensagens e nenhum job. Os casos "fila fora do ar", "enfileirar só após o commit" e "falha no INSERT de mensagem desfaz tudo" **mudam para remarcar/cancelar** (`reservas/alteracao/`), não são apagados; `atomicidade` da criação perde só a etapa `mensagem`; `criarReserva` perde `deps.enfileirar` |
| `clientes/anonimizacao*` | acrescentar `destinatario_email`; pendente e enviando nos dois canais |
| `whatsapp/{ambiente,mapeamento,port,real,tester-d047}`, `whatsapp-real`, `whatsapp-{simulado,concorrencia}`, `registry`, `env`, `check-env`, `worker/iniciar`, `documentacao` | um modelo, 4 parâmetros, variáveis restantes; todos os casos de erro, vazamento e timeout ficam |
| INSERT direto em `mensagem` (`vigencia:102`, `lembretes-plano:36`, `migracao:76`, `admin/plano:30`, `agenda/repo:360`, `clientes/edicao:53`, `db/reserva-item-exclusion:398,422`) | informar `canal` |
| rótulos, telas, vitrines e E2E (`mensagens-situacao*`, `admin-mensagens*`, `tester-d050:110-116`, `FormularioDados`, `DetalheDaReserva`, `termos`) | textos e contagens novos; `tester-d050` espera 0 mensagens |

`tests/support/mensagens.ts`: `email` no cenário (padrão `cliente-<sufixo>@exemplo.test`; `null` permitido), `canal` em `criarMensagem` (padrão `whatsapp` para `lembrete` e `confirmacao`, `email` para os demais), leitura de `email_log`. `criarPipeline` aceita `email` (padrão simulado); falhas de e-mail vêm de uma porta falsa injetada, sem controle novo no simulado.

**Novos:** unidade: `emails`, `limite-lembretes`, `decidirCanal`, contato, classificação, `mascararEmail` (CB-7, 10, 12, 13). Integração: `mensagens/canais.test.ts` (CB-3 a 6, 8, 9, 11, 15), concorrência ×10 (CB-14), CHECKs em `db/`. Estático: CB-16 e CB-20. E2E: vitrines com axe (CB-18).

## 8. Tarefas (um desenvolvedor, em sequência; começa após rebase sobre a D-057 e migração do DBA)
| T | Entrega | Arquivos | CB | Pronto quando |
|---|---|---|---|---|
| **T-7** | Porta e adaptador do WhatsApp, variáveis, termos, tipos | `integrations/whatsapp/*`, `.env.example`, `config/{termos*,lembretes}.ts`, `mensagens/tipos.ts`, `repos/tipos.ts` | 16, 17 | unidade desses módulos verde |
| **T-8** | Registro, T1, e-mails, limite, repositórios, worker | `mensagens/*`, `repos/mensagem*.ts`, `src/worker/{app-url,handlers/whatsapp-reserva}.ts`, `tests/support/mensagens.ts`, `tests/integration/mensagens/**` | 2 a 15 | `mensagens/` verde, concorrência 10 de 10, dois fusos |
| **T-9** | Fim da confirmação na criação | `reservas/{criar-reserva,tipos,reserva-equipe}.ts`, `dev/reserva-nova`, testes de `reservas/`, `politica/`, `protecao/`, `clientes/`, `avaliacoes/` | 1, 15, 19 | typecheck verde; casos de fila migrados para `alteracao/` |
| **T-10** | Rótulos, admin, telas, vitrines, E2E | arquivos do §6, `repos/admin-mensagens.ts`, `admin/mensagens*.ts`, `lib/format.ts` | 18, 20 | testes de tela, E2E e axe verdes |
| **T-11** | Documentos e fecho | documentos do §6, `documentacao.test.ts`, `dev.md` | 16, 20 | lint, typecheck, build, cobertura ≥ 90% e E2E completos |

## 9. Invariantes e riscos
Escopo por salão, exclusion, auditoria e webhook: inalterados; a contagem filtra `salao_id`. Ordem de travas: igual (contagem e leitura do salão não travam). Adaptadores só pelas portas. Salão suspenso segue avisando.

- **R-6, buraco criado por C-1:** a regra das 27 h (L-5) existia porque "a cliente acabou de receber a confirmação". Sem confirmação, quem marca com menos de 27 h **não recebe nada**; se a equipe marcou por telefone, ela nem viu a tela. Mantido como está; levar a Matheus (alternativa barata: confirmação por e-mail só nas reservas da equipe).
- **R-7, aceites antigos:** quem aceitou "por WhatsApp" passará a receber por e-mail se a equipe cadastrar o endereço. C-9 mantém a regra atual. Aceitável só se ainda não houver clientes reais (o líder confirma); com clientes, exigiria corte por versão, como `VERSAO_COM_LEMBRETE`.
- **R-8:** e-mail real duplica se o SMTP aceitar e a resposta se perder (como R-4). Sem devolução automática (bounce): `enviada` significa aceita pelo servidor.
- **R-9:** a mensagem que nasceu `sem_email` não renasce se o e-mail for cadastrado depois (chave única).
- **R-10:** o modelo termina em `{{4}}.`; a Meta recusa variável no fim, mas aceita pontuação depois dela segundo a Twilio (https://twilio.com/docs/whatsapp/tutorial/message-template-approvals-statuses). Não confirmado na Meta; se recusar, acrescentar uma frase curta ao fim.
