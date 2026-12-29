import { Alert } from '@/components/ui/Alert';
import { LinkBotao } from '@/components/ui/LinkBotao';
import { ROTAS } from '@/config/navegacao';

import { CopiarLink } from './CopiarLink';
import estilosDaPagina from './Configuracoes.module.css';
import estilos from './Divulgacao.module.css';

const ID_LINK = 'config-link';

export type BlocoDivulgacaoProps = {
  /** Link completo da página pública. */
  url: string;
  /** SVG do servidor (`gerarQrSvg`). */
  qrSvg: string;
  disponivel: boolean;
  hrefPng: string;
  hrefSvg: string;
};

/** Link e QR code para divulgar a página do salão (D-052 RN-22..RN-26). Funciona sem JavaScript, menos o copiar. */
export function BlocoDivulgacao({ url, qrSvg, disponivel, hrefPng, hrefSvg }: BlocoDivulgacaoProps) {
  const barra = url.lastIndexOf('/') + 1;
  return (
    <>
      {disponivel ? null : (
        <div className={estilos.aviso}>
          <Alert variante="aviso" titulo="sua página não está aceitando reservas">
            Ela abre e mostra o perfil do salão, mas não recebe reservas pela internet no momento. Confira a{' '}
            <a href={ROTAS.assinatura}>assinatura</a> e se há um <a href={ROTAS.servicos}>serviço ativo com profissional</a>.
          </Alert>
        </div>
      )}
      <div className={estilos.bloco}>
        <p className={estilos.rotulo}>Link da sua página</p>
        <a id={ID_LINK} href={url} className={estilos.link}>
          {url.slice(0, barra)}
          <wbr />
          {url.slice(barra)}
        </a>
        <CopiarLink key={url} url={url} idDoLink={ID_LINK} />
        <div className={estilos.qr}>
          <h3>QR code</h3>
          <div className={estilos.imagem} dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <p>Abre o mesmo link. Use no balcão, no espelho ou no cartão de visita.</p>
          <div className={estilos.downloads}>
            <LinkBotao href={hrefPng} download>
              Baixar PNG <span className="visualmente-oculto">do QR code</span>
            </LinkBotao>
            <LinkBotao href={hrefSvg} download>
              Baixar SVG <span className="visualmente-oculto">do QR code</span>
            </LinkBotao>
          </div>
          <p className={estilosDaPagina.ajuda}>PNG para redes sociais e impressão simples. SVG para gráfica, em qualquer tamanho.</p>
          <p className={estilosDaPagina.ajuda}>
            Se você trocar o endereço, o QR code já impresso continua funcionando: o endereço antigo leva ao novo.
          </p>
        </div>
      </div>
    </>
  );
}
