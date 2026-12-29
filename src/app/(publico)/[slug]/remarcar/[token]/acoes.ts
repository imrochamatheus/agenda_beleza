'use server';

import { headers } from 'next/headers';

import { configDaProtecao } from '@/server/protecao/config';
import { extrairIp } from '@/server/protecao/ip';
import { enviarRemarcacao } from '@/server/remarcacao-publica/servico';

import { lerFormulario } from './formulario';
import type { EstadoRemarcacao } from './formulario';

// Casca Next do envio (D-058): converte o FormData e devolve a tela seguinte. Sem redirect: o estado da ação
// traz o resultado, também sem JavaScript.
export async function remarcarAcao(_anterior: EstadoRemarcacao, formData: FormData): Promise<EstadoRemarcacao> {
  const ip = extrairIp(await headers(), configDaProtecao().proxyHops);
  return enviarRemarcacao({ ...lerFormulario(formData), ip }, new Date());
}
