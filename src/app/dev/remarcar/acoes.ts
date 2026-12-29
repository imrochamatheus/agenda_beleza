'use server';

import { lerFormulario } from '@/app/(publico)/[slug]/remarcar/[token]/formulario';
import type { EstadoRemarcacao } from '@/app/(publico)/[slug]/remarcar/[token]/formulario';
import { vitrineHabilitada } from '@/server/env';
import { lerPedidoDoEnvio } from '@/server/remarcacao-publica/passos';

import { demonstrarEnvio } from './demonstracao';

// Ação de /dev/remarcar (D-058): só validação pura; sem banco. Desligada a vitrine, não processa.
export async function demonstrarRemarcacaoAcao(anterior: EstadoRemarcacao, formData: FormData): Promise<EstadoRemarcacao> {
  if (!vitrineHabilitada(process.env)) return anterior;
  return demonstrarEnvio(lerPedidoDoEnvio(lerFormulario(formData).params), new Date());
}
