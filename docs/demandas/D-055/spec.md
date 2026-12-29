# D-055 — Cobrar a oferta: 30 dias grátis, R$ 19,99 por 12 meses e depois R$ 39,99

Autor: analista-requisitos. Data: 29/12/2026. Demanda do dono do produto. Decisões do líder (DL-1 a DL-10) já incorporadas. Etapas dispensadas pelo líder: web-designer e DevOps.

## 1. Problema

- O preço é único e fixo: `PRECO_MENSAL_CENTAVOS = 7900` (`src/config/plano.ts:4`). Não há promoção, nem valor gravado na assinatura (`prisma/schema.prisma`, `model Assinatura`).
- O checkout real é criado `com_plano` (`mercadopago/mapeamento.ts`, `ESTRATEGIA_CRIACAO`), que a documentação do provedor não aceita sem cartão (D-046 `design.md`, D-1).
- A porta do Mercado Pago não sabe mudar o valor de uma assinatura (`mercadopago/port.ts`, `PortaMercadoPago`), e nada avisa o gestor de um reajuste.
- O simulado cobra sempre a constante, e não o valor da assinatura (`mercadopago/simulado.ts:70`).
- O admin mostra `formatarMoeda(7900)` escrito à mão (`PainelDoSalao.tsx:41`).

## 2. Objetivo

O salão paga exatamente o que foi anunciado quando assinou, vê isso na tela, e só passa a pagar mais depois de avisado por e-mail com pelo menos 30 dias.

## 3. Escopo

**Entra:** oferta em `plano.ts`; valor contratado na assinatura; criação só sem plano; mudança de valor na porta (real e simulado); aviso e aplicação do reajuste no worker; textos da tela da assinatura, da faixa do painel, do checkout simulado, do admin e das dúvidas; migração, seed, README, `.env.example`, guia de testes, `PLAN.md`, `CLAUDE.md` e `docs/trinks-alinhamento.md` (DT-2).

**Fica fora:** redesenho da `/` (PR 115); exigir meio de pagamento antes de receber reservas (PR 116); cupons, planos ou preço por profissional; reajustes depois do fim da promoção; editar preço pelo admin; criar qualquer coisa na conta real do Mercado Pago; impedir um novo teste grátis ao assinar de novo (S-6).

## 4. Regras de negócio

Origem: [D] demanda, [DL-n] decisão do líder, [P] `PLAN.md`, [A] precisão do analista.

**Termos.** *Fim da promoção* (F): data da 13ª cobrança. *Vigência* (V): data gravada no aviso, a partir da qual vale o valor novo.

**Oferta e contratação**
- RN-1 [DL-1]: `src/config/plano.ts` é a única fonte: 3999, 1999, 12 meses, `2027-02-28` e 30 dias de teste. Nenhum desses valores aparece como literal em outro código de produção.
- RN-2 [DL-1]: a oferta vigente é função pura do instante. É promocional até 28/02/2027 23:59:59.999 em `America/Sao_Paulo`, seja qual for o fuso do salão ou do processo.
- RN-3 [DL-2]: a oferta é decidida quando o checkout é criado no provedor, com o mesmo instante usado no resto da operação, e gravada na assinatura junto com o vínculo: valor atual e meses de promoção (nulo = sem promoção). O valor enviado ao provedor e o gravado são sempre iguais.
- RN-4 [DL-2]: autorizar depois de 28/02 um checkout criado antes mantém a promoção. Recomeçar uma `pendente` ou assinar de novo após encerrar usa a oferta do novo momento.
- RN-5 [D]: antes do checkout, a tela informa o teste grátis, o valor, por quantos meses e o valor seguinte.
- RN-6 [DL-6]: a criação envia valor e teste grátis no corpo, sem plano. `MP_PREAPPROVAL_PLAN_ID` e a estratégia `com_plano` deixam de existir.
- RN-7 [A]: o fim do teste gravado é a data da primeira cobrança informada pelo provedor na autorização, quando existir e for no máximo 30 dias depois de agora; senão, vale a regra atual (autorização + 30 dias). Motivo: no adaptador real, `autorizadaEm` é a data de **criação** do checkout (`mapearPreapproval`), então quem autoriza dias depois teria menos de 30 dias grátis.

**Fim da promoção e aviso**
- RN-8 [DL-3][A]: F = `teste_fim_em` + 12 somas sucessivas de um mês civil UTC (`somarUmMesCivilUtc`), a mesma conta das cobranças. É derivado, nunca gravado. Exemplo: teste até 31/01/2027 → F = 28/01/2028.
- RN-9 [DL-4]: só recebe aviso a assinatura `ativa` ou `em_carencia`, com promoção e sem aviso gravado.
- RN-10 [DL-4][A]: o aviso pode sair a partir de 35 dias antes de F. V = F se faltarem pelo menos 30 dias (`DIAS_AVISO_REAJUSTE`); senão, V = primeiro aniversário mensal seguinte de F (mesma soma sucessiva) a pelo menos 30 dias do aviso. A folga de 5 dias existe porque um job que só pudesse avisar aos 30 dias exatos perderia o prazo por minutos e adiaria o reajuste um mês.
- RN-11 [DL-4]: o e-mail vai ao gestor do salão e informa valor atual, valor novo, V e onde cancelar. O aviso grava valor novo, V e data do envio, só depois de o e-mail ser aceito. Falha não grava nada e é repetida. Uma queda entre enviar e gravar pode causar um único e-mail repetido, com a mesma informação.
- RN-12 [A]: o valor novo é o `PRECO_MENSAL_CENTAVOS` do momento do aviso. Depois de gravado, ele e V não mudam, mesmo que a constante mude.

**Aplicação no provedor**
- RN-13 [DL-5]: aplicar a partir de 5 dias antes de V, só com aviso gravado e só em `ativa` ou `em_carencia`. O prazo de 30 dias é medido entre o aviso e V, **não** entre o aviso e a aplicação.
- RN-14 [A]: antes de alterar, ler a assinatura no provedor. Só alterar se ela estiver autorizada, for deste salão e a próxima cobrança não for anterior a V (tolerância de 1 dia). Data ausente ou anterior: não alterar, tentar no próximo ciclo. Assim, nenhuma das 12 cobranças promocionais sai com o valor novo.
- RN-15 [DL-5]: depois de alterar, reler e só gravar localmente se o valor lido for o novo. Se a leitura inicial já trouxer o valor novo, apenas gravar. Repetir não tem efeito adicional.
- RN-16 [DL-5]: falha, recusa (assinatura pausada ou cancelada) ou resposta inesperada não muda nada local e é repetida. O atraso só pode favorecer o salão.
- RN-17 [DL-4][DL-5]: chamadas a provedor e e-mail ficam fora de transação. A gravação confere, sob a trava, o estado, o vínculo com o provedor e o valor de antes. Falha em uma assinatura não interrompe as demais. Logs só com ids e códigos.
- RN-18 [D]: aviso e aplicação não mudam estado, datas de acesso nem pagamentos.

**Valor nas telas e nos registros**
- RN-19 [DL-7]: o que mostrar:

| Situação | Valor mostrado |
|---|---|
| sem assinatura, `pendente`, encerrada | oferta vigente agora |
| contratada com promoção, antes do aviso | "R$ 19,99/mês até F, depois R$ 39,99/mês" |
| com aviso, antes de V (inclusive já aplicado no provedor) | valor promocional até V e valor novo a partir de V |
| com aviso, depois de V, ainda não aplicado | valor promocional e "reajuste para R$ 39,99/mês nas próximas cobranças" |
| com aviso, depois de V, já aplicado | só o valor novo |
| contratada sem promoção | valor contratado |
| `cancelada` | valor contratado, sem falar em reajuste |

- RN-20 [DL-4]: a faixa do painel mostra valor novo e V, do aviso até V, só ao gestor e só em `ativa`. Nos demais estados prevalece a faixa atual do estado.
- RN-21 [DL-7]: o admin usa a mesma regra da RN-19. Checkout simulado mostra o valor da própria assinatura e, se houver, o prazo da promoção.
- RN-22 [A]: a `/` é estática. A seção do plano deve dizer a oferta com os dois valores e a data limite por extenso ("para quem assinar até 28/02/2027"), que continua verdadeira depois dela, e nunca depender do dia do build. As dúvidas não precisam repetir o preço (decisão do líder, DEF-2; o texto delas é da D-053, PR 115).
- RN-23 [DL-8]: a migração preenche as linhas existentes com 7900 sem promoção; nunca recebem aviso. O alerta de valor divergente compara com o valor da linha, e uma cobrança recusada sem valor usa o valor da linha. O alerta só registra, não bloqueia.

## 5. Critérios de aceitação

**Oferta**
- CA-1: Dados 28/02/2027 23:59:59.999 e 01/03/2027 00:00 em São Paulo, quando a oferta é calculada, então é promocional no primeiro e de R$ 39,99 no segundo, com o processo em UTC e em São Paulo. (unidade)
- CA-2: Dado o código de produção, quando varrido, então não há `7900`, `R$ 79`, `3999`, `1999` nem `2027-02-28` fora de `plano.ts` (exceto a migração). (teste estático)
- CA-3: Dado um salão sem assinatura até 28/02, quando inicia, então provedor e linha têm 1999, 12 meses; depois da data, 3999 e promoção nula. (integração)
- CA-4: Dado um checkout criado em 28/02 e autorizado em 05/03, então o valor segue 1999 com 12 meses, e o teste dura 30 dias a partir da autorização. (integração)
- CA-5: Dada uma `pendente` criada antes da data, quando o gestor continua depois dela, então o novo checkout e a linha têm 3999, e o antigo é cancelado. (integração)
- CA-6: Dada uma `encerrada` promocional, quando assina de novo, então a nova linha segue a oferta do momento e a antiga não muda. (integração)
- CA-7: Dados 10 inícios simultâneos do mesmo salão na virada da data, então o valor da linha é igual ao da assinatura vinculada no provedor. (integração, 10 repetições)
- CA-8: Dada a criação real, então o corpo tem `transaction_amount` 19.99 ou 39.99 e `free_trial` de 30 dias, sem `preapproval_plan_id`. (contrato)
- CA-9: Dado `MP_ADAPTER=real` sem `MP_PREAPPROVAL_PLAN_ID`, então o `check-env` passa; e a variável não aparece em `src/`, `.env.example`, `README.md` nem no guia. (unidade e documentação)
- CA-10: Dado o adaptador real e um checkout autorizado 10 dias depois de criado, então `teste_fim_em` é a próxima cobrança informada pelo provedor. (integração com porta de teste)

**Aviso**
- CA-11: Dado `teste_fim_em` em 15/01/2027, então F é 15/01/2028; em 31/01/2027, F é 28/01/2028. (unidade)
- CA-12: Dada uma `ativa` promocional, quando o job roda 36 dias antes de F, então nada é enviado; 35 dias antes, sai um e-mail com R$ 19,99, R$ 39,99 e V = F; rodar de novo não envia outro. (integração)
- CA-13: Dado que o job só roda 29 dias antes de F, então V = F + 1 mês; rodando 40 dias depois de F, V é o primeiro aniversário a pelo menos 30 dias. (unidade e integração)
- CA-14: Dada falha no envio, então nada é gravado, e o ciclo seguinte envia e grava. (integração)
- CA-15: Dadas assinaturas `pendente`, `em_teste`, `suspensa`, `cancelada`, `encerrada` ou sem promoção, então não recebem aviso; a `suspensa` que volta a `ativa` recebe no ciclo seguinte. (integração)
- CA-16: Dado um teste estendido pelo admin em N dias, então F é recalculado a partir do novo fim. (integração)

**Aplicação**
- CA-17: Dado aviso gravado, quando o job roda 6 dias antes de V, então não chama o provedor; 5 dias antes, o valor vira 3999 no provedor e na linha, mesmo que o aviso tenha menos de 30 dias nesse momento. (integração)
- CA-18: Dada uma assinatura promocional simulada do início ao 13º mês, com cobranças e job diários, então há 12 cobranças de 1999 e a 13ª é de 3999; repetir com fim de teste em 15/01 e em 31/01. (integração)
- CA-19: Dada a próxima cobrança no provedor anterior a V além da tolerância, ou ausente, então o valor não é alterado. (integração)
- CA-20: Dado erro na alteração, ou releitura com valor antigo, então a linha não muda e o ciclo seguinte conclui. (integração)
- CA-21: Dada queda entre alterar e gravar, então o ciclo seguinte só grava, sem nova alteração. (integração)
- CA-22: Dados aviso e cancelamento antes de V, então nada é aplicado. Dados dois jobs ou um job e um cancelamento em paralelo, então não há impasse, erro 5xx nem valor gravado em assinatura cancelada. (integração, 10 repetições)
- CA-23: Dada uma `suspensa` durante a janela que volta a `ativa` depois de V, então o valor é aplicado no ciclo seguinte, sem novo aviso. (integração)
- CA-24: Dado o adaptador real, então a alteração envia só `auto_recurring.transaction_amount`, relê e confere; 400 vira erro da porta; token não vaza em erro nem log. (contrato)
- CA-25: Dada uma assinatura com falha, então as demais do lote são processadas. (integração)

**Telas e registros**
- CA-26: Dada cada situação da RN-19, então a tela da assinatura mostra o texto correspondente, com datas no fuso do salão. (componente)
- CA-27: Dado aviso gravado, então o gestor vê a faixa até V, e o profissional não; em `em_carencia`, aparece só a faixa da carência. (integração)
- CA-28: Dado o admin, então a linha "Plano" mostra o valor daquela assinatura; duas assinaturas com valores diferentes mostram valores diferentes. (integração)
- CA-29: Dado o checkout simulado promocional, então mostra R$ 19,99, 12 meses, R$ 39,99 depois e 30 dias grátis; fora da promoção, só R$ 39,99 e o teste. (integração)
- CA-30: Dada a `/`, então continua estática, não mostra R$ 79 e a seção do plano traz os dois valores e a data limite; a dúvida sobre preço não precisa repeti-los. (componente e build)
- CA-31: Dada cobrança com valor igual ao da linha, então não há alerta; diferente, há alerta e o pagamento vale normalmente; recusada sem valor, grava o da linha. (integração)
- CA-32: Dada uma base com assinaturas anteriores, quando migrada, então têm 7900 sem promoção; o seed novo cria linhas com a oferta atual. (integração)
- CA-33: Dadas a tela, a faixa e as vitrines `/dev/assinatura` e `/dev/aviso-plano`, então funcionam sem JavaScript, por teclado, sem rolagem horizontal a 375 px e sem violações no axe. (E2E)
- CA-34: Lint, typecheck, build, testes, cobertura ≥ 90% e E2E passam.

## 6. Casos limite

- **Virada de 28/02:** quem abriu a tela às 23:59 e clicou às 00:01 vai ao checkout de R$ 39,99; o provedor mostra o valor antes da autorização.
- **Carência ou suspensão durante a promoção:** o prazo é de calendário. Meses sem pagamento não são repostos (S-1).
- **Nova tentativa de cobrança antiga** depois da alteração vem com 1999: gera só alerta de divergência.
- **Assinatura `paused` no provedor:** o adaptador não reconhece esse estado (`ESTADO_POR_STATUS`) e a leitura falha; vale a RN-16.
- **Suspensão manual do salão** não altera a assinatura: aviso e aplicação seguem.
- **E-mail do gestor trocado ou não confirmado:** usa o endereço cadastrado no momento do envio.
- **Isolamento e permissões:** valor e aviso só aparecem para o próprio salão e o super admin; as ações continuam só do gestor.
- **Telefone, reservas e cliente anonimizada:** não se aplicam.

## 7. Dependências

D-007, D-008, D-037, D-040, D-041, D-042, D-044 e D-046. Empilhada no PR 115.

**Pendências de sandbox (README):** `free_trial` no corpo sem plano, `init_point` da assinatura `pending`, conta sem permissão para criar sem plano, e o comportamento de `next_payment_date` nos meses curtos. Sem `free_trial`, a primeira cobrança seria imediata: não ligar `MP_ADAPTER=real` em produção antes dessa confirmação.

## 8. Impactos prováveis

- **Dados (acionar DBA):** colunas de valor, promoção e aviso em `assinatura`; preenchimento das linhas existentes; novo valor em `sim_mp_operacao`, sozinho na própria migração; consultas de varredura do job.
- **Infraestrutura/CI:** só remover `MP_PREAPPROVAL_PLAN_ID`. A fila nova é do worker existente.
- **Testes:** dezenas de testes usam 7900 ou "R$ 79,00"; atualizar sem enfraquecer. A varredura de `src/app/(inicio)` procura o literal `79` e deve passar a procurar os novos valores.

## 9. Dúvidas

**Bloqueantes:** nenhuma.

**Não bloqueantes (suposição adotada)**
- S-1: "12 meses" são de calendário, a contar da primeira cobrança.
- S-2: a folga de envio é de 5 dias (35 a 30 dias antes de F).
- S-3: "depois R$ 39,99" é o preço seguinte atual. Se a constante mudar antes do aviso, vale o preço novo, como em "depois sujeito a reajuste" (RN-12).
- S-4: a linha antiga de R$ 79 continua mostrando R$ 79 na base local; em produção não há nenhuma.
- S-5: não há registro de auditoria: é ação do sistema, com log e datas na própria assinatura.
- S-6: assinar de novo dá outro teste de 30 dias, como hoje (D-042). Quem cancela e reassina repetidamente não paga. Limitar isso é decisão de produto, para outra demanda.
