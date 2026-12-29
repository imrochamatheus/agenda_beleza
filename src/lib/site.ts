export const siteConfig = {
  name: 'Agenda Beleza',
  locale: 'pt-BR',
  description: 'Agendamento online para salões de beleza.',
  /** Só a página inicial `/` (D-053): título principal (`h1`) e descrição dos metadados. */
  inicio: {
    titulo: 'Você atende, a agenda marca.',
    descricao:
      'Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular, sem choque de horário.',
    /** Abre toda confirmação de horário mostrada na página (decisão do dono, 29/12/2026). */
    confirmacao: 'Plim, marcado!',
  },
} as const;
