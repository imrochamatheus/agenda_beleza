import type { Metadata } from 'next';

import { ROTAS } from '@/config/navegacao';
import { DIAS_TESTE, PRECO_MENSAL_CENTAVOS, PROMOCAO, promocaoVigente } from '@/config/plano';
import { formatarDataCivil, formatarMoeda } from '@/lib/format';
import { siteConfig } from '@/lib/site';

import { Duvidas } from './Duvidas';
import { fonteInicio } from './fonte';
import { AgendaDeExemplo, EscolhaDeExemplo } from './Ilustracoes';
import estilos from './inicio.module.css';
import { Marca } from './Marca';

export const metadata: Metadata = {
  title: siteConfig.nomeCompleto,
  description: siteConfig.inicio.descricao,
};

/** Renova a página a cada hora: a promoção sai sozinha no fim do prazo. */
export const revalidate = 3600;

const EQUIPE = [
  {
    titulo: 'Jornada',
    texto: 'Defina os dias, os horários e as pausas de cada pessoa.',
    bloco: 'Nina, quinta',
    periodo: '09:00 às 18:00',
    classe: '',
  },
  {
    titulo: 'Bloqueio',
    texto: 'Curso, folga ou imprevisto: o horário bloqueado some da sua página.',
    bloco: 'Curso',
    periodo: '14:00 às 15:30',
    classe: estilos.amostraBloqueio,
  },
  {
    titulo: 'Encaixe',
    texto: 'Precisou atender fora da jornada? Você marca, sem passar por cima de outro atendimento.',
    bloco: 'Lara, unhas',
    periodo: '18:00 às 19:00',
    classe: estilos.amostraEncaixe,
  },
];

// Exemplos: a confirmação aparece no site, o lembrete vai por WhatsApp e a avaliação, por e-mail.
const AVISOS = [
  {
    evento: 'Marcou',
    canal: 'no site',
    texto: `${siteConfig.confirmacao} Barba com Davi, terça, 12 de janeiro, às 10:00.`,
  },
  {
    evento: 'Lembrete',
    canal: 'por WhatsApp',
    texto:
      'Olá! Lembrete do seu horário no Espaço Lume: 12/01/2027, 10:00 Barba com Davi. Se precisar mudar algo, fale com o salão: [telefone] ou [link].',
  },
  {
    evento: 'Avaliação',
    canal: 'por e-mail',
    texto: 'Obrigado por ter vindo ao Espaço Lume. Conte como foi sua experiência: [link da avaliação]',
  },
];

/**
 * Página inicial (D-053): pré-renderizada, só servidor, HTML e CSS. O que muda com a marca fica em um lugar
 * por assunto: textos em `src/lib/site.ts`, cores em `--cor-inicio-*`, fonte em `fonte.ts`, desenho da marca em `src/lib/marca.ts`.
 */
export default function Home() {
  const promocao = promocaoVigente(new Date());
  const preco = formatarMoeda(promocao ? PROMOCAO.precoMensalCentavos : PRECO_MENSAL_CENTAVOS);
  const ultimoDia = formatarDataCivil(PROMOCAO.ultimoDia);
  return (
    <div className={`${fonteInicio.variable} ${estilos.pagina}`}>
      <a href="#conteudo" className={estilos.pular}>
        Pular para o conteúdo
      </a>

      <header className={`${estilos.faixa} ${estilos.cabecalho}`}>
        <Marca />
        <nav aria-label="Acesso" className={estilos.acesso}>
          <a href={ROTAS.entrar} className={estilos.entrar}>
            Entrar
          </a>
          <a href={ROTAS.cadastro} className={estilos.criarConta}>
            Criar conta
          </a>
        </nav>
      </header>

      <main id="conteudo" tabIndex={-1}>
        <section
          aria-labelledby="titulo-inicio"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.abertura}`}
        >
          <div className={estilos.texto}>
            <h1 id="titulo-inicio">{siteConfig.inicio.titulo}</h1>
            <p className={estilos.lead}>
              A agenda online que organiza os horários do seu salão, barbearia ou studio. Assim sobra mais tempo para
              o resto.
            </p>
            <a href={ROTAS.cadastro} className={estilos.botao}>
              Criar minha conta
            </a>
            <p>
              {DIAS_TESTE} dias grátis. Depois, {preco} por mês
              {promocao && ` durante ${PROMOCAO.meses} meses, para quem assinar até ${ultimoDia}`}.
            </p>
          </div>
          <AgendaDeExemplo />
        </section>

        <section
          aria-labelledby="titulo-cliente"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.invertida} ${estilos.faixaClara}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-cliente">A gente organiza. Você ganha tempo.</h2>
            <p className={estilos.lead}>
              Você divulga um endereço só seu. A pessoa escolhe o serviço e o horário pelo celular, e tudo aparece
              organizado na sua agenda.
            </p>
            <p>Na sua página também ficam:</p>
            <ul className={estilos.itensDaPagina}>
              <li>Perfil, fotos e horário de funcionamento</li>
              <li>Serviços com preço e duração</li>
              <li>Avaliações verificadas, só de quem teve o atendimento concluído</li>
            </ul>
          </div>
          <EscolhaDeExemplo />
        </section>

        <section
          aria-labelledby="titulo-choque"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.faixaPrincipal}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-choque">Dois toques no mesmo horário. Só um marca.</h2>
            <p className={estilos.lead}>
              Quem chega primeiro fica com a vaga. A outra pessoa vê o aviso na tela e escolhe de novo. Vale para a sua
              página e para a equipe.
            </p>
          </div>
          <div>
            <p className={estilos.tituloIlustracao}>Barba com Davi, 10:00</p>
            <ul className={estilos.pedidos}>
              <li className={estilos.pedidoMarcado}>
                <strong>Rafael</strong>
                <span>{siteConfig.confirmacao} Até terça, às 10:00.</span>
              </li>
              <li>
                <strong>Caio</strong>
                <span>Este horário não está mais disponível. Escolha outro horário.</span>
              </li>
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="titulo-equipe"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.noTopo} ${estilos.faixaClara}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-equipe">Você diz quem faz o quê</h2>
            <p className={estilos.lead}>
              A página só oferece quem atende aquele serviço. E você cuida da agenda da equipe inteira em um só lugar.
            </p>
          </div>
          <ul className={estilos.equipe}>
            {EQUIPE.map((e) => (
              <li key={e.titulo}>
                <div className={`${estilos.amostra} ${e.classe}`}>
                  <strong>{e.bloco}</strong>
                  <span>{e.periodo}</span>
                </div>
                <div>
                  <h3>{e.titulo}</h3>
                  <p>{e.texto}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="titulo-avisos"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.noTopo} ${estilos.faixaEscura}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-avisos">O aviso certo na hora certa, sem você digitar</h2>
            <p className={estilos.lead}>
              A confirmação aparece no site, o lembrete chega por WhatsApp e o pedido de avaliação vai por e-mail.
            </p>
            <p>Lembrete e avaliação, só para quem autorizou receber.</p>
          </div>
          <ol className={estilos.mensagens}>
            {AVISOS.map((m) => (
              <li key={m.evento}>
                <h3>
                  {m.evento} <span>{m.canal}</span>
                </h3>
                <p>{m.texto}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className={`${estilos.faixa} ${estilos.secao} ${estilos.duasSecoes} ${estilos.noTopo}`}>
          <section aria-labelledby="titulo-comecar" className={estilos.texto}>
            <h2 id="titulo-comecar">Como começar</h2>
            <ol className={estilos.passos}>
              <li>
                <span>
                  Crie sua conta e confirme o <span className={estilos.semQuebra}>e-mail</span>.
                </span>
              </li>
              <li>Informe um meio de pagamento e ganhe {DIAS_TESTE} dias grátis.</li>
              <li>Cadastre serviços, equipe e horários.</li>
              <li>Divulgue o endereço da sua página.</li>
            </ol>
          </section>
          <section aria-labelledby="titulo-plano" className={estilos.texto}>
            <h2 id="titulo-plano">{promocao ? 'Comece 2027 com o pé direito' : 'Um plano só'}</h2>
            {promocao && (
              <p>
                <strong>Promoção de inauguração</strong>
              </p>
            )}
            <p className={estilos.preco}>
              {preco}
              <span>/mês</span>
            </p>
            {promocao ? (
              <>
                <p className={estilos.lead}>
                  Durante {PROMOCAO.meses} meses, depois dos {DIAS_TESTE} dias grátis. Sem limite de profissionais.
                </p>
                <p>
                  Para quem assinar até {ultimoDia}. Depois dos {PROMOCAO.meses} meses, passa a{' '}
                  {formatarMoeda(PRECO_MENSAL_CENTAVOS)} por mês. Se cancelar durante os dias grátis, não há cobrança.
                </p>
              </>
            ) : (
              <>
                <p className={estilos.lead}>Por salão, barbearia ou studio. Sem limite de profissionais.</p>
                <p>
                  São {DIAS_TESTE} dias grátis, contados a partir do momento em que você informa o meio de pagamento.
                  Se cancelar durante o teste, não há cobrança.
                </p>
              </>
            )}
          </section>
        </div>

        <Duvidas />

        <section
          aria-labelledby="titulo-chamada"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.faixaPrincipal}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-chamada">Sua agenda pode abrir hoje.</h2>
          </div>
          <div className={estilos.texto}>
            <a href={ROTAS.cadastro} className={estilos.botao}>
              Criar minha conta
            </a>
            <p>
              Já tem conta?{' '}
              <a href={ROTAS.entrar} className={estilos.linkSublinhado}>
                Entrar
              </a>
            </p>
          </div>
        </section>
      </main>

      <footer className={`${estilos.faixa} ${estilos.rodape}`}>
        <Marca />
        <nav aria-label="Rodapé" className={estilos.linksDoRodape}>
          <a href="#duvidas" className={estilos.linkSublinhado}>
            Dúvidas
          </a>
          <a href={ROTAS.termos} className={estilos.linkSublinhado}>
            Termos de Uso
          </a>
          <a href={ROTAS.privacidade} className={estilos.linkSublinhado}>
            Política de Privacidade
          </a>
        </nav>
      </footer>
    </div>
  );
}
