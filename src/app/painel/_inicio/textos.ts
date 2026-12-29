import { DIAS_TESTE } from '@/config/plano';
import type { CampoDoPerfil, Causa, ChavePasso } from '@/server/painel/passos';

// Textos literais da tela inicial do painel (D-054 web-design §6). Datas, horas e listas saem do format.ts.

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
const atendimentos = (n: number) => `${n} ${plural(n, 'atendimento', 'atendimentos')}`;

export const TEXTOS_DIA = Object.freeze({
  titulo: 'Hoje',
  lista: 'Próximos atendimentos',
  novaReserva: 'Nova reserva',
  verAgenda: 'Ver agenda',
  emAndamento: 'Em andamento',
  fechadoComAtendimentos: 'O salão não abre hoje pelo horário de funcionamento.',
  fechado: 'O salão não abre hoje.',
  todosPassaram: 'Nenhum outro atendimento hoje.',
  semAtendimentos: 'Nenhum atendimento hoje.',
  truncadaSemProximos: 'Há mais atendimentos do que esta página mostra.',
  verTodos: 'Ver todos na agenda de hoje',
  marcarNaAgenda: 'Marcar na agenda',
  total: (n: number, truncada: boolean) => (truncada ? `pelo menos ${atendimentos(n)}` : atendimentos(n)),
  mais: (n: number) => `Mais ${atendimentos(n)} hoje`,
  naoMarcados: (n: number, truncada: boolean) =>
    `${truncada ? 'Pelo menos ' : ''}${atendimentos(n)} já ${plural(n, 'terminou', 'terminaram')}. ` +
    'Falta marcar como concluído ou não compareceu.',
  /** `periodo` null = o dia inteiro. O motivo entra como foi digitado; o ponto final só se faltar pontuação. */
  bloqueio: (periodo: string | null, motivo: string | null) => {
    const base = `Salão bloqueado ${periodo ?? 'o dia inteiro'}`;
    const texto = (motivo ?? '').trim();
    if (texto === '') return `${base}.`;
    return `${base}: ${texto}${/[.!?…]$/.test(texto) ? '' : '.'}`;
  },
});

export const TEXTOS_JORNADA = Object.freeze({
  minha: 'Minha jornada',
  cadastrar: 'Cadastrar minha jornada',
  faltaGestor: 'Sua jornada ainda não foi cadastrada.',
  faltaProfissional: 'Sua jornada ainda não foi cadastrada. Fale com o gestor do salão.',
});

export const TEXTOS_PASSOS = Object.freeze({
  titulo: 'Para começar',
  feito: 'Feito',
  progresso: (feitos: number, total: number) => `${feitos} de ${total} passos prontos`,
});

export const PASSOS: Readonly<Record<ChavePasso, { titulo: string; explicacao: string }>> = {
  assinatura: {
    titulo: 'Informar o meio de pagamento',
    explicacao: `Comece os ${DIAS_TESTE} dias grátis. A cobrança só vem depois do teste. As reservas abrem quando a assinatura é ativada.`,
  },
  profissional: {
    titulo: 'Cadastrar quem atende',
    explicacao: 'Se você também atende, use “Eu também atendo” na página de profissionais.',
  },
  servico: { titulo: 'Cadastrar um serviço', explicacao: 'Informe nome, preço, duração e quem faz.' },
  jornada: {
    titulo: 'Definir a jornada',
    explicacao: 'Informe os dias e horários de atendimento. Sem isso, a página não oferece horários.',
  },
};

export const CAUSAS: Readonly<Record<Causa, string>> = {
  assinatura_pendente: 'O agendamento abre quando a assinatura é ativada.',
  servico_sem_executor: 'Nenhum serviço ativo tem um profissional ativo vinculado. Abra o serviço e marque quem faz.',
  jornada_sem_executor: 'Quem já tem jornada não faz nenhum dos serviços oferecidos. Defina a jornada de quem faz.',
  fora_do_funcionamento: 'A jornada cadastrada fica fora do horário de funcionamento do salão.',
};

export const BOTOES = Object.freeze({
  profissionais: 'Ir para Profissionais',
  servicos: 'Ir para Serviços',
  jornada: 'Definir jornada',
  funcionamento: 'Rever funcionamento',
  assinatura: 'Ir para Assinatura',
});

export const TEXTOS_PAGINA = Object.freeze({
  titulo: 'Página do salão',
  indisponivel: 'A página está no ar, mas mostra “Agendamento indisponível”.',
  faltaPasso:
    'A página está no ar, mas ainda não oferece horários. Cadastre quem atende, os serviços e a jornada para abrir as reservas.',
  aberta: 'A página está aberta para reservas. Envie este endereço às suas clientes.',
  desconhecida: 'Não foi possível verificar agora se a página está recebendo reservas.',
  semEndereco: 'Não foi possível carregar o endereço da página. Recarregue para tentar de novo.',
});

export const TEXTOS_COPIAR = Object.freeze({
  botao: 'Copiar link',
  sucesso: 'Link copiado.',
  falha: 'Não foi possível copiar. Selecione o endereço e copie.',
});

export const TEXTOS_OPCIONAIS = Object.freeze({
  titulo: 'Quando puder',
  apoio: 'Passos opcionais: a página já funciona sem eles.',
  perfil: { rotulo: 'Completar o perfil', apoio: (campos: string) => `Falta: ${campos}.` },
  funcionamento: {
    rotulo: 'Informar o horário de funcionamento',
    apoio: 'Aparece na página e limita os horários oferecidos.',
  },
  fotos: { rotulo: 'Adicionar fotos', apoio: 'A página ainda não tem fotos.' },
});

export const CAMPOS_DO_PERFIL: Readonly<Record<CampoDoPerfil, string>> = {
  descricao: 'descrição',
  endereco: 'endereço',
  contato: 'telefone ou WhatsApp',
};
