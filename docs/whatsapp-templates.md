# Modelo (template) do WhatsApp

Desde a D-056 só o **lembrete** vai por WhatsApp: remarcação, cancelamento e convite de avaliação vão por e-mail, e a
confirmação é a própria tela. Este é o texto para cadastrar e aprovar na Meta (WhatsApp Business Manager) antes de usar
`WHATSAPP_ADAPTER=real`. O código envia só o **corpo** do modelo (sem cabeçalho, rodapé ou botões), com parâmetros
posicionais de texto.

- Categoria: **UTILITY**. Mantenha o texto sem oferta nem convite para marcar de novo: conteúdo promocional faz a Meta
  reclassificar o modelo como MARKETING, com custo maior.
- Idioma: **pt_BR** (`WHATSAPP_TEMPLATE_IDIOMA`).
- O modelo não leva nome nem telefone da cliente (menos dados pessoais).
- Parâmetros: sem quebra de linha nem tabulação; valor vazio vai como `-`; no máximo 1024 caracteres (truncado com `…`).
  Essas regras de parâmetro **não** foram confirmadas na documentação oficial (README, "PENDENTE DE VALIDAÇÃO NA META").

## `lembrete` (`WHATSAPP_TEMPLATE_LEMBRETE`, sugestão `agenda_lembrete`)

Texto (o último trecho fica em linha própria):

```text
Olá! Lembrete do seu horário no {{1}}: {{2}}, {{3}}. Se precisar mudar algo, fale com o salão: {{4}}

Até lá!
```

Ordem das variáveis: lembrete: salao, data, itens, contato

Exemplo: `Studio Aurora`, `12/12/2026`, `09:00 Escova com Ana; 10:00 Hidratação com Bia`, `(71) 99999-0000 ou mude pelo link
https://exemplo.com.br/studio-aurora/remarcar/abc123`. Envie à Meta o exemplo **com** o link: é a forma normal da mensagem.

- Sai 24 h antes do primeiro serviço confirmado (`LEMBRETE_ANTECEDENCIA_HORAS`) e lista só os serviços ainda confirmados
  no envio, em ordem de início, numa linha só.
- `contato` é o WhatsApp do salão, senão o telefone, senão o endereço da página dele. Com o link de
  remarcação (D-058), vai como `<número> ou mude pelo link <link>`, no mesmo parâmetro: uma única aprovação cobre a
  mensagem com e sem link. O link sai de `gerarLinkRemarcacao` e falta quando a reserva já não pode mudar por ele
  (menos de 2 horas antes, salão suspenso); nesse caso vai só o número.
- Aprove o modelo **antes** de publicar a versão: sem a variável, o modo real não inicia. Um modelo aprovado com o texto
  anterior (três variáveis) falha de forma permanente (`parametros_invalidos`), sem alterar a reserva.
- "Até lá!" existe por dois motivos: a Meta recusa modelo que termina em variável, e a quebra de linha deixa o link sem
  ponto colado no fim.

O nome acima é uma sugestão; o que valer na Meta vai na variável (`^[a-z0-9_]{1,512}$`).

## Códigos de erro do adaptador (`erro_codigo`)

Lista fechada (`CODIGOS_ERRO_WHATSAPP` em `src/server/integrations/whatsapp/mapeamento.ts`).

| Código | Tipo | Quando |
|---|---|---|
| `rede`, `timeout` | temporário | falha de conexão ou tempo limite (10 s) |
| `provedor_indisponivel` | temporário | HTTP 5xx; `error.code` 1, 2, 131000, 131016, 131057, 133004 |
| `limite_de_taxa` | temporário | HTTP 429; `error.code` 4, 80007, 130429, 131048, 131056 |
| `configuracao_invalida` | temporário | HTTP 401/403; `error.code` 0, 10, 190, 200–299, 131005, 368, 131031, 131037, 131042, 131045 (falha do operador: token, permissões, conta) |
| `resposta_inesperada`, `resposta_invalida` | temporário | HTTP 3xx/outros; 2xx sem `messages[0].id` |
| `numero_invalido` | permanente | `error.code` 131026 |
| `destinatario_recusado` | permanente | `error.code` 131030, 131021 |
| `nao_entregue` | permanente | `error.code` 131049, 130472 |
| `modelo_invalido` | permanente | `error.code` 132001, 132015, 132016, 132007 |
| `parametros_invalidos` | permanente | `error.code` 132000, 132005, 132012, 131008, 131009 |
| `requisicao_invalida` | permanente | `error.code` 100, 131047, 131051, 135000 e qualquer outro HTTP 4xx |
| `parametro_ausente` | permanente | parâmetro do modelo ausente (erro de programação, antes de qualquer HTTP) |

Os significados dos `error.code` constam da página oficial de erros da Meta; o HTTP associado a cada um **não**, por isso
o `error.code` vale primeiro e o HTTP só serve de reserva.
