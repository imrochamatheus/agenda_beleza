'use client';

import { useState, useSyncExternalStore } from 'react';

import { Button } from '@/components/ui/Button';

import estilos from './Inicio.module.css';
import { TEXTOS_COPIAR } from './textos';

const semAssinatura = () => () => {};

/**
 * "Copiar link" (D-054 §4.3), o único componente cliente da tela. O HTML do servidor tem só a região viva
 * vazia, com a altura do botão reservada: sem JavaScript não há botão inerte e, ao hidratar, nada se desloca.
 * API ausente ou recusada é falha anunciada; o foco permanece no botão.
 */
export function CopiarLink({ endereco }: { endereco: string }) {
  const hidratado = useSyncExternalStore(semAssinatura, () => true, () => false);
  const [resultado, setResultado] = useState<'sucesso' | 'falha' | null>(null);

  async function copiar() {
    // Esvazia antes: repetir a ação volta a anunciar o mesmo texto.
    setResultado(null);
    try {
      await navigator.clipboard.writeText(endereco);
      setResultado('sucesso');
    } catch {
      setResultado('falha');
    }
  }

  return (
    <div className={estilos.copia}>
      {hidratado ? (
        <Button variante="secundaria" onClick={copiar}>
          {TEXTOS_COPIAR.botao}
        </Button>
      ) : null}
      <p role="status" aria-live="polite" className={resultado === 'falha' ? estilos.copiaFalha : estilos.copiaSucesso}>
        {resultado === null ? '' : TEXTOS_COPIAR[resultado]}
      </p>
    </div>
  );
}
