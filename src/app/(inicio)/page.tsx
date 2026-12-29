import type { Metadata } from 'next';

import { ROTAS } from '@/config/navegacao';
import { DIAS_TESTE, PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import { formatarMoeda } from '@/lib/format';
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

const ROTEIRO = [
  { hora: '09:00', servico: 'Corte', detalhe: 'com Davi, 45 min' },
  { hora: '10:00', servico: 'Unhas', detalhe: 'com Nina, 1 h' },
  { hora: '11:00', servico: 'Escova', detalhe: 'com Ana, 1 h' },
];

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
    texto: 'Precisou atender fora da jornada? A equipe marca, sem passar por cima de outro atendimento.',
    bloco: 'Lara, unhas',
    periodo: '18:00 às 19:00',
    classe: estilos.amostraEncaixe,
  },
];

// Os modelos de docs/whatsapp-templates.md preenchidos (conferido em page.test.tsx).
const MENSAGENS = [
  {
    evento: 'Marcou',
    texto: `${siteConfig.confirmacao} Seu horário no Espaço Lume está confirmado para 12/01/2027: 10:00 Barba com Davi. Até lá!`,
  },
  {
    evento: 'Remarcou',
    texto: 'Olá! Seu horário no Espaço Lume foi remarcado: Barba com Davi, agora em 12/01/2027 às 15:00.',
  },
  {
    evento: 'Cancelou',
    texto: 'Olá! Seu horário no Espaço Lume foi cancelado: Barba, que seria em 12/01/2027 às 15:00.',
  },
];

/**
 * Página inicial (D-053): estática, só servidor, HTML e CSS. O que muda com a marca fica em um lugar
 * por assunto: textos em `src/lib/site.ts`, cores em `--cor-inicio-*`, fonte em `fonte.ts`, desenho da marca em `src/lib/marca.ts`.
 */
export default function Home() {
  const preco = formatarMoeda(PRECO_MENSAL_CENTAVOS);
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
              Agenda online para salão, barbearia e studio. Cada cliente marca pelo celular e o horário aparece na
              sua tela, sem choque com outro.
            </p>
            <a href={ROTAS.cadastro} className={estilos.botao}>
              Criar minha conta
            </a>
            <p>
              {preco} por mês, com {DIAS_TESTE} dias de teste. O teste pede um meio de pagamento.
            </p>
          </div>
          <AgendaDeExemplo />
        </section>

        <section
          aria-labelledby="titulo-cliente"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.invertida} ${estilos.faixaClara}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-cliente">Quem marca não precisa criar conta</h2>
            <p className={estilos.lead}>
              Você divulga um endereço só seu. A pessoa abre no celular e escolhe o serviço, com quem e a que horas.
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

        <section aria-labelledby="titulo-servicos" className={`${estilos.faixa} ${estilos.secao}`}>
          <div className={estilos.texto}>
            <h2 id="titulo-servicos">Vários serviços, cada um com a pessoa certa</h2>
            <p className={estilos.lead}>
              Corte, unhas e escova cabem na mesma reserva. Cada serviço tem seu horário e sua pessoa, tudo no mesmo
              dia.
            </p>
            <p>Você diz quem faz o quê. A página só oferece quem atende aquele serviço.</p>
          </div>
          <div>
            <p className={estilos.tituloIlustracao}>Sábado, 16 de janeiro</p>
            <ol className={estilos.roteiro}>
              {ROTEIRO.map((r) => (
                <li key={r.hora}>
                  <span className={estilos.horaDoRoteiro}>{r.hora}</span>
                  <div>
                    <strong>{r.servico}</strong>
                    <span>{r.detalhe}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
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
            <h2 id="titulo-equipe">A equipe inteira, cada pessoa na sua agenda</h2>
            <p className={estilos.lead}>
              Convide por e-mail. Cada profissional entra com o próprio acesso e cuida dos próprios horários. Você vê a
              agenda de todo mundo.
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
          aria-labelledby="titulo-whatsapp"
          className={`${estilos.faixa} ${estilos.secao} ${estilos.noTopo} ${estilos.faixaEscura}`}
        >
          <div className={estilos.texto}>
            <h2 id="titulo-whatsapp">Mudou o horário? Quem marcou fica sabendo.</h2>
            <p className={estilos.lead}>
              Mensagens automáticas de WhatsApp em três momentos, só para quem autorizou receber.
            </p>
          </div>
          <ol className={estilos.mensagens}>
            {MENSAGENS.map((m) => (
              <li key={m.evento}>
                <h3>{m.evento}</h3>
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
              <li>Cadastre serviços, equipe e horários.</li>
              <li>Informe um meio de pagamento para começar o teste.</li>
              <li>Divulgue o endereço da sua página.</li>
            </ol>
          </section>
          <section aria-labelledby="titulo-plano" className={estilos.texto}>
            <h2 id="titulo-plano">Um plano só</h2>
            <p className={estilos.preco}>
              {preco}
              <span>/mês</span>
            </p>
            <p className={estilos.lead}>Por salão, barbearia ou studio. Sem limite de profissionais.</p>
            <p>
              São {DIAS_TESTE} dias grátis, contados a partir do momento em que você informa o meio de pagamento. Se
              cancelar durante o teste, não há cobrança.
            </p>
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
