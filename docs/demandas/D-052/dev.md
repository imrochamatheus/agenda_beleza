# D-052: registro do desenvolvedor

## Feito
- **T-1** `src/server/divulgacao/{url,metadados,json-ld}.ts`, `robots.ts`, `sitemap.ts`, metadados e JSON-LD em `[slug]`, limite único de slug (60), `noindex` em `/confirmar-email` e `/redefinir-senha`.
- **T-2** Prévia `/{slug}/previa.jpg` (1200×630, `src/server/imagem/previa.ts`, `src/server/divulgacao/previa.ts`) e vitrine `/dev/previa`.
- **T-3** QR em PNG e SVG: `src/server/qr.ts`, `src/server/imagem/qr-png.ts`, `GET /api/painel/qr/[formato]`.
- **T-4** Link, copiar e QR em `/painel/configuracoes`; `LinkBotao` em `src/components/ui/`.
- **T-5** README e CLAUDE.md. Sem migração, dependência nem variável nova.

## Desvios do desenho
1. O QR é servido por `defineAcao` com capacidade `leitura` (`baixarQrDoSalao`), não por repositório na rota: `tests/integration/politica/estatico.test.ts` (D-038) proíbe isso em `/api/painel`. Salão suspenso continua baixando.
2. `comporNome`: nome que não cabe nem no menor nível enche as linhas em vez de lançar (evita 500).
3. `image` do JSON-LD usa `new URL(foto.url, canonical)`, para o módulo continuar puro. Mesmo resultado.
4. `FormularioSlug` perdeu a prop `slugAtual`.

## Testes
- Unidade: `src/server/divulgacao/*.test.ts`, `src/server/imagem/*.test.ts`, `src/server/salao/divulgacao.test.ts`, `src/app/robots.test.ts`.
- Integração: `tests/integration/reserva-publica/{divulgacao,previa,http}.test.ts` (o `http` usa `APP_URL` só na execução, outro `Host` e 4 robôs), `tests/integration/salao/divulgacao.test.ts`, `tests/integration/politica/varredura.test.ts`.
- E2E: `e2e/configuracoes*.spec.ts`.

## Evidências
| Verificação | Resultado |
|---|---|
| `npm run build`, `lint`, `typecheck` | passaram |
| `npm run test:coverage` | **reprovado**: 7473 passaram, 5 falharam (preexistentes, abaixo); linhas 99,06% (medidas com `--coverage.reportOnFailure`) |
| E2E completo | 394 passaram, 1 falhou (abaixo); o arquivo repetido após novo build: 36/36 |
| `docker/smoke.sh` | OK, em projeto Compose separado e com imagem gerada de um Dockerfile temporário que só acrescenta a CA do proxy deste ambiente (o `npm ci` do original falha aqui por certificado) |
| Na imagem, com seed | `robots.txt`, `sitemap.xml`, canonical e `og:*` corretos; `previa.jpg` 200, `image/jpeg`, 1200×630, 30 kB |
| QR (PNG e SVG) | lidos por decodificador, texto idêntico ao link |

### Falhas que existem sem a D-052
- **5 na suíte Vitest**, idênticas em `ad60798`: datas fixas que já passaram (relógio em 29/12/2026). `convites/paginas.test.ts` (2), `protecao/pagina-limite.test.ts` (2), `reservas/alteracao/permissoes-itens.test.ts` (1). Reprovam o gate também na CI.
- **`e2e/admin-mensagens.spec.ts:62`, intermitente por build**: `/9\d{4}-?\d{4}/` casou com o id da Server Action do botão "Sair" (`$ACTION_ID_00e7…9669768039f3…`), não com telefone. Esse id depende da chave que o Next sorteia por build. A base `ad60798` compilada com a mesma chave gera o mesmo id; com outra chave, não. Correção sugerida: tirar `$ACTION_ID_…` da marcação antes da busca, como já se faz com `<script>`. Não alterado, por ser arquivo fora da posse.

## Riscos e pendências
- Leitura do QR por câmera e prévia no WhatsApp real: manuais, não feitas.
- `next start` com `NODE_ENV=production` sem os segredos obrigatórios responde 500 na página pública e em `/painel/configuracoes` (usam `validarEnv`). Na imagem, o `check-env` impede antes.
- 1280 px conferido só pelo E2E, sem inspeção visual.
