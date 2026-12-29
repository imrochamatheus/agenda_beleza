import { DIAS_TESTE, PRECO_MENSAL_CENTAVOS } from '@/config/plano';
import { formatarMoeda } from '@/lib/format';

import estilos from './inicio.module.css';
import arquivoDoMascote from './plim-atendendo.svg';

// O Next entrega { src, width, height }. Sem o next-env.d.ts (não versionado, ausente na CI), o tipo de
// `*.svg` vem do Vite e é string: por isso a conversão explícita.
const mascote = arquivoDoMascote as unknown as { src: string; width: number; height: number };

const DUVIDAS = [
  {
    pergunta: 'Preciso instalar alguma coisa?',
    resposta: 'Não. Você e quem marca usam o navegador do celular ou do computador.',
  },
  {
    pergunta: 'Quem marca precisa criar conta?',
    resposta: 'Não. A pessoa escolhe o horário, informa nome e celular e aceita os termos.',
  },
  {
    pergunta: 'Posso testar antes de pagar?',
    resposta: `Sim, por ${DIAS_TESTE} dias. O teste começa quando você informa um meio de pagamento. Se cancelar antes do fim, não há cobrança.`,
  },
  {
    pergunta: 'O preço muda com o tamanho da equipe?',
    resposta: `Não. São ${formatarMoeda(PRECO_MENSAL_CENTAVOS)} por mês, com quantas pessoas você tiver.`,
  },
  {
    pergunta: 'E quem prefere ligar ou aparecer na hora?',
    resposta: 'Você ou alguém da equipe marca direto na agenda. O horário some da sua página também.',
  },
  {
    pergunta: 'Posso escolher com quanta antecedência aceito reservas?',
    resposta:
      'Sim. Você define a antecedência mínima, até quantos dias à frente dá para marcar e o intervalo entre atendimentos.',
  },
  {
    pergunta: 'E se a pessoa precisar remarcar?',
    resposta:
      'Ela fala com você, e a equipe muda o horário na agenda. Quem autorizou recebe a mudança por WhatsApp.',
  },
  {
    pergunta: 'Posso cancelar a assinatura?',
    resposta: 'Sim, na tela de assinatura do painel. O acesso continua até o fim do período já pago.',
  },
];

/** Dúvidas frequentes em `<details>` nativos: sem JavaScript e sem `name` (várias podem ficar abertas). */
export function Duvidas() {
  return (
    <section
      id="duvidas"
      aria-labelledby="titulo-duvidas"
      className={`${estilos.faixa} ${estilos.secao} ${estilos.noTopo} ${estilos.faixaClara}`}
    >
      <div className={estilos.tituloComMascote}>
        <h2 id="titulo-duvidas">Dúvidas frequentes</h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático; next/image é componente cliente e não otimiza SVG */}
        <img src={mascote.src} width={mascote.width} height={mascote.height} alt="" loading="lazy" className={estilos.mascote} />
      </div>
      <div className={estilos.duvidas}>
        {DUVIDAS.map((d) => (
          <details key={d.pergunta}>
            <summary>{d.pergunta}</summary>
            <p>{d.resposta}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
