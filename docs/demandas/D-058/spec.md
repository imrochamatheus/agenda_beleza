# D-058 — Remarcar pelo link (página da pessoa com horário marcado) — spec

Autor: analista-requisitos. Base: `main` em `d67c253` (D-050 e D-051 mescladas).

Origem: **[M]** pedido do Matheus, **[L]** decisão do líder, **[S]** suposição a confirmar (§10), **[A]** decisão desta análise, **[P]** `PLAN.md`/`CLAUDE.md`.

> Pedido do Matheus: "Nesse momento vamos seguir sem agendamento pelo whatsapp, apenas com mensagem de lembrete sinalizando o agendamento e caso deseje remarcar ou alterar entrar em contato com o número ou clicar no link".

## 1. Problema
- Só a equipe remarca. `src/server/reservas/remarcar.ts` exige `TenantContext` e muda UM item. A troca de data é recusada quando há outro item não cancelado (RN-22 da D-050).
- Não existe página pública para um agendamento já feito. O único link individual é o de avaliação (`/{slug}/avaliar/<token>`, D-032).
- `PLAN.md:46` diz "Clientes solicitam mudanças diretamente ao salão; não há portal de cliente nesta versão". O pedido do Matheus altera essa linha.

## 2. Objetivo
Quem tem horário marcado abre um link individual, vê o agendamento e muda sozinho dia, horário e profissional, sem conta. O salão fica sabendo.

## 3. Escopo
**Entra:** gerador e conferência do link; página pública de consulta e remarcação; gravação da visita inteira; e-mail ao gestor; marca no detalhe da reserva e na agenda; vitrine `/dev/*`; testes; README, `CLAUDE.md` e `PLAN.md` (linhas 46 e 93).

**Fora:** enviar o link (o lembrete é a D-056; aqui nada chama o gerador em produção); cancelar; trocar, adicionar ou tirar serviço; conta de cliente; agendamento por WhatsApp; novo modelo de mensagem; aviso a profissionais; mudar a remarcação da equipe.

"Fora da primeira versão" (`PLAN.md:148`): a página não cria conta nem portal, pois dá acesso a um único agendamento.

## 4. Regras de negócio

### Link
- **RN-1 [L]** URL: `APP_URL/{slug}/remarcar/{token}`. O token tem 64 caracteres base64url: 16 bytes do id da reserva + 32 bytes de HMAC-SHA256 com `AVALIACAO_SEGREDO`. O HMAC usa um prefixo de domínio próprio e inclui o salão; um token de avaliação nunca vale aqui, nem o contrário. Sem tabela e sem env nova. Formato conferido antes do banco; HMAC comparado em tempo constante.
- **RN-2 [L]** `src/server/remarcacao-publica/link.ts` exporta `gerarLinkRemarcacao(ctx: SistemaContext, reservaId) => Promise<string | null>`, determinístico e com o slug atual. **[A]** Devolve `null` se a reserva não existe no salão do contexto ou não está no estado `alteravel` (RN-5) por prazo, status, anonimização ou salão suspenso. Não consulta horários, oferta de serviço nem o limite diário.
- **RN-3 [L]** O link vale para sempre a mesma reserva e continua valendo depois de remarcar, mostrando a situação atual. Slug antigo do salão continua resolvendo, como na D-032.

### O que a página mostra
- **RN-4 [L]** Início da visita = menor início entre os itens não cancelados. Itens cancelados são ignorados em tudo.
- **RN-5 [L][A]** Três situações, avaliadas nesta ordem a cada GET e de novo no envio:

  | Situação | Quando | Resposta |
  |---|---|---|
  | `invalido` | token malformado, adulterado ou de outro salão; reserva inexistente, cancelada, concluída ou com falta; visita já começou (`agora >= início`); cliente anonimizada | "Link inválido ou expirado.", sempre igual, sem motivo nem dado |
  | `so_consulta` | faltam menos de 2 h; algum item não cancelado não está `confirmado`; salão suspenso ou sem capacidade `agendar`; serviço inativo, profissional atual inativo ou sem vínculo com o serviço; limite da RN-17 atingido | agendamento atual + orientação para falar com o salão, sem formulário |
  | `alteravel` | os demais casos | agendamento atual + remarcação |
- **RN-6 [S]** Prazo: remarca se `agora <= início da visita − 2 h`. Constante única em `src/config`, usada pela página, pelo envio e pelo gerador.
- **RN-7 [L]** Mostra só: nome do salão, serviços, profissionais, data e horários (fuso do salão, via `format.ts`) e o telefone público do salão, se houver. Nunca nome, telefone ou e-mail da pessoa, em HTML, URL ou estado de formulário. Sem telefone público, orienta a falar com o salão, sem número.
- **RN-8 [S]** Pode mudar dia, horário e profissional de cada serviço. Para trocar, adicionar ou tirar serviço, ou cancelar, a página orienta a falar com o salão.

### Escolha do novo horário
- **RN-9 [L]** A visita inteira é remarcada junta: um dia e, para cada serviço, horário e profissional. Um item pode repetir o valor atual se ainda for oferecido.
- **RN-10 [L]** O novo horário segue todas as regras do agendamento público: jornada, funcionamento, bloqueios, grade, antecedência, janela, intervalo, vínculo e sem sobreposição. Nunca é encaixe: item remarcado grava `encaixe = false`. Sem segunda implementação das regras de disponibilidade.
- **RN-11 [L]** A ocupação atual da própria reserva não conta contra ela, nem na lista de horários nem na revalidação.
- **RN-12 [L][A]** Preço e duração gravados são mantidos. Os horários são calculados com a **duração gravada no item**, não com a do cadastro. Hoje `consultarDisponibilidadePorServico` usa a duração atual e não sabe ignorar uma reserva: precisa ser estendida, sem mudar o resultado para os chamadores atuais.

### Gravação
- **RN-13 [L]** Uma transação: revalida RN-5 e RN-10 sob as travas, na ordem canônica do projeto, e atualiza os itens. Tudo ou nada.
- **RN-14 [L][A]** `reserva.revisao` sobe uma vez e uma mensagem `remarcacao` é registrada, sem item específico. **Todos** os itens não cancelados recebem a nova revisão, mesmo os que não mudaram: a mensagem só cita itens da sua revisão (`mensagens/parametros.ts`) e deve citar a visita inteira. Valem as regras existentes de consentimento; mensagem anterior que deixou de valer é substituída.
- **RN-15 [A]** Trocas entre itens da própria reserva devem funcionar (ex.: A 9h e B 10h, com o mesmo profissional, viram B 9h e A 10h). As restrições `reserva_item_sem_sobreposicao` e `reserva_item_mesma_reserva_sem_sobreposicao` são conferidas linha a linha, e atualizar item a item geraria conflito falso. Arquiteto e DBA escolhem a técnica, sem enfraquecer a garantia do banco.
- **RN-16 [L][A]** O envio leva a revisão vista na página:
  - revisão mudou e o agendamento atual é igual ao pedido (duplo envio): mostra o sucesso, sem gravar, avisar nem contar de novo;
  - revisão mudou e o agendamento é outro: não grava; avisa que mudou e mostra o atual;
  - pedido igual ao atual: não grava nem avisa; informa que nada mudou;
  - horário tomado: mantém o agendamento antigo, avisa e mostra horários atualizados.
- **RN-17 [S]** Máximo de 5 remarcações gravadas por reserva por dia civil (fuso do salão) pelo link, contadas com a reserva travada. Recusas e repetições não contam; as da equipe também não. **[A]** `rate_limit_janela` não serve como está: `protecao/limpeza.ts` apaga janelas após cerca de 1 h além da maior janela configurada.
- **RN-18 [M][L]** A tela de sucesso começa com "Plim, marcado!" e mostra o agendamento novo.

### Aviso ao salão
- **RN-19 [L][S]** Depois do commit, um job com novas tentativas envia um e-mail ao gestor, pela porta existente, com serviços, antes e depois (data, horário, profissional) e link para a reserva no painel. Um e-mail por remarcação gravada. Falha de fila ou de envio nunca desfaz a remarcação. **[A]** Sem nome, telefone nem link da pessoa. Só vai a e-mail confirmado.
- **RN-20 [A]** O "antes" some do banco no commit, e o contrato das filas só aceita identificadores (`queue/filas.ts`). O desenho o preserva numa tabela própria (`design.md` DD-1), sem dado pessoal no payload. Duas remarcações seguidas geram dois e-mails, cada um com o seu antes e depois.
- **RN-21 [L]** Tabela nova `reserva_remarcacao_cliente`, uma linha por remarcação gravada pelo link; a marca usa o instante da mais recente. O detalhe mostra "Remarcado pelo link em {data} às {hora}"; a agenda mostra um sinal discreto com texto acessível. **[A]** Remarcação posterior da equipe não apaga a marca. O profissional a vê só nas reservas em que já tem acesso.

### Proteção
- **RN-22 [L]** O GET nunca altera agendamento, mensagem, marca ou cota diária (prévias de link abrem o endereço). O contador por IP é a única escrita.
- **RN-23 [L][A]** Limite por IP antes de conferir o token, reaproveitando os escopos existentes (sem env nova): `disponibilidade` no GET e `reserva` no envio. Excedido: aviso genérico, sem dado do agendamento. Sem Turnstile.
- **RN-24 [L]** Cabeçalhos: `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: strict-origin`. O token nunca aparece em log, erro, payload de job ou e-mail.
- **RN-25 [L]** Funciona sem JavaScript, por teclado, em 375×812, com cores por tokens e ponto de quebra único.

## 5. Critérios de aceitação
- **CA-1** (RN-1) Dado token com um caractere trocado, de outra reserva, de outro salão ou de avaliação, então a resposta é a de `invalido`, e um token malformado não gera consulta de reserva.
- **CA-2** (RN-2) Dada reserva alterável, `gerarLinkRemarcacao` devolve sempre a mesma URL, que abre a página. Dada reserva cancelada, já iniciada, a menos de 2 h, de cliente anonimizada, de salão suspenso ou de outro salão, devolve `null`.
- **CA-3** (RN-5) Para cada causa de `invalido`, status HTTP e corpo são idênticos.
- **CA-4** (RN-5) Para cada causa de `so_consulta`, a página mostra o agendamento atual e a orientação, sem formulário; um envio forjado é recusado e nada muda.
- **CA-5** (RN-6) A exatamente 2 h do início, remarca. Com 1 ms a menos, no GET ou entre o GET e o envio, não remarca.
- **CA-6** (RN-7) O HTML de todas as situações e passos, a URL e os campos ocultos não contêm nome, telefone nem e-mail da pessoa.
- **CA-7** (RN-9, RN-13, RN-14) Dada reserva com 3 serviços, um deles cancelado, quando a pessoa muda o dia, então os 2 ativos mudam juntos, o cancelado fica igual, `revisao` sobe 1, há 1 mensagem `remarcacao` que cita os 2 serviços, e os derivados da reserva batem (`conferirDerivados`).
- **CA-8** (RN-10) Horário fora da jornada, do funcionamento, da grade, da antecedência ou da janela, em bloqueio, ocupado ou com profissional sem vínculo não é oferecido e, forjado no envio, é recusado. Reserva que era encaixe e foi remarcada fica com `encaixe = false`.
- **CA-9** (RN-11) Dado item das 9h às 10h, 9h30 com o mesmo profissional é oferecido e aceito, se livre para os demais.
- **CA-10** (RN-12) Dado serviço reservado com 60 min e R$ 100, depois alterado para 90 min e R$ 150, os horários oferecidos cabem em 60 min, e o item remarcado mantém 60 min e R$ 100.
- **CA-11** (RN-15) A troca de posição entre dois itens da mesma reserva, com o mesmo profissional, é gravada sem conflito.
- **CA-12** (RN-16) Dado horário tomado entre a escolha e o envio, o agendamento antigo fica intacto, sem mensagem nem e-mail, e a página mostra o aviso e horários atualizados, também sem JavaScript.
- **CA-13** (RN-16) Dados 10 envios simultâneos do mesmo formulário, há 1 alteração, 1 mensagem, 1 e-mail e 1 uso da cota, sem erro 5xx nem impasse.
- **CA-14** (RN-16) Dada remarcação pela equipe depois de aberta a página, o envio antigo não a sobrescreve e a página mostra o agendamento atual.
- **CA-15** (RN-13) Em 10 rodadas, link × nova reserva no mesmo horário, link × remarcação da equipe, link × cancelamento e link × anonimização terminam sem impasse, sem sobreposição e com estado coerente.
- **CA-16** (RN-17) A 6ª remarcação no mesmo dia civil é recusada, mesmo depois de rodar a limpeza de limites; no dia seguinte volta a ser aceita.
- **CA-17** (RN-3, RN-18) Após o sucesso, a página começa com "Plim, marcado!", e reabrir o mesmo link mostra o horário novo.
- **CA-18** (RN-19, RN-20) O gestor recebe um e-mail com serviços, antes, depois e link do painel, sem dado da pessoa. Com falha temporária, o envio é repetido. Com a fila fora do ar, a remarcação e a marca permanecem.
- **CA-19** (RN-21) A marca aparece no detalhe e na agenda depois de remarcar pelo link, continua após remarcação da equipe e não aparece em reservas remarcadas só pela equipe. A agenda mantém 6 instruções SQL.
- **CA-20** (RN-22) 10 GETs em qualquer passo não mudam `reserva`, `reserva_item`, `mensagem` nem a cota diária.
- **CA-21** (RN-23, RN-24) O limite por IP excedido não revela o agendamento; os três cabeçalhos estão em todas as respostas da rota; o token não aparece em logs, jobs nem `email_log`.
- **CA-22** (RN-25) E2E sem JavaScript e por teclado, em 375×812, sem rolagem horizontal e com zero violações do axe em todas as situações.
- **CA-23** Os testes atuais de agendamento público e de remarcação da equipe continuam passando; resultado igual com `TZ=UTC` e `TZ=America/Sao_Paulo`; cobertura ≥ 90%.

## 6. Casos limite
- Virada do dia: prazo por instante; "hoje", janela e limite diário no fuso do salão.
- Salão com antecedência menor que 2 h: a pessoa pode marcar para dentro do prazo, e o link passa a `so_consulta`.
- Data atual além da janela (reserva da equipe): aparece, mas só se escolhe data dentro da janela.
- Reserva criada pela equipe ou sem consentimento de mensagens: o link funciona, e a mensagem nasce `nao_enviada`.
- Nenhum horário livre: estado vazio, com o contato do salão.
- O limite de 3 reservas futuras por número não se aplica, pois nada é criado.

## 7. Dependências
D-023 a D-032, D-038, D-043, D-050 e D-051. A D-056 consome a RN-2. O nome Plim vem do PR 115: fora "Plim, marcado!", esta demanda não troca marca nem altera outras confirmações.

## 8. Impactos
- **DBA:** sim. Tabela da RN-21 (também serve à contagem da RN-17 e ao antes e depois da RN-20), estratégia da RN-15, filtro novo em `consultaOcupacoes`.
- **DevOps:** só se a fila nova exigir mudança de worker ou compose. Sem env nova.
- **Web-designer:** sim. Página pública (consulta, escolha, sucesso, avisos) e marca no painel.
- **Termos:** `termos-documentos.ts:37` diz que o salão pode remarcar; continua verdadeiro. **[A]** Sem mudança de texto nem de versão nesta demanda.

## 9. Riscos
- Quem receber o link encaminhado consegue remarcar. Mitigação: dados mínimos, prazo, limite diário e aviso ao gestor.
- Trocar `AVALIACAO_SEGREDO` invalida todos os links já enviados.
- O modelo `remarcacao` tem um só campo de horário: com vários serviços, mostra o primeiro. É o comportamento atual; o detalhe completo está na página.
- Se o processo cair entre o commit e a fila, o e-mail pode se perder. A marca no painel cobre o caso.

## 10. Suposições para o Matheus
Nenhuma bloqueia.
1. A pessoa muda só dia, horário e profissional. Para cancelar ou mexer nos serviços, fala com o salão.
2. Pode remarcar até 2 horas antes do início do primeiro serviço.
3. No máximo 5 remarcações por agendamento por dia pelo link.
4. Só o gestor recebe o e-mail; profissionais veem a mudança na agenda.
