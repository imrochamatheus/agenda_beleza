# D-053: registro do desenvolvedor

Data: 29/12/2026. T-1 a T-6 do `design.md`, em sequência. Sem commit.

## Entregue
- **T-1:** tokens `--cor-inicio-*`, `siteConfig.inicio`, contraste das duas paletas; a regra "sem rosa" ignora só os tokens novos.
- **T-2:** Outfit 6.0.0 com a OFL em `src/app/_fontes/`, `(inicio)/fonte.ts`.
- **T-3:** `src/app/(inicio)/`: `page.tsx`, `Marca`, `Ilustracoes`, `Duvidas`, `inicio.module.css`. `/` sai `○` no build.
- **T-4:** `page.test.tsx`, `fonte.test.ts`, `varredura.test.ts` (cada regra com um caso recusado), `conformidade.test.ts`.
- **T-5:** `landing.spec.ts` reescrito, `landing-sem-js.spec.ts` novo, `smoke.spec.ts`.
- **T-6:** README, `CLAUDE.md` e capturas em `/tmp/d053/` (temporárias).

## Verificação
| Comando | Resultado |
|---|---|
| `npx vitest run --project unit` nos arquivos tocados | passou |
| `tests/integration/integracoes/documentacao.test.ts` | passou (17) |
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram |
| E2E `smoke`, `landing`, `landing-sem-js`, `a11y-base`, `cadastro` (`E2E_PORT=3210`) | 47 passaram |

Não rodados nesta etapa (ficam com o tester): suíte completa, cobertura e E2E completo.

O navegador da máquina é a revisão 1243, e o Playwright do projeto pede a 1255. Os E2E rodaram com `PLAYWRIGHT_BROWSERS_PATH=/tmp/d053-browsers`, que aponta para a 1243.

## Desvios do desenho
- **Equipe em 768 px:** com o bloco de 13rem ao lado, o texto ficava espremido e partia palavras. O bloco agora vai para cima do texto quando os dois não cabem; em 1280 px continua ao lado.
- **Hora da agenda:** 0,8125rem, e não 0,875rem, porque "09:00" encostava no bloco no celular.
- **"Como começar" e "Um plano só":** 4rem entre as duas no celular, e não 2rem.

## Riscos
- Em 320 e 375 px o nome "Agenda Beleza" ocupa duas linhas no cabeçalho, que mantém 80 px de altura. Rever em `Marca` quando houver nome.
- Os riscos da §6 do `design.md` continuam valendo.

---

# Segunda parte: marca Plim (`revisao-3.md`), 29/12/2026

Sem commit. Substitui, na primeira parte, o que fala do nome em texto e do título antigo.

## Entregue
| Item | O que mudou | Teste |
|---|---|---|
| R3-1 | nome por `siteConfig.name` em e-mails, convite, TOTP, Mercado Pago, checkout, Termos (versão, vigência e hash novos), `/dev/*`; README, `.env.example`, guia | `src/lib/marca.test.ts` (CA-1, CA-8), testes de e-mail, TOTP, checkout e termos (CA-2 a CA-6) |
| R3-2, R3-3 | `nomeCompleto` no título da aba; `h1` "Tocou, plim, marcou." | `site.test.ts`, `page.test.tsx`, `smoke.spec.ts`, `landing.spec.ts` |
| R3-4 | `src/lib/marca.ts` e `PalavraDaMarca` na `/` e nos quatro cabeçalhos | `marca.test.ts` (CA-10), `Layouts.test.tsx` (CA-9), `marca.spec.ts` (CA-14, V-8, V-9) |
| R3-5 | `npm run icones` e os três arquivos | `marca.test.ts` (CA-12, CA-15), `marca.spec.ts` (CA-11) |
| R3-6 | `siteConfig.confirmacao` na `/`, no título da confirmação real e no modelo do WhatsApp | `page.test.tsx` (exemplos = modelos preenchidos), `FormularioDados.test.tsx`, E2E da reserva |
| R3-7 | mascote nas Dúvidas | `page.test.tsx`, `landing.spec.ts` |
| R3-8 | varredura ajustada | `varredura.test.ts` |
| R3-9 | convites com relógio atual; `pagina-limite` e `permissoes-itens` com o relógio do cenário; busca pelo número inteiro, não por "5511" | os próprios arquivos |
| R3-10 | tabela "O que trocar" do README e este registro. Registro da R2-10: a frase de confirmação entrou na primeira parte em `siteConfig.inicio.confirmacao` e agora é `siteConfig.confirmacao` | `marca.test.ts` (documentação) |

## Verificação
| Comando | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram; `/` estática |
| `npx vitest run --project unit` | 3.695 passaram |
| integração: convites, protecao, permissoes-itens, auth (cadastro, confirmação, recuperação, admin), integracoes, consentimento, reserva-publica | 453 passaram |
| E2E: smoke, landing*, marca, a11y-base, termos, cadastro*, fotos, entrar, publico-*, reserva-publica*, admin*, protecao*, tester-d050 | 220 de 221; a falha é a instabilidade abaixo |

Não rodados: suíte completa de integração, cobertura e E2E completo (tester).

## Desvios
- **Mascote fora de `public/`:** está em `src/app/(inicio)/plim-atendendo.svg`, por importação estática. O `Dockerfile` não copia `public/` para a imagem final, então em produção a imagem daria 404, e infraestrutura está fora da posse desta tarefa.
- **`PalavraDaMarca` sem CSS module:** o CSS compartilhado fez o build juntar os pacotes e todas as telas passaram a baixar a Outfit (pego pelo R2-CA-4). Estilo em linha resolveu.
- **Exemplos "Remarcou" e "Cancelou" da `/`:** ganharam o ano na data, para baterem com os modelos, como "Marcou".
- **Reserva repetida:** o título também é "Plim, marcado!", seguido de "Esta reserva já estava confirmada."

## Riscos
- **Teste instável anterior à demanda:** `a11y-base.spec.ts`, "ciclo de foco" (`ConfirmDialog`), falha ao reabrir o diálogo por Enter: 10 de 40 repetições no `HEAD` limpo, 6 de 30 aqui. Causa não apurada; pode ser do componente ou do Chromium 1243 desta máquina.
- **WhatsApp:** a frase nova só chega à cliente depois de atualizar o texto do modelo na Meta. Um modelo já aprovado continua funcionando, porque as variáveis não mudaram.
- **`EMAIL_FROM`** de um ambiente real precisa ser trocado à mão.
- **Imagem Docker:** não construída aqui.

---

# Terceira parte: textos e promoção (`revisao-4.md`), 29/12/2026

Sem commit. `PROMOCAO` e `promocaoVigente` em `src/config/plano.ts`; textos novos, uma seção a menos e `revalidate = 3600` em `src/app/(inicio)/`; testes, README, `CLAUDE.md` e capturas atualizados.

| Verificação | Resultado |
|---|---|
| `npm run lint`, `npm run typecheck`, `npm run build` | passaram; `/` pré-renderizada, renova a cada 1 h |
| `npx vitest run --project unit` | 3.701 passaram |
| `documentacao.test.ts` (integração) | 17 passaram |
| E2E `smoke`, `landing`, `landing-sem-js`, `marca` | 35 passaram |
| E2E `smoke`, `landing`, `landing-sem-js` com o build feito em 02/03/2027 simulado | 21 passaram |
| Servidor com o build da promoção e o relógio em 02/03/2027 | a 1ª visita ainda vê a promoção; as seguintes, o preço normal |

- **Risco:** a renovação do Next acontece na visita. Depois da virada, a promoção pode aparecer por até 1 h e ainda para a primeira visita seguinte.
- **Não rodados:** suíte completa de integração, cobertura e E2E completo.
