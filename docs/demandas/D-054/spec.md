# D-054 — Tela inicial do painel (`/painel`) útil

Autor: analista-requisitos. Origem: pedido do dono (Matheus), que não respondeu perguntas; as suposições estão na seção 10.
Evidências obtidas só por leitura do código (nada foi executado).

## 1. Problema

- `/painel` mostra apenas `Olá, {nome}` e, para quem tem perfil de profissional, "Minha jornada" (`src/app/painel/page.tsx:33-38`). É o destino padrão após o login.
- Quem acabou de se cadastrar não é orientado: o cadastro cria só salão, gestor, slug e token (`src/server/repos/cadastro.ts:57-96`), sem profissional, serviço, jornada nem assinatura.
- O endereço público aparece só em Configurações, como caminho relativo e sem link (`src/app/painel/configuracoes/FormularioSlug.tsx:47`).

### O que o código exige para a página pública receber uma reserva

| Condição | Obrigatória? | Evidência |
|---|---|---|
| Capacidade `agendar` do estado efetivo | Sim. Negada em `pendente`, `suspensa`, `encerrada` e `manual`; permitida em `em_teste`, `ativa`, `em_carencia`, `cancelada` (com acesso) e **também em `sem_assinatura`** | `src/domain/assinatura/capacidades.ts:17-27`; `src/server/reserva-publica/agendamento.ts:18-23` |
| Serviço ativo com profissional ativo vinculado | Sim | `ondeServicoOfertavel`, `src/server/repos/publico.ts:71-73` |
| Jornada desse profissional | Sim na prática: sem ela não há horário. **A página não avisa**: `agendamentoDisponivel` não olha a jornada | `src/server/reserva-publica/agendamento.ts:5-12` |
| Jornada ∩ funcionamento não vazia | Só se o funcionamento foi informado; não informado não limita | `janelasDoDia`, `src/domain/disponibilidade/funcionamento.ts:40-60` |
| Perfil e fotos | Não | a decisão pública não os consulta (`src/server/reserva-publica/estado.ts:10-17`) |

## 2. Objetivo

Ao entrar, o gestor vê o dia de trabalho, o que falta para receber reservas pela internet e o link para divulgar. O profissional vê o próprio dia.

## 3. Escopo

**Entra:** `/painel` com três blocos (agenda do dia, passos, link público); vitrine `/dev/*` sem banco, como nas demais telas; testes.

**Fora:** qualquer escrita, migração, env ou dependência; marcar ou dispensar passos manualmente; mudar a página pública, a agenda, a política de operação ou o `AvisoDoPlano`; ações sobre a reserva na tela inicial; atualização automática; QR code e compartilhamento em redes; faturamento, totais em R$ e indicadores (relatórios estão fora da v1, `PLAN.md`); diagnóstico por profissional ou por serviço; garantia de que há horário livre em uma data.

## 4. Regras de negócio

**Acesso**
- RN-1. A página continua usando `exigirAcessoAoPainel`. Todo dado sai do salão da sessão; nenhum parâmetro de URL altera salão, dia ou profissional.
- RN-2. Gestor: agenda de todo o salão, passos e link. Profissional: só os próprios itens e "Minha jornada". Os dados de passos, assinatura e link **não são lidos** para o profissional pelos blocos novos. Decide-se pela matriz de `permissoes.ts` (`agenda.ver`, `salao.configurar`), não pela presença de `profissionalId`.
- RN-3. Gestor que também atende é gestor: vê todos os profissionais e também "Minha jornada". O `h1` "Olá, {nome}" e o link "Minha jornada" permanecem.

**Agenda do dia**
- RN-4. "Hoje" é a data local no fuso do salão, no mesmo instante `agora` usado por toda a página. A leitura é a de `consultarAgenda` (visão dia); não se cria outra consulta de reservas.
- RN-5. A unidade é o **atendimento** (item), pois cada serviço tem profissional, hora e status próprios. O texto não chama itens de "reservas".
- RN-6. Itens cancelados não aparecem nem contam. O resumo mostra a data e o total de atendimentos não cancelados do dia.
- RN-7. A lista principal traz os itens `confirmado` com `fim > agora` (inclui o que está em andamento), por início. Cada um mostra hora, serviço, cliente, profissional (só para o gestor) e, se houver, "Encaixe" e "Falha ao enviar mensagem", com link para o detalhe da reserva. Telefone nunca aparece. Cliente anonimizada usa `TEXTO_CLIENTE_REMOVIDA`.
- RN-8. São exibidos no máximo **8**. Havendo mais, aparece "Mais N atendimentos hoje" com link para a agenda do dia. Se a leitura truncar (`truncada`, 200 itens), nenhum total é apresentado como exato: "mais de 200" ou equivalente.
- RN-9. Itens passados não ocupam a lista. Se houver itens `confirmado` com `fim <= agora`, uma linha informa quantos aguardam marcação de concluído ou não compareceu, com link para a agenda. Itens já concluídos ou "não compareceu" entram só no total.
- RN-10. Estados sem próximos atendimentos, mutuamente exclusivos nesta ordem:
  1. houve atendimentos e todos já passaram: "Nenhum outro atendimento hoje";
  2. nenhum atendimento e salão fechado hoje pelo funcionamento: "O salão não abre hoje";
  3. nenhum atendimento: "Nenhum atendimento hoje".
- RN-11. Salão fechado com atendimentos (encaixe) mostra a lista **e** a indicação de que o salão não abre hoje. Fechamento nunca esconde atendimento.
- RN-12. Bloqueio do salão inteiro que cruza o dia é indicado com o período; o motivo pode aparecer (a equipe já o vê na agenda).
- RN-13. "Ver agenda" aparece sempre. "Nova reserva" só com capacidade `agendar`.
- RN-14. Profissional sem nenhum intervalo de jornada na semana vê "Sua jornada ainda não foi cadastrada. Fale com o gestor do salão." Ter folga hoje não é estar sem jornada. O gestor que atende e está sem jornada recebe link para cadastrá-la.

**Passos (só gestor)**
- RN-15. O estado é calculado a cada carregamento a partir dos dados; se um dado deixar de valer, o passo volta a pendente. Nada é gravado.
- RN-16 (ajuste de 29/12/2026 pedido pelo dono: o meio de pagamento é o primeiro passo). São sempre 4 passos essenciais, nesta ordem:

| # | Passo | Concluído quando | Destino |
|---|---|---|---|
| 1 | Informar o meio de pagamento | a situação não é `sem_assinatura` nem `pendente`. Em `pendente`, a causa diz que o agendamento abre quando a assinatura é ativada | `/painel/assinatura` |
| 2 | Cadastrar quem atende | há ao menos 1 profissional ativo | `/painel/profissionais` (tem "Eu também atendo") |
| 3 | Cadastrar um serviço | há ao menos 1 serviço que satisfaz `ondeServicoOfertavel` | `/painel/servicos` |
| 4 | Definir a jornada | algum profissional ativo **vinculado a serviço ofertável** tem jornada que, em algum dia, cruza o funcionamento (se definido). Enquanto não há serviço ofertável, basta algum profissional ativo com jornada | jornada do profissional se só houver um candidato; senão `/painel/profissionais` |

- RN-17. A ordem profissional → serviço evita retrabalho: o formulário de serviço vincula apenas profissionais já existentes (`src/app/painel/servicos/novo/page.tsx:27-28`).
- RN-18. Os passos pendentes explicam a causa quando ela não é óbvia: serviço ativo sem profissional ativo vinculado (passo 3); jornada só de quem não executa nenhum serviço ofertável (passo 4); jornada totalmente fora do funcionamento (passo 4, com link para `/painel/configuracoes/funcionamento`).
- RN-19. Passos recomendados, sempre rotulados como opcionais e sem afetar "pode receber reservas" (o teste grátis saiu daqui no ajuste de 29/12/2026 pedido pelo dono: agora é o passo 1):
  - Completar o perfil: concluído com descrição, endereço e ao menos um telefone ou WhatsApp;
  - Informar o horário de funcionamento: concluído com `funcionamento_definido`;
  - Adicionar fotos: concluído com ao menos 1 foto.
- RN-20. Exibição:
  - **Falta essencial:** bloco completo antes da agenda, com progresso "N de 4" só dos essenciais, concluídos marcados por texto (não só cor) e o primeiro pendente em destaque. Os demais continuam com link; a ordem é sugestão. Os recomendados ainda não aparecem.
  - **Falta só o pagamento, em `sem_assinatura`** (ajuste de 29/12/2026 pedido pelo dono): bloco completo com "3 de 4", passo atual = pagamento, e a frase do link continua "aberta para reservas" (RN-24), porque a política não mudou. **Substituído pela D-059 em `sem_assinatura`:** a frase do link passa a "Agendamento indisponível".
  - **Essenciais prontos, falta recomendado:** o bloco dá lugar a uma lista compacta só dos recomendados pendentes, depois da agenda e do link.
  - **Tudo pronto:** nenhum bloco de passos.
- RN-21. Sem capacidade `configurar` (suspensa, encerrada, manual) nenhum passo aparece: o gestor não poderia executá-los e o `AvisoDoPlano` já explica. O texto do aviso não é repetido.

**Link público (só gestor)**
- RN-22. Mostra o endereço absoluto: origem de `APP_URL` + `ROTAS.salaoPublico(slug atual)`, nunca o `Host` da requisição nem slug histórico. Se `APP_URL` for inválida, mostra o caminho relativo e a página não falha.
- RN-23. O endereço é texto selecionável e link que abre a página. "Copiar link" só existe com JavaScript; sucesso e falha são anunciados em região `aria-live`. Sem JS não há botão inerte.
- RN-24. O texto acompanha o estado real, nesta precedência: **Substituído pela D-059 em `sem_assinatura`:** a política mudou e o caso 1 passa a valer também aqui.
  1. `agendar` negado: a página está no ar, mas mostra "Agendamento indisponível";
  2. falta profissional, serviço ou jornada (passos 2 a 4; o pagamento não entra): a página está no ar, mas ainda não oferece horários;
  3. caso contrário: a página está aberta para reservas, sem prometer horário livre em data específica.
- RN-25. Se a leitura do estado ou dos passos falhar, a página ainda abre com a agenda; não afirma que o salão recebe reservas nem que há passos pendentes.

**Desempenho e consistência**
- RN-26. O número de instruções SQL é constante por papel, independentemente da quantidade de profissionais, serviços, fotos e atendimentos. Além de sessão, identidade, `AvisoDoPlano` e `consultarAgenda` (6 instruções), os blocos do gestor usam no máximo 6; os do profissional, no máximo 1.
- RN-27. "Serviço ofertável", capacidades, funcionamento e interseção com a jornada reutilizam as fontes únicas citadas; nenhuma regra é copiada.

## 5. Critérios de aceitação

- CA-1. Dado um salão recém-cadastrado, quando o gestor abre `/painel`, então vê "0 de 4" essenciais, "Informar o meio de pagamento" em destaque, os links corretos e o texto de RN-24.2. **Substituído pela D-059 em `sem_assinatura`:** o texto é o de RN-24.1, e não o de RN-24.2.
- CA-2. Dado cada avanço (assinatura; profissional; serviço vinculado; jornada), quando recarrega, então o progresso vai a 1, 2, 3 e 4 de 4, e o bloco completo some no último.
- CA-3. Dado serviço ativo vinculado só a profissional inativo, então o passo do serviço está pendente com a causa.
- CA-4. Dado serviço vinculado a Ana (sem jornada) e jornada só de Bia (sem serviço), então o passo da jornada está pendente com a causa. Dando jornada a Ana, fica concluído.
- CA-5. Dado funcionamento definido sem interseção com a jornada (inclusive sete dias fechados), então o passo da jornada está pendente e aponta para o funcionamento. Com funcionamento não informado, está concluído.
- CA-6. Dados essenciais prontos, então só os recomendados pendentes aparecem, após a agenda; com todos atendidos, nenhum passo aparece. Desativar o único profissional faz o bloco completo voltar.
- CA-7. Dado cada um dos 9 estados (`TABELA_CAPACIDADES`), então: `pendente` mostra "Informar o meio de pagamento" pendente, com a causa; `suspensa`, `encerrada` e `manual` não mostram passos nem "Nova reserva"; nos quatro o link não diz "aberta para reservas"; `sem_assinatura` mostra o mesmo passo pendente, com os dias grátis, e o link continua "aberta para reservas"; nas demais o passo está feito. A decisão coincide com `agendamentoDisponivel` quanto a assinatura e serviço. **Substituído pela D-059 em `sem_assinatura`:** o link diz "Agendamento indisponível" e não há "Nova reserva".
- CA-8. Dados itens confirmado futuro, em andamento, confirmado passado, concluído, não compareceu e cancelado, então a lista tem só os dois primeiros, o total é 5 e a linha de RN-9 informa 1.
- CA-9. Dados 8 próximos, os 8 aparecem sem "Mais"; com 9, aparecem 8 e "Mais 1 atendimento hoje"; acima de 200 itens, nenhum total exato é afirmado.
- CA-10. Dado cada caso de RN-10 e RN-11, então aparece somente a mensagem correspondente, e o encaixe em dia fechado continua visível.
- CA-11. Dado `agora` perto da meia-noite em `America/Manaus` e `America/Noronha`, então o dia é o do salão, com resultado igual em `TZ=UTC` e `TZ=America/Sao_Paulo`.
- CA-12. Dada reserva com itens de dois profissionais, quando um deles abre `/painel`, então vê só o próprio item e o HTML não contém o nome do outro, passos, assinatura nem link público.
- CA-13. Dado gestor com perfil de profissional, então vê a agenda de todos, os passos, o link e "Minha jornada"; sem perfil, não vê "Minha jornada".
- CA-14. Dado profissional sem jornada, então vê a mensagem de RN-14; com jornada e folga hoje, não vê.
- CA-15. Dados os salões A e B com dados distintos, então o HTML de A não contém nome, slug, cliente, serviço nem contagem de B, inclusive com parâmetros de B na URL.
- CA-16. Sem sessão, redireciona para `/entrar?proximo=%2Fpainel`; super admin recebe "Acesso negado" sem dados de salão.
- CA-17. Dada cliente anonimizada, então aparece "cliente removida"; nenhum telefone aparece no HTML.
- CA-18. Dado slug trocado, então o endereço usa `APP_URL` e o slug atual, mesmo com `Host` diferente. Com `APP_URL` inválida, a página responde com o caminho relativo.
- CA-19. Sem JavaScript, todo o conteúdo e os links funcionam e "Copiar link" não existe. Com JavaScript, copia o endereço exato e anuncia; com a área de transferência negada, anuncia a falha e o endereço segue selecionável.
- CA-20. Contagem de SQL idêntica com 0/1/20 profissionais, 0/1/50 serviços e 0/1/100 atendimentos, dentro dos limites de RN-26, para cada papel.
- CA-21. Falha simulada na leitura do estado ou dos passos: a página abre com a agenda e cumpre RN-25.
- CA-22. axe sem violações e uso completo por teclado, com foco visível; sem rolagem horizontal em 375×812, 768 e 1280 px, inclusive com slug, nomes e serviço no tamanho máximo.
- CA-23. Abrir a página não grava nada: nenhuma linha muda e nenhuma mensagem é criada (exceto a renovação de sessão existente).
- CA-24. Os testes atuais de `/painel` continuam passando sem afrouxar asserções (`tests/integration/{auth,jornadas,politica}`).

Correspondência com o `PLAN.md`: critérios de aceite 1 (isolamento), 4 (agendas permitidas), 7 (anonimização) e 12 (testes).

## 6. Casos limite

- Atendimento que cruza a meia-noite aparece no dia em que ainda ocorre, como em `consultarAgenda`.
- Dia com mudança de horário de verão: datas e horas vêm de `format.ts` com o fuso do salão.
- Profissional inativo com atendimento hoje continua na lista do gestor.
- Serviço mais longo que qualquer intervalo da jornada: os passos ficam concluídos, mas não há horário. Não é detectado (S-7).
- Entre duas leituras o dado pode mudar; a próxima carga corrige. Sem trava nem transação.

## 7. Dependências

Nenhuma demanda pendente nem serviço externo. Reaproveita D-013 a D-018, D-020, D-021, D-028, D-038 e D-050.

## 8. Impactos prováveis

- **Dados:** sem migração. DBA só se o arquiteto criar consulta agregada que precise de plano.
- **Infra/CI:** nenhum. DevOps dispensável.
- **Visual:** sim; acionar o web-designer. `RoteiroDoDia` não tem campo próprio para cliente: avaliar `detalhe` ou `acoes` antes de alterá-lo.
- Os testes chamam `PaginaPainel()` sem argumentos e procuram o HTML exato de "Minha jornada"; preservar ambos.

## 9. Dúvidas

**Bloqueantes:** nenhuma. **Não bloqueantes:** cobertas pelas suposições abaixo.

## 10. Suposições

- S-1, **substituída** (ajuste de 29/12/2026 pedido pelo dono). O dono definiu a ordem criar conta → informar meio de pagamento → cadastrar → divulgar, e o pagamento passou a ser o primeiro passo. É só apresentação: em `sem_assinatura` o salão continua recebendo reservas. Exigir a assinatura para isso mudaria a política e depende de decisão do dono. **Substituído pela D-059 em `sem_assinatura`:** o dono decidiu exigir a assinatura; o salão sem ela não recebe reservas.
- SUPOSIÇÃO S-2. O profissional não vê o link público. *Alternativa:* mostrá-lo, pois o endereço é público.
- SUPOSIÇÃO S-3. Limite de 8 próximos atendimentos. *Alternativa:* todos, com página longa em salões grandes.
- SUPOSIÇÃO S-4. Recomendados pendentes ficam em lista compacta, sem opção de dispensar. *Alternativa:* escondê-los após N dias do cadastro ou permitir dispensar (exige gravação).
- SUPOSIÇÃO S-5. Perfil "completo" exige descrição, endereço e um contato. *Alternativa:* qualquer campo preenchido.
- SUPOSIÇÃO S-6. Com essencial pendente, os passos vêm antes da agenda. *Alternativa:* agenda sempre primeiro.
- SUPOSIÇÃO S-7. "Aberta para reservas" significa configuração mínima válida, sem calcular horários livres. *Alternativa:* consultar a disponibilidade da janela, com mais custo por carregamento.
- SUPOSIÇÃO S-8. A linha de RN-9 cobre só o dia de hoje. *Alternativa:* incluir dias anteriores, com nova consulta.
