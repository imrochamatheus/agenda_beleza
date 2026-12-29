# D-052: relatório do tester

## Rodada 1 (29/12/2026): APROVADO, com ressalva de gate

Nenhum defeito da D-052 em aberto. **Ressalva:** `npm run test:coverage` continua vermelho por 5 testes com data vencida que já falham na base `ad60798` (reexecutei os 3 arquivos nas duas versões: mesmas 5 falhas). A CI só fica verde quando a D-053 os corrigir.

**Ambiente:** `0fbdf88`, Node 24.24.0, PostgreSQL 17, adaptadores simulados. `next start` do build existente, com `APP_URL=https://exemplo.test` só na execução, `Host` e `X-Forwarded-Host` forjados, numa cópia da base `_e2e`. Comparação com `ad60798` compilada em pasta temporária. Chromium 1243 (o Playwright pede o 1255, ausente aqui).

### Critérios

"Sonda" = verificação própria com a app no ar; "suíte" = testes do repositório que reexecutei.

| CA | Resultado | Evidência |
|---|---|---|
| 1, 2, 6 | passou | Sonda: 11 User-Agents (inclusive vazio, curl, Slack, LinkedIn, Pinterest) recebem título único, descrição, canonical e `og:image` no `<head>` com `exemplo.test`, sem query; nenhum `Host` forjado nem `localhost` no HTML |
| 3 | passou | Sonda: slug de 60 = 200; 61 = 404 (página e imagem) |
| 4, 5, 7 | passou | Suíte (textos exatos). Sonda: nome com `</title><script>` e aspas sai escapado; suspenso sem "Agende online" |
| 8 | passou | Sonda: JPEG 1200×630, `max-age=3600`, `nosniff`; HEAD 200 sem corpo |
| 9 | passou | Sonda no disco: foto ausente, truncada, não imagem, erro de leitura e sem resposta (FIFO, 3,03 s) = 200 tipográfica, `max-age=60`; log só com ids e motivo |
| 10 | passou | Sonda: 13 nomes × com/sem foto. Texto medido em x 317..882. Conferido a olho, inclusive a miniatura de 96 px. Rede: só pela leitura do código e pelo espião de `fetch` da suíte |
| 11 | passou | Sonda: histórico 308 com a query (repetida e codificada); imagem 308; `%73tudio-aurora` 200; maiúsculas, espaço, CRLF, `..%2F`, reservado = 404 |
| 12, 13, 15 | passou | Sonda: `JSON.parse` devolve o texto hostil original (`</script>`, `<!--`, `\u003c`, U+2028); 24:00 = 23:59; dia fechado; perfil vazio só com tipo, nome, URL e a nota existente. Suíte nos dois fusos |
| 14, 17 | passou | Suíte de integração; sonda: suspenso 200 com `noindex, follow` |
| 16, 18 | não se aplicam | R2-8. Sonda: o sitemap tem só as 3 páginas fixas |
| 19 | passou | Comparador próprio do RFC 9309, 28 URLs, inclusive `/painelx`, `/developer`, `/api/fotosx`, `/api?x` |
| 20 | passou | Sonda: cabeçalhos das 4 páginas |
| 21 | passou | Sonda no painel real: área de transferência igual ao link; negada e sem API: mensagem e link selecionado; foco fica no botão |
| 22 | passou | Sonda sem JavaScript no painel real: link visível, sem botão, dois downloads |
| 23 | passou, menos a câmera | PNG 1036/1035 px e SVG lidos com `jsqr` em 4 salões, inclusive slug de 60: texto idêntico ao link |
| 24 | passou | Suíte (troca de slug); 308 na sonda |
| 25 | passou | Sonda com login real: sem sessão e cookie falso 401; profissional 403 (página "Acesso negado"); A e B só obtêm o próprio, com slug, id e URL alheios na query; suspenso 200; `private, no-store` |
| 26, V-8 a V-16 | passou | Painel real em 320, 375, 768 e 1280 px, slug de 60 e salão suspenso: sem rolagem, axe zero, QR 192×192, botões de 44 px, foco visível; capturas conferidas |

### Outras verificações

- **Fila cheia:** 60 salões frios em paralelo = 22 com 200 e 38 com 503 + `Retry-After: 5`; a página do salão respondeu em 150 ms durante a rajada, e depois todos deram 200. 30 pedidos iguais com foto lenta = uma espera só.
- **`htmlLimitedBots`:** 15 URLs contra a base: mesmos status e mesma mediana de tempo (diferença até 2 ms); o corpo só muda nos ids de Server Action.
- **Suítes:** unidade 181/181 em `UTC` e `America/Sao_Paulo`; integração 567 de 569 (as 2 são das 5 vencidas), com os testes de contagem de SQL da D-051 sem alteração; E2E 71/71 (configurações, reserva pública, régua, admin, assinatura).
- Build, lint, typecheck, cobertura (99,06% de linhas) e E2E completo: **não repeti**, por instrução do líder; valem os números do `dev.md`.

### Observações (não são defeitos da D-052)

- `/%E0%A4%A` (codificação inválida) responde 500; a base faz o mesmo. Preexistente, baixa.
- Nome em cirílico ou árabe gera imagem só com a marca. É o que a RN-12 prevê.

### Não verificado

QR lido por câmera, prévia no WhatsApp ou Facebook reais, armazenamento S3 real e a imagem Docker (evidência só do `dev.md`).
