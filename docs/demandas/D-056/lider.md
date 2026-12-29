# D-056: decisões do líder (lembrete de horário por WhatsApp)

Pedido de Matheus: mensagens de WhatsApp em três momentos: marcou, **lembrete** e avaliação. Confirmação e avaliação existem; falta o lembrete.
Base do branch: PR 115 (D-053, marca Plim), que já troca nome, Termos e o texto da confirmação.

## Decisões
- **L-1, varredura em vez de job futuro.** Um cron do worker (fila nova `lembretes`, `exclusive`, a cada 5 min) procura reservas que entram na janela e só então cria a mensagem `lembrete`. Nada é agendado ao marcar; cancelamento e remarcação valem por construção.
- **L-2, um lembrete por reserva**, com todos os itens confirmados (mesmos parâmetros da confirmação: `salao`, `data`, `itens`). A hora de referência é o primeiro item confirmado.
- **L-3, antecedência:** 24 h (SUPOSIÇÃO; Matheus não disse). Variável `LEMBRETE_ANTECEDENCIA_HORAS`, inteiro de 1 a 72, padrão 24, lida pelo worker. Com 24 h o aviso sai na mesma hora do dia do atendimento, portanto nunca de madrugada.
- **L-4, janela:** `agora + 24h - 3h < inicio <= agora + 24h` e sempre `inicio > agora`. As 3 h (constante `TOLERANCIA`) recuperam uma parada curta do worker; depois disso o lembrete é omitido, para não sair tarde da noite.
- **L-5, em cima da hora:** não há lembrete se algum item confirmado foi marcado ou remarcado há menos de 3 h do momento do lembrete (`max(reserva_item.atualizado_em) > inicio - antecedência - 3h`): a cliente acabou de receber a confirmação ou a remarcação. Constante em `mensagens/config.ts`. (Só itens confirmados; `atualizado_em` deles só muda ao criar ou remarcar: conferir.)
- **L-6, revisão da mensagem** = maior `reserva_item.revisao` entre os itens confirmados (não `reserva.revisao`: cancelar um item não pode gerar segundo lembrete). A varredura exclui reservas que já têm `lembrete` com `revisao >=` essa. Remarcou depois do lembrete para uma data distante: revisão maior, novo lembrete.
- **L-7, vigência** (`conferirVigencia` e `PREDICADO_VIGENTE`, com paridade): `lembrete` é vigente se a reserva está `confirmado` e NÃO existe item `confirmado` com `revisao > m.revisao`. Assim, cancelar um item mantém o lembrete pendente (conteúdo montado no envio, só com os itens confirmados) e remarcar o substitui.
- **L-8, nunca depois da hora:** no envio (T1), com o relógio injetado, se o primeiro item confirmado já começou, termina `nao_enviada` com código `horario_passou` (motivo em pt-BR na tela). Vale para retentativa e reenvio do super admin.
- **L-9, consentimento:** o texto de `mensagens_reserva` (e os trechos equivalentes de Termos e Privacidade) passa a citar o lembrete, com nova `VERSAO_TERMOS` `2026-12-30-provisorio`, `VIGENCIA_TERMOS` 2026-12-30 e novo hash (nunca editar os antigos). Quem só aceitou versão anterior NÃO recebe lembrete: o aceite de `mensagens_reserva` conta para `lembrete` só com `versao_termos >= VERSAO_COM_LEMBRETE` (constante no config; comparação em `COLLATE "C"`). Novo booleano `consentimentoLembrete` nos contextos de registro e envio.
- **L-10, reuso:** a varredura lista `{ salaoId, reservaId }` (consulta de sistema, limite 500, por `inicio`) e, para cada uma, chama `registrarMensagem(tipo 'lembrete')` em transação própria e `enfileirarMensagens` depois do commit. Falha numa reserva registra log só com ids e segue. Duas varreduras simultâneas: `ON CONFLICT DO NOTHING`. Sem trava na reserva: o T1 revalida tudo.
- **L-11, modelo da Meta:** `WHATSAPP_TEMPLATE_LEMBRETE` (obrigatória só com `WHATSAPP_ADAPTER=real`), sugestão `agenda_lembrete`, UTILITY, pt_BR: `Oi! Passando para lembrar do seu horário no {{1}} em {{2}}: {{3}}. Até lá!` "Plim, marcado!" abre só confirmação. Não submeter nada à Meta.
- **L-12:** salão suspenso continua lembrando reservas já marcadas (a reserva vale). Não há opção de desligar por salão.
- **L-13, painel:** rótulos "Lembrete …" na situação das mensagens da reserva e na fila do super admin; vitrines `/dev/mensagens-reserva` e `/dev/admin-mensagens`. Impacto visual só de rótulo: **web-designer dispensado**. Env nova chega ao compose por `env_file`, sem mudança de CI: **DevOps dispensado**.
- **L-14:** a página inicial (`src/app/(inicio)/**`) é da D-053; NÃO alterar.
- **L-15, plano:** `PLAN.md` (linhas 90–99, 148, 157, 165), `docs/trinks-alinhamento.md` (150, 247), README, `CLAUDE.md`, `docs/whatsapp-templates.md`, `docs/GUIA_TESTES_LOCAIS.md` se citar os modelos: cinco modelos, lembrete dentro da v1. Migrações antigas são congeladas.

## Fatos conferidos na Meta (28/12/2026)
- Modelo UTILITY é cobrado por mensagem entregue; desde 01/10/2026 também dentro da janela de 24 h: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- Utilidade no Brasil: 0,68 centavo de dólar por mensagem na página oficial; em reais R$ 0,0350 (marketing R$ 0,3217), sem tributos, segundo duas fontes de terceiros que citam a tabela da Meta: https://www.tabnews.com.br/tobachat/quanto-custa-cada-mensagem-da-api-oficial-do-whatsapp-no-brasil-tabela-da-meta-em-reais-outubro-de-2026 e https://synergyconnect.com.br/blog/tabela-oficial-meta-whatsapp
- UTILITY não pode ter conteúdo promocional nem persuasivo, senão vira MARKETING: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization
- Opt-in deve dizer que a pessoa aceita receber mensagens e de qual empresa: https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in

## Ambiente
`export PATH=/opt/node24/bin:$PATH`. PostgreSQL 16 local já no ar em 5432 (`.env` pronto; `planos-itens` Q8 já falhava na 16). Sem Docker. Navegador: chromium 1243 em `/opt/pw-browsers`.
Comandos lentos: rode partes independentes em paralelo, exceto Playwright (nunca dois ao mesmo tempo) e builds. Nada de commit ou push: é do líder. Mantenha os documentos curtos.

## Decisões sobre os furos do analista (prevalecem sobre L-n)
F-1 a F-6 aceitos. Detalhes:
- F-1: a janela, L-5 e a revisão são reavaliadas na transação que registra, com o MESMO fragmento SQL da listagem (filtrado pela reserva).
- F-2 + L-8: um só código, `fora_do_prazo` (no lugar de `horario_passou`): T1 encerra em `nao_enviada` se `agora >= inicio` ou `agora > inicio - antecedência + 3h`. Vale também para o reenvio do super admin.
- F-3: referência = `reserva.inicio` (primeiro item não cancelado).
- F-4: código próprio `sem_consentimento_lembrete`, motivo "A cliente ainda não autorizou lembretes."
- DBA acionado: enum e índice da varredura global.
