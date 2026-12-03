import { AuditLogEvent, escapeMarkdown } from 'discord.js';

const GREEN = 0x57f287;
const RED = 0xed4245;
const BLUE = 0x5865f2;
const YELLOW = 0xfee75c;
const field = (name, value) => ({ name, value: String(value).slice(0, 1024) });
const person = (id, user) => id
  ? `<@${id}>${user?.tag ? ` (${escapeMarkdown(user.tag)})` : ''}\nID: ${id}`
  : 'Não informado pelo Discord';
const channel = id => `<#${id}>`;

export function createHandlers({ config, sendLog, reportError, now = Date.now }) {
  const pendingRoles = new Set();
  const seenAuditEntries = new Map();
  const belongs = guild => guild?.id === config.guildId;
  const log = (category, title, color, fields) => sendLog({ title, color, fields }, category);

  async function assignRole(member) {
    if (member.roles.cache.has(config.memberRoleId)) return true;
    if (member.pending || pendingRoles.has(member.id)) return false;
    pendingRoles.add(member.id);
    try {
      await member.roles.add(config.memberRoleId, 'Cargo automático de novos membros');
      return true;
    } catch (error) {
      reportError('Não foi possível atribuir o cargo Membro', error);
      await log('entry', 'Falha ao atribuir cargo', RED, [
        field('Membro', person(member.id, member.user)),
        field('Verifique', 'A permissão Gerenciar Cargos e a posição do cargo do bot acima do cargo Membro.'),
      ]);
      return false;
    } finally {
      pendingRoles.delete(member.id);
    }
  }

  return {
    async memberAdd(member) {
      if (!belongs(member.guild)) return;
      // Uma falha no canal de logs não impede a atribuição do cargo.
      const assigned = await assignRole(member);
      await log('entry', 'Membro entrou no servidor', GREEN, [
        field('Membro', person(member.id, member.user)),
        field('Cargo', member.pending ? 'Aguardando aceitar as regras do servidor.' :
          assigned ? `<@&${config.memberRoleId}>` : 'Cargo não atribuído neste evento; confira eventuais erros acima.'),
      ]);
    },

    async memberUpdate(oldMember, newMember) {
      if (!belongs(newMember.guild)) return;
      if (oldMember.pending === true && newMember.pending === false) await assignRole(newMember);
    },

    async memberRemove(member) {
      if (!belongs(member.guild)) return;
      await log('exit', 'Membro saiu do servidor', RED, [
        field('Membro', person(member.id, member.user)),
        field('Observação', 'Saídas por banimento ou expulsão também geram um registro de moderação separado.'),
      ]);
    },

    async voiceUpdate(oldState, newState) {
      if (!belongs(newState.guild)) return;
      const fields = [field('Membro', person(newState.id, newState.member?.user))];
      if (oldState.channelId !== newState.channelId) {
        const title = !oldState.channelId ? 'Entrou na call' : !newState.channelId ? 'Saiu da call' : 'Mudou de call';
        await log('voice', title, BLUE, [
          ...fields,
          ...(oldState.channelId ? [field('Canal anterior', channel(oldState.channelId))] : []),
          ...(newState.channelId ? [field('Canal atual', channel(newState.channelId))] : []),
        ]);
      }
      // Entrar/sair da call também inicializa/limpa os estados; isso não é uma ação de mute.
      if (!oldState.channelId || !newState.channelId) return;
      const changes = [];
      for (const [key, enabled, disabled] of [
        ['selfMute', 'Desativou o próprio microfone', 'Ativou o próprio microfone'],
        ['selfDeaf', 'Desativou o próprio áudio (ouvidos)', 'Ativou o próprio áudio (ouvidos)'],
        ['serverMute', 'Microfone silenciado pela moderação', 'Silenciamento de microfone removido pela moderação'],
        ['serverDeaf', 'Áudio (ouvidos) desativado pela moderação', 'Áudio (ouvidos) reativado pela moderação'],
      ]) {
        if (typeof oldState[key] === 'boolean' && typeof newState[key] === 'boolean' && oldState[key] !== newState[key]) {
          changes.push(newState[key] ? enabled : disabled);
        }
      }
      if (changes.length) await log('voice', 'Alteração de voz na call', YELLOW, [
        ...fields, field('Canal', channel(newState.channelId)), field('Alterações', changes.join('\n')),
      ]);
    },

    async auditEntry(entry, guild) {
      if (!belongs(guild)) return;
      // O evento de auditoria fornece o alvo e o responsável exatos, sem adivinhar pela última ação.
      const time = now();
      for (const [id, expires] of seenAuditEntries) if (expires <= time) seenAuditEntries.delete(id);
      if (seenAuditEntries.has(entry.id)) return;
      const fields = [
        field('Membro', person(entry.targetId, entry.target)),
        field('Responsável', person(entry.executorId, entry.executor)),
        field('Motivo', entry.reason ? escapeMarkdown(entry.reason) : 'Não informado'),
      ];
      let title;
      if (entry.action === AuditLogEvent.MemberKick) title = 'Membro expulso';
      if (entry.action === AuditLogEvent.MemberBanAdd) title = 'Membro banido';
      if (entry.action === AuditLogEvent.MemberBanRemove) title = 'Banimento removido';
      if (entry.action === AuditLogEvent.MemberUpdate) {
        const change = entry.changes?.find(item => item.key === 'communication_disabled_until');
        if (!change) return;
        const until = Date.parse(change.new ?? '');
        const previous = Date.parse(change.old ?? '');
        if (Number.isFinite(until) && until > time) {
          title = Number.isFinite(previous) && previous > time ? 'Castigo alterado' : 'Castigo aplicado';
          fields.push(field('Fim do castigo', `<t:${Math.floor(until / 1000)}:F> (<t:${Math.floor(until / 1000)}:R>)`));
        } else {
          title = 'Castigo removido';
        }
      }
      if (!title) return;
      seenAuditEntries.set(entry.id, time + 300_000);
      try {
        await log('moderation', title, YELLOW, fields);
      } catch (error) {
        seenAuditEntries.delete(entry.id);
        throw error;
      }
    },
  };
}
