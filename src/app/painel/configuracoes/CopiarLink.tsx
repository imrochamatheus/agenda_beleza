'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';

import estilos from './Divulgacao.module.css';

const COPIADO = 'Link copiado.';
const FALHA = 'Não foi possível copiar. Selecione o link acima e copie.';

/**
 * "Copiar link" (D-052 RN-22): anuncia o resultado por `role="status"` sem mover o foco. Sem JavaScript, a linha some
 * por CSS (`scripting: none`). Falha ou navegador sem a API (HTTP sem TLS): seleciona o texto do link.
 */
export function CopiarLink({ url, idDoLink }: { url: string; idDoLink: string }) {
  const [resultado, setResultado] = useState<'' | typeof COPIADO | typeof FALHA>('');

  async function copiar() {
    // Limpa antes de gravar: o segundo clique também é anunciado.
    setResultado('');
    try {
      await navigator.clipboard.writeText(url);
      setResultado(COPIADO);
    } catch {
      const link = document.getElementById(idDoLink);
      if (link) window.getSelection()?.selectAllChildren(link);
      setResultado(FALHA);
    }
  }

  return (
    <div className={estilos.copiar}>
      <Button onClick={copiar}>Copiar link</Button>
      <p role="status" className={resultado === FALHA ? estilos.falha : estilos.copiado}>
        {resultado}
      </p>
    </div>
  );
}
