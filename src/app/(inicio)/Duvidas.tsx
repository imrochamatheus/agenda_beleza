import { DIAS_TESTE } from '@/config/plano';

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
    pergunta: 'Como meus clientes marcam?',
    resposta:
      'Pelo endereço da sua página. A pessoa escolhe o serviço, o dia e o horário, deixa os dados de contato e pronto.',
  },
  {
    pergunta: 'Posso testar antes de pagar?',
    resposta: `Sim. Os primeiros ${DIAS_TESTE} dias são grátis e começam quando você informa um meio de pagamento. Se cancelar antes do fim, não há cobrança.`,
  },
  {
    pergunta: 'O preço muda com o tamanho da equipe?',
    resposta: 'Não. O valor do plano é o mesmo, com quantas pessoas você tiver.',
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
    pergunta: 'Minha equipe também pode acessar?',
    resposta:
      'Pode. Se você quiser, convide cada profissional por e-mail. Se preferir, só você cuida de tudo.',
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
