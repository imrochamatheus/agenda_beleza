import { Prisma } from '@/generated/prisma/client';
import type { ContextoEscopado } from '@/server/tenant/context';
import { exigirEscopo } from '@/server/tenant/context';
import { NaoEncontrado } from '@/server/tenant/erros';

import { COLUNAS_FUNCIONAMENTO, funcionamentoDaLinha } from './funcionamento';
import type { ColunasFuncionamento } from './funcionamento';
import { ondeServicoOfertavel } from './publico';
import type { FuncionamentoDTO } from './tipos';
import type { Executor } from './transacao';

// Leituras da tela inicial do painel (D-054 §2.1). SOMENTE LEITURA, uma instrução SQL por método, qualquer
// que seja o volume e também com resultado vazio (RN-26). O salao_id vem só do contexto. "Serviço ofertável"
// e o funcionamento vêm das fontes únicas (`ondeServicoOfertavel`, `COLUNAS_FUNCIONAMENTO`; RN-27).

export type FatosDoSalao = {
  funcionamento: FuncionamentoDTO;
  temDescricao: boolean;
  /** `salao_endereco_completo_chk`: o endereço tem 0 ou os 6 campos; o logradouro basta para saber. */
  temEndereco: boolean;
  /** Telefone ou WhatsApp. */
  temContato: boolean;
  temFoto: boolean;
  temServicoAtivo: boolean;
};

export interface RepoInicio {
  /** Fatos do cadastro do salão usados pelos passos. Sem linha → NaoEncontrado. */
  fatosDoSalao(ctx: ContextoEscopado): Promise<FatosDoSalao>;
  /** Ids dos profissionais ATIVOS vinculados a ao menos um serviço ofertável, por id. */
  executoresDeServicoOfertavel(ctx: ContextoEscopado): Promise<string[]>;
}

type LinhaFatos = ColunasFuncionamento & {
  tem_descricao: boolean;
  tem_endereco: boolean;
  tem_contato: boolean;
  tem_foto: boolean;
  tem_servico_ativo: boolean;
};

export function criarRepoInicio(db: Executor): RepoInicio {
  return {
    async fatosDoSalao(ctx) {
      const salaoId = exigirEscopo(ctx);
      const linhas = await db.$queryRaw<LinhaFatos[]>(Prisma.sql`
        SELECT ${COLUNAS_FUNCIONAMENTO},
               (s.descricao IS NOT NULL) AS tem_descricao,
               (s.endereco_logradouro IS NOT NULL) AS tem_endereco,
               (s.telefone_e164 IS NOT NULL OR s.whatsapp_e164 IS NOT NULL) AS tem_contato,
               EXISTS (SELECT 1 FROM salao_foto f WHERE f.salao_id = s.id) AS tem_foto,
               EXISTS (SELECT 1 FROM servico v WHERE v.salao_id = s.id AND v.ativo) AS tem_servico_ativo
          FROM salao s
         WHERE s.id = ${salaoId}::uuid`);
      const l = linhas[0];
      if (!l) {
        throw new NaoEncontrado();
      }
      return {
        funcionamento: funcionamentoDaLinha(l),
        temDescricao: l.tem_descricao,
        temEndereco: l.tem_endereco,
        temContato: l.tem_contato,
        temFoto: l.tem_foto,
        temServicoAtivo: l.tem_servico_ativo,
      };
    },

    async executoresDeServicoOfertavel(ctx) {
      const salaoId = exigirEscopo(ctx);
      // Só `id`, sem relação no `select`: cada relação viraria outra instrução (RN-26).
      const linhas = await db.profissional.findMany({
        where: { salaoId, ativo: true, servicos: { some: { servico: ondeServicoOfertavel(salaoId) } } },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      return linhas.map((l) => l.id);
    },
  };
}
