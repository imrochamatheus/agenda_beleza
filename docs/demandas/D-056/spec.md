# D-056: lembrete de horário por WhatsApp (especificação)

Decisões do líder: `lider.md` (L-1 a L-15). Aqui elas viram regras verificáveis. As correções propostas a furos estão no §4 (F-n); regras e critérios que dependem delas trazem a marca **[F-n]**.

## 1. Problema e objetivo
Hoje existem quatro mensagens (`confirmacao`, `remarcacao`, `cancelamento`, `convite_avaliacao`: `src/server/integrations/whatsapp/port.ts`, enum `tipo_mensagem`); lembrete é **inexistente** e está fora da v1 no `PLAN.md:99,148`. Objetivo: a cliente que autorizou recebe um lembrete por reserva, na véspera, com o que está valendo no momento do envio.

**Entra:** tipo e modelo `lembrete`, varredura no worker, elegibilidade, vigência e prazo no envio, textos de consentimento, rótulos no painel e no admin, vitrines, documentação (L-15).
**Fica fora:** ligar/desligar ou antecedência por salão, segundo lembrete, resposta da cliente ("confirmo"), outros canais, submissão à Meta, página inicial (L-14).

## 2. Regras
Notação: `A` = `LEMBRETE_ANTECEDENCIA_HORAS`; `ref` = menor `inicio` entre os itens **confirmados**; `revL` = maior `reserva_item.revisao` entre os itens **confirmados**; `T` = 3 h.

- **RN-1 (L-1, L-10):** cron de 5 min, fila `lembretes` (`exclusive`), até 500 reservas por execução, por `inicio`. Uma transação por reserva; a fila só depois do commit. Erro numa reserva gera log só com ids e não impede as demais.
- **RN-2 (L-4), janela:** `agora + A − T < ref <= agora + A` e `ref > agora`.
- **RN-3 (L-5), em cima da hora:** sem lembrete se `max(atualizado_em dos itens confirmados) > ref − A − T`. Igualdade permite.
- **RN-4 (L-6):** a revisão da mensagem é `revL`. Não é candidata a reserva com `lembrete` em **qualquer estado** com `revisao >= revL` (inclusive `nao_enviada` e `falhou`; senão as recusadas ocupariam o lote a cada 5 min).
- **RN-5 [F-1]:** RN-2, RN-3 e "há item confirmado" são **reavaliadas dentro da transação que registra**, com os itens lidos ali e o mesmo `agora`. Se deixaram de valer, nada é gravado.
- **RN-6 (L-7), vigência:** reserva `confirmado` e nenhum item `confirmado` com `revisao > m.revisao`; igual em `conferirVigencia` e `PREDICADO_VIGENTE`.
- **RN-7 (L-8) [F-3], nunca depois da hora:** no T1, se a reserva já começou (`agora >=` menor `inicio` dos itens **não cancelados**), termina `nao_enviada/horario_passou`, sem tentativa nem chamada à porta.
- **RN-8 [F-2], nunca atrasado demais:** no T1, se `agora >= ref − A + T`, termina `nao_enviada/fora_do_prazo`, sem tentativa.
- **RN-9 (precedência no T1):** anonimizada → vigência → horário (RN-7, depois RN-8) → consentimento → enviar.
- **RN-10 (L-9), consentimento:** conta o aceite de `mensagens_reserva` da **cliente** (não da reserva), de qualquer origem, com `versao_termos >= VERSAO_COM_LEMBRETE` em `COLLATE "C"` **e começando por data `AAAA-MM-DD` [F-5]**. As outras mensagens não mudam. A recusa por versão antiga tem código e motivo próprios **[F-4]**.
- **RN-11 (L-2), conteúdo:** `salao`, `data`, `itens`, montados no envio e no fuso do salão, só com itens `confirmado` (a confirmação usa "não cancelado", `parametros.ts`; não reaproveitar esse filtro). `data` é a do primeiro deles.
- **RN-12 (L-12):** a situação do salão (suspenso, encerrado, suspensão manual) não impede o lembrete.
- **RN-13:** `reserva_item_id` do lembrete é nulo (`mensagem_item_tipo_chk` já exige). Falha ou recusa nunca altera a reserva. Logs sem nome, telefone ou parâmetros.
- **RN-14 (L-3, L-11):** `A` inteiro de 1 a 72, padrão 24; fora disso o processo para citando a variável. `WHATSAPP_TEMPLATE_LEMBRETE` só é exigida no modo real.
- **RN-15 (L-9):** consentimento, Termos e Privacidade citam o lembrete; versão, vigência e hash novos; entradas antigas intactas. Trechos: `termos.ts` (`mensagens_reserva`) e `termos-documentos.ts:48,85`.

## 3. Critérios de aceitação
Relógio injetado; `A` = 24 salvo indicação; reserva criada há dias e consentimento atual, salvo indicação. `S` = início.

**Janela**
- **CA-1:** Dado `S = agora + 24h` exatos, quando a varredura roda, então cria um `lembrete` `pendente` e o enfileira; com `S = agora + 24h + 1 ms`, nada.
- **CA-2:** Dado `S = agora + 21h + 1 ms`, então cria; com `S = agora + 21h` exatos, nada, nem nas varreduras seguintes.
- **CA-3:** Dado `A = 1` ou `2`, então nunca há lembrete com `S <= agora`. `0`, `73`, `1.5` e texto são recusados no ambiente.
- **CA-4 (worker parado antes da varredura):** parado de 24 h a 22 h antes, o lembrete sai na volta; até 20 h antes, não há lembrete.

**Em cima da hora**
- **CA-5:** Dado reserva marcada (ou remarcada) a 26 h, 10 h ou 1 h do início, então nenhuma varredura cria lembrete. Marcada exatamente 27 h antes, cria; 27 h menos 1 ms, não.
- **CA-6:** Dado reserva de dois itens antigos com um deles remarcado 25 h antes de `ref`, então não há lembrete da reserva (efeito aceito de L-5).

**Remarcação**
- **CA-7 (antes do lembrete, para longe):** um só lembrete, na data nova, com o horário novo; nada na data antiga.
- **CA-8 (depois do lembrete, para longe):** Dado lembrete enviado (rev. 0) e item remarcado para daqui a 10 dias, então há um segundo lembrete (rev. 1) 24 h antes da data nova, e só ele.
- **CA-9 (depois do lembrete, para perto):** remarcado para daqui a menos de 27 h, não há segundo lembrete.
- **CA-10:** Dado lembrete `pendente` e item remarcado, então ele fica `substituida` na mesma transação. Se estava `enviando` e a tentativa falhou, a retentativa termina `substituida/obsoleta`, sem chamar a porta.
- **CA-11 [F-1]:** Dado reserva listada pela varredura e remarcada para daqui a 30 dias (commit) antes do registro, então nada é gravado, e o lembrete sai normalmente 24 h antes da data nova. Teste determinístico, com gancho entre listar e registrar.

**Cancelamento**
- **CA-12:** Dado três itens e lembrete ainda não enviado, quando um é cancelado, então o lembrete sai uma vez, só com os dois restantes. Se já tinha sido enviado, não há segundo.
- **CA-13:** Dado o primeiro item cancelado antes da janela, então a referência passa a ser o próximo item confirmado.
- **CA-14:** Tudo cancelado antes da varredura: nenhuma linha. Cancelado entre listar e registrar: nenhuma linha **[F-1]**. Cancelado entre registro e envio: `substituida`, porta não chamada.

**Prazo no envio**
- **CA-15:** Dado lembrete `pendente` e `agora = S`, então termina `nao_enviada/horario_passou`, sem tentativa; o motivo aparece em pt-BR no detalhe da reserva. Vale para retentativa e para reenvio do super admin.
- **CA-16 [F-2]:** Dado lembrete registrado a 24 h de um atendimento das 08:00 e worker parado até as 02:00 do dia, então termina `nao_enviada/fora_do_prazo`. A 21 h + 1 ms do início ainda sai; a 21 h exatas, não.
- **CA-17 [F-3]:** Dado itens às 09:00 (já `concluido`) e às 15:00 (`confirmado`), quando o envio é tentado às 11:00, então `horario_passou`.
- **CA-18:** Dado falha temporária com retentativas, então a mesma linha é reaproveitada e há no máximo um envio aceito pela porta. Esgotadas as tentativas, `falhou`, sem nova linha nas varreduras seguintes.

**Consentimento e anonimização**
- **CA-19 [F-4]:** Dado só aceite de `2026-12-29-provisorio`, então o lembrete nasce `nao_enviada`, sem job, com motivo próprio; confirmação e remarcação continuam saindo.
- **CA-20:** Dado aceite antigo e depois um aceite novo da mesma cliente (outra reserva, pública ou da equipe), então o lembrete é permitido em todas as reservas dela ainda sem linha de lembrete.
- **CA-21 [F-5]:** Aceites `2026-12-30-provisorio` e `2027-03-01` contam; `2026-12-29-provisorio`, `versao-de-teste` e `v1` não. Mesmo resultado no registro e no envio.
- **CA-22:** Anonimizada antes do registro: `cancelada_anonimizacao`, sem telefone. Entre registro e envio: idem, sem chamar a porta.
- **CA-23:** O texto de `mensagens_reserva`, os Termos e a Privacidade contêm "lembrete"; o teste de hash passa com a entrada nova e as duas antigas iguais.

**Salões, fusos e concorrência**
- **CA-24:** Dado salões em `America/Sao_Paulo`, `America/Manaus` e `America/Noronha` com o mesmo instante `S`, então os lembretes saem na mesma varredura, cada um com data e hora locais, inclusive perto da meia-noite. Resultado igual com `TZ=UTC` e `TZ=America/Sao_Paulo`.
- **CA-25:** Cada mensagem pertence ao salão da sua reserva; salão suspenso também lembra.
- **CA-26:** Dado 10 varreduras simultâneas, então há uma linha por reserva, um envio e nenhum erro `23505` ou impasse (10 rodadas).
- **CA-27:** Dado 501 candidatas, então 500 na primeira execução e 1 na seguinte; uma que falha não impede as outras.
- **CA-28:** O plano da listagem usa índice num volume definido pelo DBA (sem varredura completa de `reserva`).

**Modelo, telas e regressão**
- **CA-29:** Contrato do adaptador real: `lembrete` envia o modelo de `WHATSAPP_TEMPLATE_LEMBRETE` com `salao`, `data`, `itens`, nessa ordem. Modo real sem a variável para citando o nome; modo simulado sobe sem ela.
- **CA-30:** Paridade `conferirVigencia` × `PREDICADO_VIGENTE` com `lembrete`: revisões menor, igual e maior; itens mistos; todos os status da reserva.
- **CA-31:** "Lembrete" aparece com concordância correta em todos os estados no detalhe da reserva e na lista e no filtro da fila do super admin; as duas vitrines o mostram; axe sem violações.
- **CA-32:** As quatro mensagens atuais mantêm registro, vigência, consentimento e conteúdo.
- **CA-33:** Documentos de L-15 falam em cinco modelos e lembrete na v1; README e `.env.example` listam as duas variáveis novas.

## 4. Premissa de L-5 e furos
**Premissa: confirmada para itens confirmados.** Só três comandos escrevem `reserva_item`: `criarItens`, `atualizarItem` (remarcar, exige `confirmado`) e `atualizarStatusDosItens`, cujo destino nunca é `confirmado` (`status.ts`: nenhum status volta a ele). Ressalvas: (a) `criarItens` (`repos/reserva.ts:211`) **não grava** `atualizado_em`; vale o `CURRENT_TIMESTAMP` do banco, não o relógio injetado. Gravar `agora` ali, ou os testes com relógio simulado enganam. (b) A migração da D-050 preencheu itens antigos com a hora em que rodou: só perde lembrete quem começa até 27 h depois dela.

- **F-1 (alto; L-10):** "o T1 revalida tudo" não cobre a janela. A varredura lista R (amanhã, rev. 0); a equipe remarca para daqui a 30 dias (rev. 1); `registrarMensagem` lê a rev. 1 e grava; o T1 a considera vigente. A cliente recebe hoje um "lembrete" do mês que vem e, na véspera real, nada, porque a rev. 1 já existe. Correção: RN-5. Remarcação após essa leitura é segura: a mensagem fica com revisão menor e o T1 a encerra.
- **F-2 (alto; L-4, L-8):** a tolerância de 3 h só vale para criar. Com a linha já `pendente` e o worker parado, a reconciliação a reenfileira na volta e ela sai em qualquer hora antes do início, até de madrugada, o que L-4 quer evitar. Correção: RN-8. Efeito: o reenvio do super admin também só funciona nessas 3 h.
- **F-3 (médio; L-8):** "primeiro item confirmado" ignora o já concluído. Itens às 09:00 (concluído) e 15:00: às 11:00 a cliente, que está ou esteve no salão, receberia lembrete. Correção: RN-7 (é o `reserva.inicio` derivado).
- **F-4 (médio; L-9):** sem código novo, a equipe leria "A cliente não autorizou receber mensagens." ao lado de "Confirmação enviada". Correção: código `consentimento_anterior`, motivo "A cliente aceitou os termos antes de o lembrete existir."
- **F-5 (médio; L-9):** a comparação é de texto, e letra vem depois de número: `versao-de-teste`, padrão de `tests/support/factories.ts:301` e `mensagens.ts:113`, contaria como aceite novo e esconderia erro nos testes. Produção só grava a versão do config. Correção: exigir que a versão comece por data e usar versões reais nos testes de lembrete.
- **F-6 (baixo; L-3):** "nunca de madrugada" só vale para 24, 48 e 72. Com `A = 5`, um horário das 09:00 é lembrado às 04:00. Correção: documentar isso no README e no `.env.example`.

L-6 e L-7: nenhum furo encontrado.

## 5. Impactos e dependências
- **DBA: necessário.** `ALTER TYPE tipo_mensagem ADD VALUE 'lembrete'` sozinho no arquivo, e índice para a varredura global: os índices de `reserva` por `inicio` começam por `salao_id`. `mensagem_revisao_chk` e `mensagem_item_tipo_chk` não mudam.
- Testes que fixam listas: `drift.test.ts:83`, `template.test.ts:42`, `rotulos-admin.ts` (`TIPOS_MENSAGEM`), `termos.test.ts`.
- Base D-053 (PR 115). Meta: o quinto modelo precisa estar aprovado antes de publicar em modo real; sem a variável, app e worker não sobem.

## 6. Dúvidas e suposições
Bloqueantes: nenhuma. Não bloqueantes:
- Antecedência de 24 h é suposição do líder; confirmar com Matheus.
- Página aberta antes da publicação e enviada depois grava a versão nova sem ter mostrado o texto novo (o servidor lê a versão do config). Risco pequeno, aceito.
- Na estreia quase toda cliente só tem aceite antigo: os lembretes começam com as reservas novas.
- Salão encerrado segue a regra do suspenso (RN-12).
