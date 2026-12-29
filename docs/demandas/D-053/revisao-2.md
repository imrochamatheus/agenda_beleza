# D-053, revisão 2: página inicial independente do nome (29/12/2026)

Registro do líder. **Prevalece** sobre `spec.md` e `web-design.md` onde divergir.

## Por quê
A consulta ao INPI achou conflito para "Plim" (PLIM PLIM, da Globo). O dono vai decidir entre Marcomigo, Marca Comigo e manter Plim. Pediu ainda, como inspiração de estrutura, meuagendo.com (seção de dúvidas), sem copiar textos, imagens nem identidade.

## Sai desta entrega (volta quando houver nome)
Troca de "Agenda Beleza" por outro nome (RN-1 a RN-4, CA-1 a CA-8), palavra desenhada, ícones/favicon e cabeçalhos internos (RN-5 a RN-7, CA-9 a CA-15, exceto a parte de tokens), Termos. Nenhum arquivo fora da `/` muda de aparência.

## Entra
- R2-1: a `/` nova, com a estrutura, os textos e as medidas da §5 do `web-design.md`, e as mudanças abaixo.
- R2-2: a marca é trocável em **um só lugar por assunto**: nome (`siteConfig.name`), título principal e descrição (`src/lib/site.ts`), cores (tokens `--cor-inicio-*` no `:root`, com nome por **papel**, nunca "plim" ou "azul"), fonte (um módulo próprio da `/`). A logo é um componente `Marca`, usado no cabeçalho e no rodapé da `/`, que hoje mostra o nome em texto (fonte da página, peso 600) e depois receberá o desenho.
- R2-3: cada fundo colorido tem seu token de texto (`sobre-*`). Trocar a paleta por laranja com texto escuro não pode exigir mexer no CSS da página. Valores iniciais: os da §3.1 (azul em uso até a decisão).
- R2-4: nenhum texto da página contém "plim" nem o nome da marca, salvo `Marca`.
- R2-5: `h1`: **Você atende, a agenda marca.** Em 375 px ocupa no máximo três linhas, e botão visível sem rolar. "h1 exato" da spec passa a ser este.
- R2-6: seção **Dúvidas frequentes** (`id="duvidas"`), entre "Como começar/plano" e a chamada final. Fundo branco; duas colunas no desktop: `h2` à esquerda, lista à direita. `<details>`/`<summary>` nativos, sem JS, linhas finas, alvo ≥ 44 px, sinal de abrir/fechar em CSS, foco visível, sem `name` (podem ficar várias abertas). Todas fechadas ao abrir a página.
- R2-7: link "Dúvidas" no rodapé, para `#duvidas`. O cabeçalho continua com Entrar e Criar conta.
- R2-8: lugar do mascote do assistente: a coluna esquerda das Dúvidas, abaixo do `h2`, sobra livre no desktop, sem espaço vazio reservado no celular nem marcador visível. Só um comentário no código indica o ponto. O assistente não existe: nada na página o cita.
- R2-9: a paleta da chamada, das faixas e dos blocos segue a regra do destaque: a cor de destaque aparece só na reserva do Rafael e no botão principal.

## Textos das dúvidas
1. **Preciso instalar alguma coisa?** Não. Você e quem marca usam o navegador do celular ou do computador.
2. **Quem marca precisa criar conta?** Não. A pessoa escolhe o horário, informa nome e celular e aceita os termos.
3. **Posso testar antes de pagar?** Sim, por {dias} dias. O teste começa quando você informa um meio de pagamento. Se cancelar antes do fim, não há cobrança.
4. **O preço muda com o tamanho da equipe?** Não. São {preço} por mês, com quantas pessoas você tiver.
5. **E quem prefere ligar ou aparecer na hora?** Você ou alguém da equipe marca direto na agenda. O horário some da sua página também.
6. **Posso escolher com quanta antecedência aceito reservas?** Sim. Você define a antecedência mínima, até quantos dias à frente dá para marcar e o intervalo entre atendimentos.
7. **E se a pessoa precisar remarcar?** Ela fala com você, e a equipe muda o horário na agenda. Quem autorizou recebe a mudança por WhatsApp.
8. **Posso cancelar a assinatura?** Sim, na tela de assinatura do painel. O acesso continua até o fim do período já pago.

## Critérios de aceitação desta revisão
Valem CA-17 (sem exigir a ausência de "Agenda Beleza" em `Marca`), CA-18 a CA-27 e CA-29 da spec, e V-2, V-4 a V-7 (V-6 com o texto da marca), V-12 a V-17 do web-design, com o `h1` novo, e mais:
- R2-CA-1: um teste estático falha se arquivo da `/` tiver cor literal, "plim" ou o nome da marca, ou se os tokens novos forem usados fora da `/`.
- R2-CA-2: trocar só os valores dos tokens `--cor-inicio-*` pela paleta alternativa (principal `#ff6f3c`, texto sobre ela `#3b0f2b`, tinta `#3b0f2b`, fundo `#fff4ec`, suave `#ffd3bd`) mantém todos os pares ≥ 4,5:1 (≥ 3:1 em foco/contorno). O teste de contraste cobre as duas paletas.
- R2-CA-3: as oito dúvidas abrem por teclado e sem JavaScript; axe sem violações com elas fechadas e abertas, em 375 e 1280 px.
- R2-CA-4: telas internas não baixam a fonte da `/` e mantêm tema e cabeçalho.
- R2-CA-5: preço e dias nas dúvidas vêm de `plano.ts`.

DBA e DevOps dispensados: sem dados, env, compose ou CI.

## Acréscimo de 29/12/2026 (dono)
R2-10: toda confirmação de horário mostrada na página começa com "Plim, marcado!" (`siteConfig.inicio.confirmacao`, única exceção à R2-4). Vale no bloco do Rafael e na mensagem "Marcou". Levar a frase à confirmação real da reserva e ao modelo de WhatsApp fica para a demanda do nome (o modelo exige nova aprovação na Meta).
