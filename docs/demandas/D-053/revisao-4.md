# D-053, revisão 4: textos da página inicial (29/12/2026)

Decisões de Matheus depois de ver o PR 115. Prevalece sobre todos os documentos anteriores da demanda.
Foco da divulgação: "ajudamos você" a organizar a agenda, para sobrar tempo. Página menos inchada.
Sem etapa de web-designer, arquiteto, DBA ou DevOps: só textos, uma seção a menos e a configuração do preço; nenhum componente novo.

## Página (`src/app/(inicio)/`)

Continuam valendo: nome da marca só pela configuração, sem travessão, sem cliente no feminino, preço e dias só de `plano.ts`.

1. **Abertura.** `h1` igual. Lead: "A agenda online que organiza os horários do seu salão, barbearia ou studio. Assim sobra mais tempo para o resto." Abaixo do botão: "{DIAS_TESTE} dias grátis. Depois, {preço} por mês durante {meses} meses, para quem assinar até 28/02/2027." Fora da promoção: "{DIAS_TESTE} dias grátis. Depois, {preço} por mês."
2. **Seção da escolha** (era "Quem marca não precisa criar conta"). `h2`: "A gente organiza. Você ganha tempo." Lead: "Você divulga um endereço só seu. A pessoa escolhe o serviço e o horário pelo celular, e tudo aparece organizado na sua agenda." Lista "Na sua página também ficam:" igual.
3. **"Vários serviços, cada um com a pessoa certa": removida**, com a constante e o CSS que ficarem sem uso.
4. **"Dois toques no mesmo horário":** igual.
5. **Equipe.** `h2`: "Você diz quem faz o quê". Lead: "A página só oferece quem atende aquele serviço. E você cuida da agenda da equipe inteira em um só lugar." Itens iguais, menos o texto do Encaixe: "Precisou atender fora da jornada? Você marca, sem passar por cima de outro atendimento." Nada sobre acesso próprio de profissionais aqui.
6. **Avisos** (decisão de Matheus em 29/12/2026: WhatsApp só para o lembrete). `h2`: "O aviso certo na hora certa, sem você digitar". Lead: "A confirmação aparece no site, o lembrete chega por WhatsApp e o pedido de avaliação vai por e-mail." Depois: "Lembrete e avaliação, só para quem autorizou receber." Itens, com o canal ao lado do momento: "Marcou no site", "Lembrete por WhatsApp" (cita telefone e link do salão, sem destaque para remarcação) e "Avaliação por e-mail". São exemplos, sem comparação com os modelos do WhatsApp.
7. **Como começar**, nesta ordem: "Crie sua conta e confirme o e-mail."; "Informe um meio de pagamento e ganhe {DIAS_TESTE} dias grátis."; "Cadastre serviços, equipe e horários."; "Divulgue o endereço da sua página."
8. **Plano.** Na promoção: `h2` "Comece 2027 com o pé direito"; "Promoção de inauguração" acima do preço; "{promocional}/mês"; lead "Durante {meses} meses, depois dos {DIAS_TESTE} dias grátis. Sem limite de profissionais."; texto "Para quem assinar até 28/02/2027. Depois dos {meses} meses, passa a {normal} por mês. Se cancelar durante os dias grátis, não há cobrança." Fora da promoção: `h2` "Um plano só" e os textos atuais.
9. **Dúvidas** (oito), mudam:
   - 2ª: "Como meus clientes marcam?" "Pelo endereço da sua página. A pessoa escolhe o serviço, o dia e o horário, deixa os dados de contato e pronto."
   - 3ª: "Posso testar antes de pagar?" "Sim. Os primeiros {DIAS_TESTE} dias são grátis e começam quando você informa um meio de pagamento. Se cancelar antes do fim, não há cobrança."
   - 4ª: "O preço muda com o tamanho da equipe?" "Não. O valor do plano é o mesmo, com quantas pessoas você tiver."
   - 7ª (era sobre remarcar): "Minha equipe também pode acessar?" "Pode. Se você quiser, convide cada profissional por e-mail. Se preferir, só você cuida de tudo."

## Configuração (`src/config/plano.ts`, sem imports)

- `PROMOCAO = { precoMensalCentavos: 1999, meses: 12, ultimoDia: '2027-02-28' }` e a função pura `promocaoVigente(agora: Date): boolean`, verdadeira até o fim de 28/02/2027 em Brasília (antes de `2027-03-01T03:00:00Z`).
- A data exibida deriva de `ultimoDia` por `formatarDataCivil`.
- A página se renova sozinha: `export const revalidate = 3600`, para a promoção sair sem nova publicação. Continua pré-renderizada.
- `PRECO_MENSAL_CENTAVOS = 3999` (resposta de Matheus em 29/12/2026: depois da promoção, R$ 39,99; antes era R$ 79). A cobrança da promoção é a D-055 e o lembrete, a D-056.

## Critérios

- R4-1: textos, ordem e títulos acima, dentro e fora da promoção (relógio falso nos dois lados da virada).
- R4-2: a página não contém "não precisa criar conta", "próprio acesso", "Remarcou", "Cancelou" nem "remarcar".
- R4-3: os E2E da página passam nas quatro larguras, com e sem JavaScript, sem violação do axe. Os testes não podem quebrar sozinhos depois de 28/02/2027.
- R4-4: capturas novas em `capturas/`.

## Bloqueios para publicar (não para revisar)

O site não pode ir ao ar com esta página antes de o produto cobrar o valor promocional (hoje cobra `PRECO_MENSAL_CENTAVOS`) enviar o lembrete por WhatsApp e mandar o pedido de avaliação por e-mail (hoje não existem). O cadastro do e-mail de quem marca também é outra demanda; a página diz só "dados de contato".
