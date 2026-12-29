export const siteConfig = {
  /** Nome do produto, no masculino ("o", "no", "do"). Todo texto do código com o nome deriva daqui. */
  name: 'Plim',
  /** Só no título da aba da página inicial. Em escolha: a outra opção é "Plim: sua agenda de beleza". */
  nomeCompleto: 'Plim, marcou!',
  /** Abre toda confirmação de horário marcado (decisão do dono, 29/12/2026). */
  confirmacao: 'Plim, marcado!',
  locale: 'pt-BR',
  description: 'Agendamento online para salões de beleza.',
  /** Só a página inicial `/` (D-053): título principal (`h1`) e descrição dos metadados. */
  inicio: {
    titulo: 'Tocou, plim, marcou.',
    descricao:
      'Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular, sem choque de horário.',
  },
} as const;
