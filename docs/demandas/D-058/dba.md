# D-058: Remarcar pelo link (parecer do DBA)
Entradas: `design.md` §4 e §5, `spec.md` RN-14 a RN-21. Decisão: **desenho aprovado**, com os ajustes do §3.

## 1. Impacto e migração
- `prisma/migrations/20261230120000_reserva_remarcacao_cliente/migration.sql` e modelo `ReservaRemarcacaoCliente` (relações `Salao.remarcacoesCliente` e `Reserva.remarcacoesCliente`).
- Só cria uma tabela. Nenhuma linha existente é lida ou alterada. Os dois `ADD FOREIGN KEY` pegam `SHARE ROW EXCLUSIVE` breve em `reserva` e `salao`; com 60 mil reservas o `migrate deploy` inteiro levou 1,0 s. Não precisa parar app nem worker.
- Objetos: PK, UNIQUE `(salao_id, reserva_id, revisao)`, duas FKs `RESTRICT`, `…_revisao_chk` (`revisao >= 1`) e `…_itens_chk`.
- **Reversão** (no cabeçalho da migração): `DROP TABLE` e apagar a linha de `_prisma_migrations`. Perde marcas, contagem do dia e e-mails ainda na fila; as reservas não mudam. Reverta antes o código, que lê a tabela na agenda. Fora de base local ou de teste, exige autorização do usuário.

## 2. Método
PostgreSQL 16.16 local, base descartável apagada no fim: 60.000 reservas, 120.000 itens, 60.000 mensagens, 2 salões, 10 profissionais por salão, 38.970 remarcações (3 em cada uma de 20% das reservas; 10 reservas com 300). SQL real de `consultaOcupacoes` e `consultaAgenda`, segunda execução, plano custom e genérico (`force_generic_plan`). **Não há PostgreSQL 17 aqui**: o que se diz dele é conhecimento, não medição. A CI e o compose usam 17, e é lá que os testes da T-1 e da T-2 valem como prova.

## 3. Respostas
**1. Dois comandos: aprovados.**
- PostgreSQL 17: não conheço mudança em exclusion constraint, MVCC, índice parcial ou rechecagem de FK que afete a técnica. Ela só depende de comportamento antigo: conferência imediata por linha e predicado parcial.
- Versões mortas: 2 por item movido em vez de 1. Nos dois GiST entra **uma** entrada por item, como num UPDATE só, porque a versão `cancelado` fica fora do predicado. 2.000 movimentos seguidos do mesmo item, sem autovacuum: tabela +0,5%, GiST sem crescimento. Irrelevante para até 5 por dia por reserva.
- Nenhum dos dois UPDATEs é HOT (`status` está em predicado de índice). Custo medido para 2 itens: 0,3 ms + 0,5 ms.
- **Não coberto pelo experimento:** o segundo UPDATE reconfere as **quatro** FKs do item, mesmo com chaves iguais, porque a versão anterior é da própria transação (4 gatilhos no `EXPLAIN`). Pede `FOR KEY SHARE` em salão, reserva, serviço e profissional. Não cria espera nova porque o §4.1 já os travou. Por isso `travarParaItens` precisa receber os serviços de **todos** os itens movidos, inclusive os que não mudaram, e a união de profissionais do passo 2 é obrigatória.
- **Não pule o passo 7 (revalidação).** Marcar status na equipe não trava o profissional e reinsere o item nos GiST. Mover para cima de um item que está sendo marcado poderia dar espera cruzada (40P01). A revalidação impede: o item ativo já aparece ocupado e o pedido é recusado antes de `moverItens`. Raciocínio, não reproduzido; a rodada contra a equipe da T-4 deve incluir `marcar-status` no destino pedido.

**2. O UNIQUE basta; nenhum índice a mais.** Cobre a FK pelo prefixo e as leituras.

| Leitura | Sem | Com |
|---|---|---|
| Agenda, 7 dias, 201 linhas, custom | 3,6 ms | 3,4 ms |
| Agenda, idem, genérico | 1,8 ms | 2,1 ms |
| `lerEstado`, reserva com 300 remarcações | – | 0,3 ms custom, 0,2 ms genérico |

A subconsulta da marca lê ~3 páginas por linha pelo UNIQUE (201 laços). `max(criado_em)` fica como está.

**3. O filtro mantém o plano.** Em todos os casos, custom e genérico, `Bitmap Index Scan on reserva_item_sem_sobreposicao`; `reserva_id <> $` vira só `Filter` no heap, com as mesmas páginas lidas.

| Período × profissionais | Sem (custom / genérico) | Com (custom / genérico) |
|---|---|---|
| 1 dia × 1 | 0,06 / 0,04 ms | 0,04 / 0,04 ms |
| 7 dias × 10 | 0,86 / 0,75 ms | 0,80 / 0,76 ms |
| 60 dias × 10 | 6,3 / 6,0 ms | 6,0 / 6,0 ms |

**4. jsonb sem FK: aceito.** É um retrato histórico; serviços e profissionais nunca são apagados, só desativados. Um CHECK único exige duas listas **não vazias e de mesmo tamanho** (com `CASE`, para `jsonb_array_length` nunca rodar sobre outro tipo). **Sem teto de 10**: o limite é da aplicação, e um CHECK só trocaria um erro de validação por um 500. A forma de cada item é conferida ao ler (`lerAviso`), por não haver garantia do banco.

**5. Sem trigger de somente inserção.** Não é trilha de auditoria. O repositório só expõe `registrar` e leituras, e isso basta. O trigger dificultaria reversão, limpeza de testes e uma futura retenção.

**6. Nome e ordem de merge: sem conflito.** Testado: base que já tinha aplicado uma migração `20261231…` recebeu a `20261230120000` depois, com `migrate deploy` sem erro. `deploy` aplica o que falta, em qualquer ordem. Vale enquanto a D-056 não mexer nesta tabela nem repetir o nome. Não vi a migração da D-056 (nenhum ramo remoto a tem). No merge, só `schema.prisma` e as listas dos testes podem conflitar; rode `migrate diff` depois.

**7. `lerEstado` em uma instrução: sem ressalva de plano.** Tudo por índice nas tabelas que crescem. Cuidados:
- instantes dentro do `json_agg` em milissegundos (`(extract(epoch FROM x) * 1000)::bigint`), como em `RepoAgenda.detalhe`, para não depender do fuso da sessão;
- `COALESCE(…, '[]'::json)` nas duas listas;
- `vinculado` por `EXISTS` em `servico_profissional`, não por JOIN;
- a janela de 2 dias cobre o dia civil de 25 h.

**Mudança no SQL do §5:** `criado_em` tem `DEFAULT now()`. É regra do projeto (D-004 RN-3), conferida por `drift.test.ts`. A aplicação continua gravando o relógio injetado; o teste do repositório deve provar que `registrar` grava o `agora` recebido.

## 4. Verificações
- `migrate deploy` em base limpa e em base com 60 mil reservas; `migrate diff`: "No difference detected"; `prisma format --check` e `validate` sem erro.
- Reversão executada e migração reaplicada na mesma base, sem diferença; 60.000 reservas preservadas.
- Recusas: reserva de outro salão 23503; revisão repetida 23505; revisão 0, lista vazia, tipo errado e tamanhos diferentes 23514.
- Não testado: a base do `db:seed` e o PostgreSQL 17.

## 5. Para o desenvolvedor (T-1)
1. `npm run db:generate` antes de tudo.
2. Listas dos testes, que hoje falham só por conhecerem o esquema antigo:
   - `db/drift.test.ts`: a tabela em `TABELAS`; os dois CHECKs (`reserva_remarcacao_cliente_revisao_chk` e `reserva_remarcacao_cliente_itens_chk`, tipo `c`); 47 → 49 FKs (e o título); o nome da migração;
   - `harness/template.test.ts`: o nome da migração.
3. 23505 do UNIQUE novo e `reserva_item_mesma_reserva_sem_sobreposicao` são defeito, nunca resultado: não capture nem traduza. Só `reserva_item_sem_sobreposicao` vira `horario_indisponivel`.
4. `moverItens`: os dois comandos com literais, contagem exata nas duas vezes, sem `await` de outra coisa entre eles.
5. **Falha anterior a esta demanda:** `db/planos-itens.test.ts` (Q8, "todos os profissionais") falha neste PostgreSQL 16 com e sem a migração (3 de 3 em cada caso). O oficial é o 17; confira na CI antes de tratar como regressão.
