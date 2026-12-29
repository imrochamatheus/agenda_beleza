# D-059: exigir o meio de pagamento antes das reservas

## 1. Problema

Um salão que nunca iniciou a assinatura (`sem_assinatura`) recebe reservas sem limite de tempo e sem aviso:

- `src/domain/assinatura/capacidades.ts:26` dá `TUDO` a `sem_assinatura`; `pendente` (linha 18) não tem `agendar`.
- `src/server/assinatura/aviso.ts:13` devolve `null` para `sem_assinatura`: o painel não mostra faixa.
- Efeito colateral: quem começa a assinar e desiste (`pendente`) fica mais restrito do que quem nunca começou.
- Foi decisão registrada (D-038, tabela e CA-10; D-040, D-4), agora revogada. O novo comportamento é o previsto originalmente: D-001 S9 ("a página pública mostra 'agendamento indisponível' até o teste começar") e `PLAN.md:77` (conta provisória; o teste começa na autorização).

## 2. Objetivo

Decisão do dono (cartão de 29/12/2026, "Exigir antes das reservas"): só recebe reservas o salão que informou o meio de pagamento. Ele foi avisado de que salões já cadastrados sem assinatura param de receber até informá-lo.

## 3. Escopo

**Entra:** capacidades de `sem_assinatura`, faixa do plano, textos do painel que ficam falsos, vitrines, complemento do E2E, apoio de testes, README e CLAUDE.md.
**Fora:** landing, preço e promoção (D-053); migração, env, dependência; mudança em `pendente` ou nas demais situações; ocultar botões de escrita (D-038 mantém a recusa no servidor); prazo de tolerância ou e-mail aos salões atuais; liberação manual pelo super admin.

## 4. Regras de negócio

- RN-1. `TABELA_CAPACIDADES.sem_assinatura` = a de `pendente`: `leitura`, `configurar`, `cancelar`, `assinatura`, `lgpd`; sem `agendar`. É a única mudança de regra: política, página pública e painel derivam da tabela e não ganham condição própria.
- RN-2. Sem `agendar`: a página pública mostra perfil, fotos e avaliações com "Agendamento indisponível" e sem formulário; o envio público é recusado antes de qualquer escrita; nova reserva, encaixe e remarcação da equipe recebem 403.
- RN-3. Reservas já marcadas não mudam. Cancelar item, cancelar todos, marcar concluído ou não compareceu, enviar as mensagens e avaliar por link continuam.
- RN-4. O gestor cadastra tudo antes de pagar (profissionais, serviços, jornada, bloqueios, perfil, fotos, funcionamento, regras).
- RN-5. O que libera é a assinatura **ativada** (autorização confirmada pelo provedor → `em_teste`), não o clique em "Assinar". Passar de `sem_assinatura` a `pendente` não muda capacidade. A liberação vale na requisição seguinte.
- RN-6. Faixa em `sem_assinatura` (tipo `aviso`), sem preço nem prazo:
  - gestor: "Informe o meio de pagamento para receber reservas. Você já pode configurar o salão, mas o agendamento fica indisponível até a assinatura ser ativada." Link "Assinar agora" → `/painel/assinatura`.
  - profissional: "O salão ainda não tem assinatura. O agendamento fica indisponível até a assinatura ser ativada. Fale com o gestor do salão." Sem link.
- RN-7. Tela inicial (D-054), em `sem_assinatura`: a frase do link é "A página está no ar, mas mostra “Agendamento indisponível”." (a precedência atual de `montagem.ts:202` já a produz), sem "Nova reserva". O passo 1 informa a consequência: "Comece os {DIAS_TESTE} dias grátis. A cobrança só vem depois do teste. As reservas abrem quando a assinatura é ativada."
- RN-8. `/painel/assinatura`, em `sem_assinatura`: o apoio mantém o texto atual e acrescenta "O agendamento fica indisponível até a assinatura ser ativada."
- RN-9. Suspensão manual continua prevalecendo (somente leitura, inclusive sem assinatura).

## 5. Critérios de aceitação

- CA-1. Dada a tabela, então `sem_assinatura` é igual a `pendente` nas 6 capacidades e as outras 7 situações não mudam.
- CA-2. Dado salão `sem_assinatura` com serviço, profissional e jornada, quando se abre `/{slug}` (inclusive com `s`, `data` e `h0` na URL), então responde 200 com o perfil e "Agendamento indisponível", sem formulário de reserva.
- CA-3. Dado o mesmo salão, quando o formulário público é enviado (página aberta antes da mudança), então o resultado é `indisponivel` e não surge cliente, reserva, consentimento nem mensagem.
- CA-4. Dado o mesmo salão, quando gestor ou profissional tenta nova reserva, encaixe ou remarcação, então recebe 403 e reserva, itens, revisão e mensagens ficam intactos.
- CA-5. Dada reserva marcada antes da mudança, quando a equipe cancela um item, cancela todos ou marca o status, então funciona e a mensagem devida é registrada, como em `pendente`.
- CA-6. Dada a varredura de `*.acao.ts` em `sem_assinatura`, então só as ações `agendar` são recusadas; `configurar`, `cancelar` e `lgpd` passam.
- CA-7. Dado salão `sem_assinatura`, quando autoriza a assinatura no provedor simulado e volta ao retorno, então fica `em_teste` e a reserva pública seguinte é `criada`; parando em `pendente`, continua recusada.
- CA-8. Dada a faixa em `sem_assinatura`, então cada papel vê o texto exato da RN-6, com link só para o gestor; `em_teste` e `ativa` seguem sem faixa.
- CA-9. Dado `/painel` com os três cadastros prontos e sem assinatura, então: "3 de 4", passo 1 atual com o texto da RN-7, frase "Agendamento indisponível", sem "Nova reserva". No salão novo ("0 de 4") a frase é a mesma, e não mais "ainda não oferece horários".
- CA-10. Dado cada um dos 9 estados, então a frase do painel e a página pública concordam (oráculo de `tester-d054.test.ts`, com `sem_assinatura` = fechada).
- CA-11. Dada `/painel/assinatura` sem assinatura, então mostra o apoio da RN-8 e o botão "Assinar"; o profissional segue com acesso negado.
- CA-12. Dadas `/dev/aviso-plano?estado=sem_assinatura`, `/dev/painel?vista=novo` e `/dev/assinatura` em 375×812, então mostram os textos novos, sem violação do axe nem rolagem horizontal.
- CA-13. Dados os salões A (`sem_assinatura`) e B (`em_teste`), então B continua recebendo reservas.
- CA-14. Dado o seed, então os salões A e B recebem reservas; no banco do E2E, os 8 `e2e-reservas-N` também, e `e2e-suspenso` segue indisponível.
- CA-15. README e CLAUDE.md não afirmam mais que o salão sem assinatura recebe reservas nem que fica sem faixa.

`PLAN.md`: critérios 1 (isolamento), 5 (assinatura) e 12 (testes).

## 6. Casos limite

- **Cliente no meio do fluxo:** no passo seguinte ou no envio vê "Agendamento indisponível" (CA-3). Entre a leitura da política e o commit, uma reserva em andamento pode concluir (risco já aceito na D-038).
- **Desistir em `pendente`:** cancelar leva a `encerrada`, que perde também `configurar`; volta com "Assinar novamente". Comportamento da D-042, inalterado.
- **Assinatura só `encerrada`:** o estado efetivo usa a mais recente (`lerEstadoBruto`), logo é `encerrada`, embora o admin a rotule "Sem assinatura". Inalterado.
- **403 da equipe:** o texto é o genérico de permissão; a faixa explica o motivo. Igual a `pendente`.
- Fuso, telefone e anonimização: não se aplicam; nenhuma dessas regras muda.

## 7. Dependências

- D-037, D-038, D-040, D-042 e D-054. D-053 (landing) é independente, mas deve dizer que o pagamento vem antes das reservas.
- **Mercado Pago real:** não validado no sandbox (README, "PENDENTE DE VALIDAÇÃO NO SANDBOX"; a criação sem cartão é de risco alto). Com esta regra, se a assinatura falhar em produção, **nenhum salão novo recebe reservas**. Validar antes de publicar. Publicar com `MP_ADAPTER=simulado` não é saída (README:554).

## 8. Impactos prováveis

**Dados, infra e CI:** nenhum; DBA e DevOps dispensáveis. **Visual:** só textos em componentes existentes; web-designer dispensável, a critério do líder.

**Produção:** `capacidades.ts`, `aviso.ts` (e o comentário da linha 12-13), `painel/_inicio/textos.ts`, `painel/assinatura/textos.ts`; em `painel/passos.ts:37-40` o comentário "sem ela o salão já recebe reservas" fica falso (`configurado` não muda).

**Seed:** A (`em_teste`) e B (`ativa`) já estão certos. `prisma/seed/complemento-e2e.ts:50` tem `assinatura: null` e deve passar a `em_teste`; sem isso, os E2E públicos de reserva quebram. A base do E2E é recriada a cada preparo.

**Apoio de testes (quebra em massa).** Padrão recomendado: o cenário que reserva declara um salão operante; a fábrica genérica continua neutra.
- `criarCenarioReserva` (`tests/support/reservas.ts`), base de 32 arquivos de integração, passa a criar `em_teste`, com opção para não criar.
- `criarSalaoCompleto` **não** muda: muitos testes gravam depois a própria assinatura, e uma segunda vigente viola `assinatura_vigente_por_salao_uniq`.
- `aplicarSituacao` e `definirAssinatura` passam a **substituir** a vigente. Atenção: `aplicarSituacao('sem_assinatura')` hoje não faz nada e passaria a testar `em_teste` em silêncio; precisa apagar a assinatura.
- Não injetar `politica` permissiva nem afrouxar asserções para fazer os testes passarem.

**Testes que afirmam a regra antiga (inverter):** `estado-efetivo.test.ts` (unidade e integração), `aviso.test.ts:23`, `passos.test.ts:63,129`, `montagem.test.ts:251,290`, `politica/{varredura,paginas,reservas}.test.ts`, `painel/{pagina,leitura,tester-d054}.test.ts`, `dev/aviso-plano/page.test.tsx:44`, `e2e/aviso-plano.spec.ts:17` (`SEM_FAIXA`). Conferir também `agendamento.test.ts`, `politica-operacao.test.ts` e `painel/assinatura/textos.test.ts`. Levantamento por busca; a suíte não foi executada.

**Documentos:** README:710 ("salão sem assinatura é disponível"), README:796 (tabela) e o item "Faixa do painel" da mesma seção; CLAUDE.md, registros D-038 e D-040 ("`sem_assinatura` keeps all capacities") e D-054; `docs/demandas/D-054/spec.md` (RN-20, RN-24, CA-1, CA-7, S-1), com nota "substituído pela D-059". Specs D-038 e D-040 ficam como histórico.

**Promessas contrárias:** nenhuma direta. A landing (`src/app/page.tsx:62`) diz "30 dias grátis para experimentar, sem compromisso", sem avisar que é preciso informar o pagamento: tratar na D-053. `PLAN.md` já é compatível.

## 9. Dúvidas

**Bloqueantes:** nenhuma. **Não bloqueantes**, com a suposição adotada:

- S-1. Vale para todos no deploy, sem tolerância, conforme o aviso ao dono. *Alternativa:* prazo para os salões atuais (exigiria guardar data).
- S-2. "Informou o meio de pagamento" = autorização confirmada pelo provedor, não a intenção.
- S-3. O texto público segue o atual, sem expor à cliente que falta pagamento.
- S-4. Quantos salões reais serão afetados é desconhecido (sem acesso à produção). Recomenda-se contá-los, só leitura, e avisá-los antes do deploy.
