import { AuditLogEvent, escapeMarkdown } from 'discord.js';
import { codigo, dataComTempoRelativo } from './logs-visual.js';

const VERDE = 0x57f287;
const VERMELHO = 0xed4245;
const AZUL = 0x5865f2;
const AMARELO = 0xfee75c;
const campo = (nome, valor) => ({ name: nome, value: String(valor).slice(0, 1024) });
const identificacao = ({ id, user }) => [
  ...(user?.tag ? [campo('Tag', codigo(user.tag))] : []),
  campo('ID', codigo(id)),
  ...(user?.createdTimestamp ? [campo('Conta criada em', dataComTempoRelativo(user.createdTimestamp))] : []),
];
const totalMembros = servidor => Number.isInteger(servidor.memberCount)
  ? [campo('Total de membros', codigo(servidor.memberCount))] : [];
const canal = id => `<#${id}>`;
const duracao = segundos => {
  for (const [tamanho, singular, plural] of [[86400, 'dia', 'dias'], [3600, 'hora', 'horas'], [60, 'minuto', 'minutos']]) {
    if (segundos >= tamanho && segundos % tamanho === 0) {
      const total = segundos / tamanho;
      return `${total} ${total === 1 ? singular : plural}`;
    }
  }
  return `${segundos} segundos`;
};

export function criarManipuladores({ configuracao, enviarLog, registrarErro, agora = Date.now }) {
  const cargosPendentes = new Set();
  const registrosAuditoriaProcessados = new Map();
  const pertenceAoServidor = servidor => servidor?.id === configuracao.idServidor;
  const registrarLog = (categoria, titulo, cor, pessoas, campos) => enviarLog({ title: titulo, color: cor, ...pessoas, fields: campos }, categoria);

  async function atribuirCargo(membro) {
    if (!configuracao.idCargoMembro) return false;
    if (membro.roles.cache.has(configuracao.idCargoMembro)) return true;
    if (membro.pending || cargosPendentes.has(membro.id)) return false;
    cargosPendentes.add(membro.id);
    try {
      await membro.roles.add(configuracao.idCargoMembro, 'Cargo automático de novos membros');
      return true;
    } catch (erro) {
      registrarErro('Não foi possível atribuir o cargo Membro', erro);
      await registrarLog('entrada', 'Falha ao atribuir cargo', VERMELHO, { usuario: { id: membro.id, user: membro.user } }, [
        campo('Verifique', 'A permissão Gerenciar Cargos e a posição do cargo do bot acima do cargo Membro.'),
      ]);
      return false;
    } finally {
      cargosPendentes.delete(membro.id);
    }
  }

  return {
    async aoEntrarMembro(membro) {
      if (!pertenceAoServidor(membro.guild)) return;
      // Uma falha no canal de logs não impede a atribuição do cargo.
      const cargoAtribuido = await atribuirCargo(membro);
      await registrarLog('entrada', 'Membro entrou', VERDE, { usuario: { id: membro.id, user: membro.user } }, [
        ...identificacao(membro),
        ...totalMembros(membro.guild),
        ...(configuracao.idCargoMembro ? [campo('Cargo', membro.pending ? 'Aguardando aceitar as regras do servidor.' :
          cargoAtribuido ? `<@&${configuracao.idCargoMembro}>` : 'Cargo não atribuído neste evento; confira eventuais erros acima.')] : []),
      ]);
    },

    async aoAtualizarMembro(membroAnterior, membroAtual) {
      if (!pertenceAoServidor(membroAtual.guild)) return;
      if (membroAnterior.pending === true && membroAtual.pending === false) await atribuirCargo(membroAtual);
    },

    async aoSairMembro(membro) {
      if (!pertenceAoServidor(membro.guild)) return;
      await registrarLog('saida', 'Membro saiu', VERMELHO, { usuario: { id: membro.id, user: membro.user } }, [
        ...identificacao(membro),
        ...(membro.joinedTimestamp ? [campo('Entrou no servidor em', dataComTempoRelativo(membro.joinedTimestamp))] : []),
        ...totalMembros(membro.guild),
        campo('Observação', 'Saídas por banimento ou expulsão também geram um registro de moderação separado.'),
      ]);
    },

    async aoAtualizarVoz(estadoAnterior, estadoAtual) {
      if (!pertenceAoServidor(estadoAtual.guild)) return;
      const pessoas = { usuario: { id: estadoAtual.id, user: estadoAtual.member?.user } };
      if (estadoAnterior.channelId !== estadoAtual.channelId) {
        // Cada destino é independente: uma falha na saída não impede o log de entrada.
        if (estadoAnterior.channelId) {
          await registrarLog('saidaCall', 'Saiu da call', AZUL, pessoas, [
            campo('Canal anterior', canal(estadoAnterior.channelId)),
            ...(estadoAtual.channelId ? [campo('Mudou para', canal(estadoAtual.channelId))] : []),
          ]).catch(erro => registrarErro('Falha no log de saída de call', erro));
        }
        if (estadoAtual.channelId) {
          await registrarLog('entradaCall', 'Entrou na call', AZUL, pessoas, [
            campo('Canal atual', canal(estadoAtual.channelId)),
            ...(estadoAnterior.channelId ? [campo('Veio de', canal(estadoAnterior.channelId))] : []),
          ]).catch(erro => registrarErro('Falha no log de entrada de call', erro));
        }
      }
      // Entrar/sair da call também inicializa/limpa os estados; isso não é uma ação de mute.
      if (!estadoAnterior.channelId || !estadoAtual.channelId) return;
      const alteracoes = [];
      for (const [chave, ativado, desativado] of [
        ['selfMute', 'Desativou o próprio microfone', 'Ativou o próprio microfone'],
        ['selfDeaf', 'Desativou o próprio áudio (ouvidos)', 'Ativou o próprio áudio (ouvidos)'],
        ['serverMute', 'Microfone silenciado pela moderação', 'Silenciamento de microfone removido pela moderação'],
        ['serverDeaf', 'Áudio (ouvidos) desativado pela moderação', 'Áudio (ouvidos) reativado pela moderação'],
      ]) {
        if (typeof estadoAnterior[chave] === 'boolean' && typeof estadoAtual[chave] === 'boolean' && estadoAnterior[chave] !== estadoAtual[chave]) {
          alteracoes.push(estadoAtual[chave] ? ativado : desativado);
        }
      }
      if (alteracoes.length) await registrarLog('voz', 'Alteração de voz na call', AMARELO, pessoas, [
        campo('Canal', canal(estadoAtual.channelId)), campo('Alterações', alteracoes.join('; ')),
      ]);
    },

    async aoCriarConvite(convite) {
      if (!pertenceAoServidor(convite.guild)) return;
      await registrarLog('convite', 'Convite criado', VERDE, {
        convite: `discord.gg/${convite.code}`,
        responsavel: { id: convite.inviterId, user: convite.inviter },
      }, [
        campo('Canal', canal(convite.channelId)),
        campo('Usos máximos', codigo(convite.maxUses || 'Ilimitado')),
        campo('Duração', codigo(convite.maxAge ? duracao(convite.maxAge) : 'Permanente')),
        campo('Membro temporário', codigo(convite.temporary ? 'Sim' : 'Não')),
        campo('Expira', convite.expiresTimestamp ? `<t:${Math.floor(convite.expiresTimestamp / 1000)}:R>` : codigo('Nunca')),
      ]);
    },

    async aoCriarRegistroAuditoria(registro, servidor) {
      if (!pertenceAoServidor(servidor)) return;
      // O evento de auditoria fornece o alvo e o responsável exatos, sem adivinhar pela última ação.
      const instante = agora();
      for (const [id, expiraEm] of registrosAuditoriaProcessados) if (expiraEm <= instante) registrosAuditoriaProcessados.delete(id);
      if (registrosAuditoriaProcessados.has(registro.id)) return;
      const pessoas = {
        usuario: { id: registro.targetId, user: registro.target },
        responsavel: { id: registro.executorId, user: registro.executor },
      };
      const campos = [
        campo('Motivo', registro.reason ? escapeMarkdown(registro.reason) : 'Não informado'),
      ];
      let titulo;
      if (registro.action === AuditLogEvent.MemberKick) titulo = 'Membro expulso';
      if (registro.action === AuditLogEvent.MemberBanAdd) titulo = 'Membro banido';
      if (registro.action === AuditLogEvent.MemberBanRemove) titulo = 'Banimento removido';
      if (registro.action === AuditLogEvent.MemberUpdate) {
        const alteracao = registro.changes?.find(item => item.key === 'communication_disabled_until');
        if (!alteracao) return;
        const fimCastigo = Date.parse(alteracao.new ?? '');
        const fimAnterior = Date.parse(alteracao.old ?? '');
        if (Number.isFinite(fimCastigo) && fimCastigo > instante) {
          titulo = Number.isFinite(fimAnterior) && fimAnterior > instante ? 'Castigo alterado' : 'Castigo aplicado';
          campos.push(campo('Fim do castigo', dataComTempoRelativo(fimCastigo)));
        } else {
          titulo = 'Castigo removido';
        }
      }
      if (!titulo) return;
      registrosAuditoriaProcessados.set(registro.id, instante + 300_000);
      try {
        await registrarLog('moderacao', titulo, AMARELO, pessoas, campos);
      } catch (erro) {
        registrosAuditoriaProcessados.delete(registro.id);
        throw erro;
      }
    },
  };
}
