# D-058: Web design da remarcação pelo link
Autor: web-designer. Entrada: `spec.md` (RN-1..RN-25). Base visual: `D-050/web-design.md` (roteiro do dia) e `D-051/web-design.md` (régua da semana).
Medido nas vitrines `/dev/reserva`, `/dev/avaliacao` e `/dev/agenda` em 375 e 1280 px (capturas em `/tmp/d058cap/`, fora do repositório).
## 1. Diagnóstico do que será reaproveitado
| # | Fato | Consequência aqui |
|---|---|---|
| D1 | Em `/dev/reserva` a 375 px, a régua começa em 570 px, porque título, preço e resumo vêm antes. | Sem preço, resumo nem indicador quando há um só serviço: a régua precisa aparecer na primeira dobra. |
| D2 | Com um serviço, o roteiro "escolhendo agora" repete o título do passo (`paradasDoPasso`, `Passos.tsx`). | Um serviço: sem roteiro no passo. Dois ou mais: com roteiro. |
| D3 | Os textos de semana vazia dizem "altere os serviços" (`MENSAGENS_PASSO`), o que não existe aqui. | Textos próprios (§5). Não mudar os atuais. |
| D4 | Em `/avaliar`, o limite por IP aparece sob o título "Link inválido" (`FormularioAvaliacao.tsx`). | Aqui o limite tem título próprio; `/avaliar` não muda. |
| D5 | `CabecalhoDoPasso` e `paradaDoItem` mostram duração e preço. | A RN-7 não os permite: não usar o cabeçalho; montar as paradas com `detalhe: ''` (o componente já omite a parte vazia). |
## 2. Direção
**"O que está marcado, depois o que muda."** O agendamento atual fica no topo como um roteiro calmo. Logo abaixo vem a régua. A decisão fecha com "Antes" e "Depois" lado a lado. Serve a quem abre o link no celular, vindo de uma mensagem, e quer resolver em poucos toques sem medo de perder o horário.
- **Nenhum token, cor, fonte ou sombra nova.** Só nomes já existentes: `--cor-superficie`, `--cor-superficie-alt`, `--cor-texto`, `--cor-texto-suave`, `--cor-primaria-forte`, `--cor-borda-sutil`, `--espaco-*`, `--raio*`, `--texto-*`. Todos existem na `main` e no PR 115.
- Pares novos nesta tela, já com contraste aprovado: `--cor-texto-suave` sobre `--cor-superficie-alt` 6,21:1; `--cor-primaria-forte` sobre `--cor-superficie-alt` 6,69:1. Os demais são dos componentes.
- Descartados: tela inicial só com botão "Remarcar" (passo a mais); conferência em tabela (não cabe em 375 px com três serviços); "Antes" riscado (parece cancelamento).
## 3. Estrutura comum
- `PublicLayout variante="salao"` com o nome do salão em `alteravel`, `so_consulta` e sucesso. `variante="plataforma"` em `invalido` e `limitado`, como em `/avaliar` (não revela o salão).
- Sem perfil, fotos, avaliações nem preços. Aba do navegador em todos os estados: "Remarcar horário".
- Uma coluna, alinhada à esquerda: `max-width: 40rem`, `gap: var(--espaco-6)`. Cartões com o visual de `.reserva` (`Salao.module.css`). Em 1280 px continua uma coluna; só "Antes/Depois" vira duas.
- Um `h1` por estado. O bloco de remarcar tem `h2 id="remarcar"`. Todo link de dia, semana, "Alterar" e "Escolher outro dia" termina em `#remarcar`. O `h2` tem `scroll-margin-block-start: var(--espaco-8)`.
- Os passos são GET; o estado fica na URL (`data`, `de`, `h0..h9`, `f`, `alterar`, `enviado`, com o mesmo sentido do fluxo público, sem `s`). Os serviços seguem a ordem do agendamento atual. Só a confirmação é POST.
- **Linha de contato**, última linha do conteúdo em `alteravel`, conferência e sucesso, em `--cor-texto-suave`:
  - com telefone: "Para cancelar ou trocar um serviço, fale com o salão: (11) 3456-7890." O número é `<a href="tel:+55…">` com nome acessível "Ligar para (11) 3456-7890" e `min-height: var(--alvo-minimo)`.
  - sem telefone: "Para cancelar ou trocar um serviço, fale com o salão."
## 4. Página pública, tela por tela
### 4.1 `alteravel`, sem dia escolhido (primeira tela)
```
h1  Seu agendamento
┌ cartão ─ RoteiroDoDia (nivelTitulo 2, rotulo "Agendamento atual")
│  Terça-feira, 12/01/2027
│  10:00 –11:00  ● Corte
│                  com Ana
└
┌ cartão ─ section aria-labelledby="remarcar"
│ h2#remarcar  Mudar o horário
│ p   Você pode remarcar até 2 horas antes do horário marcado.
│ FaixaDeDias  h3 "Escolha o novo dia" · período · 7 dias · semanas · apoio
│ .horarios    EmptyState h3 "Escolha um dia para ver os horários"
└
Linha de contato
```
- O "2 horas" vem da constante da RN-6.
- A régua abre na **semana do agendamento atual**. Se ele estiver fora da janela, abre na semana de hoje. Nenhum dia nasce marcado. `de` e `data` válidos na URL prevalecem.
- Apoio da régua: um serviço, "Os dias riscados não têm horário livre."; dois ou mais, "Os dias riscados não têm horário livre para todos os serviços."
- Texto do vazio: um serviço, "Os horários aparecem aqui, separados por profissional."; dois ou mais, "Primeiro você escolhe o horário de {serviço}. Depois, o dos outros."
### 4.2 `alteravel`, com dia: horário e profissional
Mesmo cartão. A régua continua no primeiro serviço, com o dia marcado. Abaixo do traço, em `.horarios`:

| | Um serviço | Dois ou mais |
|---|---|---|
| Acima do `h2` | nada | `.indicador` "Serviço 1 de 3", ligado ao `h2` por `aria-describedby` |
| Título do bloco | `h3` "Sexta-feira, 15/01/2027" | `RoteiroDoDia` rótulo "Seu novo dia" com o mesmo título; "escolhendo agora", "a escolher" e "Alterar" como no fluxo público, sem preço |
| Frase | "Escolha o horário de Corte. O atual é 12/01/2027, às 10:00, com Ana." | a mesma, para o serviço do passo |
| Botão | "Conferir mudança" | "Continuar"; no último, "Conferir mudança" |
- `FiltroDeProfissional` só com dois ou mais profissionais. Depois, `GradesPorProfissional nivel={4}`.
- Pré-seleção: a escolha que já está na URL. Com dois ou mais serviços no **mesmo dia** do atual, o horário atual vem marcado se ainda for oferecido (facilita mudar só um). Com um serviço, nada vem marcado.
- Serviços seguintes: sem régua; sob o botão, o link "Escolher outro dia".
- Enviar sem escolher: `Alert aviso` "Escolha um horário para {serviço}.", logo após o `h2`.
### 4.3 Conferência
O cartão do agendamento atual sai (vira "Antes"); `h1` "Seu agendamento" fica.
```
h2#remarcar  Confira a mudança
[ Antes: Terça-feira, 12/01/2027 ]   [ Depois: Sexta-feira, 15/01/2027 ]
   10:00 ○ Corte, com Ana               14:00 ● Corte, com Davi   Alterar
p   Seu horário atual só muda depois que você confirmar.
(Confirmar novo horário)
Escolher outro dia    Manter como está
```
- Dois `RoteiroDoDia` com `nivelTitulo 3` e títulos "Antes: {dia}" e "Depois: {dia}". Rótulos das listas: "Agendamento atual" e "Novo agendamento".
- "Antes": paradas `estado: 'pendente'` **com hora** (ponto vazado, hora em `--cor-texto-suave`), sem risco. "Depois": `estado: 'escolhida'`, dentro de um bloco `--cor-superficie-alt`, `--raio`, `padding: var(--espaco-3)`.
- 375 px: empilhados, "Antes" primeiro. A partir de 48rem: `grid-template-columns: 1fr 1fr`, `gap: var(--espaco-4)`, topos alinhados.
- Com dois ou mais serviços, item igual ao atual leva em "Depois" a etiqueta `neutra` "Sem mudança".
- "Alterar" por item, com o nome acessível atual ("Alterar Corte (14:00 com Davi)").
- "Manter como está" é um link para a página sem parâmetros. Não grava nada.
- Botão primário, POST, `rotuloOcupado` "Confirmando…". Em 375 px ocupa a largura toda.
- **Escolha igual ao atual:** sem botão. `Alert info` "Este já é o seu horário. Para remarcar, escolha outro dia ou outro horário." O POST igual ao atual recebe a mesma tela.
### 4.4 Sucesso (resposta do POST; vale também para o envio repetido)
```
h1  Plim, marcado!
Alert sucesso   Seu horário foi remarcado.
┌ cartão ─ RoteiroDoDia nivelTitulo 2, rotulo "Seu dia", com início e fim
p   A agenda do salão já está atualizada. Este link continua mostrando o seu agendamento.
Linha de contato
```
- Com intervalo de 30 min ou mais entre serviços, manter a frase existente ("Entre um serviço e outro você pode sair do salão…").
- Não prometer mensagem de WhatsApp: ela depende do consentimento.
- Sem régua e sem "remarcar de novo": quem precisar reabre o link.
### 4.5 `so_consulta`
`h1` "Seu agendamento", o cartão do agendamento e um bloco simples, sem `Alert` (não é erro):

| Causa | Texto |
|---|---|
| Prazo | "Faltam menos de 2 horas para o seu horário. Para mudar ou cancelar, fale direto com o salão." |
| Limite diário | "Você já mudou este agendamento 5 vezes hoje. Para mudar de novo ou cancelar, fale com o salão." |
| Todas as outras | "Não dá para mudar este agendamento por aqui. Para mudar ou cancelar, fale com o salão." |
- A causa genérica nunca diz que o salão está suspenso ou que alguém ficou inativo.
- Com telefone: `LinkBotao` primário "Ligar para (11) 3456-7890" (`tel:`). Sem telefone: só a frase. A linha de contato da §3 não se repete aqui.
### 4.6 `invalido` e `limitado`
| | `invalido` | `limitado` (GET ou POST) |
|---|---|---|
| `h1` | "Link inválido" | "Espere um pouco" |
| `Alert` | `erro` "Link inválido ou expirado." | `aviso` "Muitas tentativas em pouco tempo. Espere alguns minutos e abra o link de novo." |
| Depois | "Se você tem um horário marcado, fale com o salão." | nada |

Corpo idêntico em toda causa de `invalido`. Largura 32rem, como `/avaliar`.
### 4.7 Respostas do POST que voltam à escolha
- **Horário tomado:** `h2#remarcar` "Escolha outro horário" e `Alert aviso`:
  - um: "O horário das 14:00 de Corte com Davi não está mais livre. Seu agendamento continua como estava."
  - vários: "Os horários de Corte (14:00) e Barba (15:00) não estão mais livres. Seu agendamento continua como estava."
  - Depois, o roteiro (mantidos e, em destaque, os que caíram; só com dois ou mais serviços) e as grades atualizadas de cada item que caiu, com `h3` "Novo horário para {serviço}" se forem vários. O formulário é **GET** e leva de volta à conferência: botão "Conferir mudança" e link "Escolher outro dia".
  - Sem horário restante: `EmptyState` "Não há mais horários para {serviço} neste dia", texto "Escolha outro dia. Seu agendamento continua como estava.", ação `LinkBotao` "Escolher outro dia".
- **Agendamento mudou enquanto a página estava aberta:** tela 4.1 (ou 4.5) com os dados atuais. Antes do primeiro cartão, `Alert aviso` "Seu agendamento mudou depois que você abriu esta página. Veja como está agora."
- **Prazo ou outra condição mudou:** tela 4.5 ou 4.6, com os textos de lá.
- **Falha inesperada:** `Alert erro` "Não deu para confirmar agora. Abra o link de novo para ver como está o seu horário." Não afirmar que nada mudou.
## 5. Semana e dia sem horários
| Caso | Título | Texto |
|---|---|---|
| Semana vazia, há próxima | "Nenhum dia desta semana tem horário" | "Veja a próxima semana." |
| Semana vazia, última | igual | "Esta é a última semana aberta. Volte à semana anterior." |
| Semana vazia, única | igual | "Não há dias abertos agora. Fale com o salão ou tente mais tarde." |
| Dia sem horário para o serviço | "Nenhum horário para {serviço} neste dia" | "Escolha outro dia." |
| Conflito com os já escolhidos | "Os horários de {serviço} coincidem com os que você já escolheu" | "Altere o outro serviço ou escolha outro dia." |
## 6. Foco, teclado, sem JavaScript
- Tab na 4.1: pular para o conteúdo, dias com horário, semanas, telefone. Na 4.2 entram filtro, um grupo de rádios (setas movem), botão e links. Na 4.3: "Alterar", confirmar, "Escolher outro dia", "Manter como está", telefone.
- Depois do POST com JavaScript, o foco vai para um contêiner `tabIndex={-1}` com o título e o `Alert` (como em `FormularioDados`). Sem JavaScript, a resposta é a página inteira com o mesmo conteúdo.
- Nenhuma animação. Duplo clique: botão ocupado com JavaScript; sem ele, a RN-16 garante o mesmo sucesso.
## 7. Painel: "Remarcado pelo link"
- **Detalhe** (`DetalheDaReserva.tsx`): nova linha na `dl`, depois de "Origem". `dt` "Remarcação", `dd` "Remarcado pelo link em 11/01/2027 às 18:42" (fuso do salão). Sem marca, a linha não existe. Mesmo estilo das demais.
- **Grade do dia** (`Eventos.tsx`): ícone de seta circular com 1,125rem, no canto superior direito, no mesmo esquema de `MarcaDeFalha`. SVG 18×18 `aria-hidden`, só traço, `stroke: currentColor`, 1,8 de espessura (herda a cor do status, ≥ 4,5:1). Texto só para leitor: "Remarcado pelo link. ".
  - `padding-right: 1.5rem`. Junto com a falha: o triângulo fica no canto, a seta à esquerda dele, `padding-right: 2.75rem`. Altura e posição do bloco não mudam.
- **Lista da semana:** linha própria com o ícone e o texto visível "Remarcado pelo link", `--texto-sm`, peso 600, cor herdada. Com falha, vem depois dela.
- Aparece em todos os blocos **não cancelados** da reserva. Fica dentro do link do bloco: nenhuma parada nova de Tab. Sem selo colorido, para não competir com status nem falha.
## 8. E-mail ao gestor (texto simples)
Assunto: `Horário remarcado: agora é 15/01/2027 às 14:00` (novo início da visita)
```
Olá, {nome do gestor}!

Um agendamento do salão "{nome do salão}" foi remarcado pelo link.

Antes: Terça-feira, 12/01/2027
10:00 a 11:00, Corte com Ana
11:00 a 11:30, Barba com Davi

Depois: Sexta-feira, 15/01/2027
14:00 a 15:00, Corte com Davi
15:00 a 15:30, Barba com Davi

A agenda já está atualizada. Veja a reserva no painel:

{APP_URL}/painel/agenda/reservas/{id}

```
Um serviço por linha, por ordem de início. Sem nome, telefone nem link da pessoa. Não usar o nome do produto (evita conflito com o PR 115).
## 9. Vitrine `/dev/remarcar`
Mesmos componentes, dados em memória, ação que só valida; 404 sem `VITRINE_COMPONENTES=true`. Padrão: um serviço, com os passos navegáveis (`data`, `h0`). `?servicos=3`: três serviços.
`?vista=`: `conferencia`, `sem-mudanca`, `sucesso`, `prazo`, `limite-diario`, `so-consulta`, `invalido`, `limitado`, `tomado`, `tomado-sem-horario`, `mudou`, `falha`, `semana-vazia`. `?telefone=nao`: sem telefone público.
`/dev/agenda` ganha uma reserva só com a marca, uma com marca e falha, e a linha no detalhe.
## 10. Arquivos prováveis
- Novos: `src/app/(publico)/[slug]/remarcar/[token]/` (`page.tsx`, `acoes.ts`, `estado.ts`, componentes e CSS), textos em `src/server/remarcacao-publica/tipos.ts`, `src/app/dev/remarcar/`.
- Reuso sem mudar: `RoteiroDoDia`, `SlotGrid`, `FaixaDeDias`, `Alert`, `Button`, `EmptyState`, `FiltroDeProfissional`, `GradesPorProfissional`.
- Ajuste: `LinkBotao` sai de `src/app/painel/assinatura/` para `src/components/ui/` (só o `text-decoration: none` vai junto). `propsDaFaixa` e os `href*` de `passos.ts` montam links com `s`; aqui precisam de uma versão sem `s`.
- Painel: `DetalheDaReserva.tsx`, `Eventos.tsx`, `ListaDaSemana.tsx`, `Agenda.module.css`, `src/app/dev/agenda/`.
## 11. Critérios de revisão visual
1. Em 375×812 com um serviço, o topo da lista de dias fica em até 640 px, sem rolar.
2. Um serviço: do link aberto ao sucesso são quatro ações (dia, horário, "Conferir mudança", "Confirmar novo horário").
3. `scrollWidth` = largura da janela em 375 e 1280 px, em todas as vistas da §9, com três serviços e nomes longos.
4. Conteúdo com no máximo 40rem; "Antes" e "Depois" empilhados em 375 px e lado a lado em 1280 px.
5. Um `h1` por tela, sem saltar nível de título. No sucesso, o `h1` é exatamente "Plim, marcado!".
6. Nenhum preço, duração, nome ou telefone de quem marcou na página.
7. `invalido` e `limitado` não mostram o nome do salão no cabeçalho.
8. `so_consulta` não tem formulário, régua nem botão de envio.
9. Nenhum literal de cor nem token novo; só `@media (min-width: 48rem)`.
10. Foco visível em cada parada; alvos de pelo menos 44 px, inclusive o telefone.
11. Zero violações do axe em todas as vistas, com e sem JavaScript.
12. A altura e o topo dos blocos da agenda são iguais com e sem a marca; seta e triângulo não se sobrepõem.
13. Nenhum texto novo usa travessão nem supõe gênero de quem marcou.
## 12. Conflitos e suposições (nenhum bloqueia)
- **PR 115:** na versão lida (`71d7550`), os tokens gerais não mudaram; o azul está só em `--cor-inicio-*`, da página `/`. Esta tela herda logo e nome no cabeçalho, mas segue terrosa até que os tokens gerais mudem. Não usar `--cor-inicio-*`.
- **"Plim, marcado!":** o PR 115 cria `siteConfig.confirmacao` com esse texto. Usar a mesma chave aqui evita duas fontes.
- `RoteiroDoDia` mostra um travessão decorativo (`aria-hidden`) no horário a escolher. É do componente atual e só aparece com dois ou mais serviços; não muda nesta demanda.
- Suposições: a régua abre na semana do agendamento atual; blocos cancelados não levam a marca.
