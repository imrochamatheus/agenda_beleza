# D-052, revisão 2: nome Plim e sitemap sem salões (29/12/2026)

Registro do líder. **Prevalece** sobre `spec.md` e `web-design.md` onde divergir.

## Por quê
O dono do produto escolheu o nome **Plim** (identidade azul, letra p com estrela). A troca do nome, a logo e os tokens do site são da **D-053**, feita em paralelo (branch `claude/project-thread-rz0xqy`). O dono ainda não respondeu se os salões podem ser listados no sitemap.

## Marca
- **R2-1** Todo texto com o nome do produto (site do Open Graph, texto alternativo) usa `siteConfig.name`. Esta demanda **não** muda `siteConfig`, `globals.css`, cabeçalhos, Termos nem ícones: é trabalho da D-053. Até ela entrar, esses textos dizem "Agenda Beleza".
- **R2-2** A imagem de prévia já sai com a identidade do Plim. Nome desenhado, cores e fonte ficam num **único módulo** do gerador, para trocar em um lugar só.
- **R2-3** Cores: fundo `#4a66d4`, nome do salão `#ffffff` (5,07:1), palavra "Plim" `#ffffff` com a estrela `#ffe14a`. Substitui as cores da §4 e o critério V-6 do `web-design.md`. São constantes do módulo do gerador, sem token novo; quando a D-053 criar os tokens, um teste de paridade pode ligá-los.
- **R2-4** Fonte do nome do salão: **Outfit 600** (OFL, arquivo estático versionado com a licença), no lugar da Fraunces. Os níveis de tamanho da §4.3 valem; medir com a Outfit real.
- **R2-5** No lugar do texto "Agenda Beleza", a palavra desenhada de `referencia/plim-palavra.svg` (viewBox recortado para `20 0 227 144`), centralizada em x=600, com cerca de 56 px de altura, dentro da caixa da marca, que pode crescer reduzindo a caixa do nome. Nome só de símbolos: a palavra desenhada, maior, na caixa do nome.
- **R2-6** Texto alternativo: `Prévia da página de {nome} · {siteConfig.name}` (sem artigo, para não depender do gênero do nome).
- **R2-7** Nenhum domínio fixo no código; os exemplos usam `exemplo.test`.

## Sitemap
- **R2-8** `/sitemap.xml` lista só `/`, `/termos` e `/privacidade`. **Os salões não entram** até o dono do produto decidir. Substitui a parte de salões da RN-19; CA-16 e CA-18 caem, e o CA-17 vale só para o `noindex`. Teste: nenhum slug de salão aparece no sitemap.
- **R2-9** A página do salão continua indexável (canonical, JSON-LD, sem `noindex` quando aceita reservas): quem divulga o link pode ser encontrado, mas a plataforma não publica a lista.

## Painel
- **R2-10** Aprovadas as duas mudanças do web-designer: "Endereço público" sobe para antes de "Dados e regras de horário", e "Trocar endereço" vira botão secundário. As telas internas mantêm o tema atual.

## Etapas dispensadas
DBA: sem a lista de salões, não há consulta nova entre salões nem migração. DevOps: sem variável, compose ou CI; o arquiteto confere `APP_URL` em execução e os arquivos de fonte na imagem Docker (o estágio final não tem `src/`).
