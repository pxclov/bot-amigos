import test from 'node:test';
import assert from 'node:assert/strict';
import { AuditLogEvent } from 'discord.js';
import { readConfig } from '../src/config.js';
import { createHandlers } from '../src/events.js';

const guild = { id: '123456789012345678' };
const config = { guildId: guild.id, memberRoleId: '223456789012345678' };
const NOW = Date.parse('2026-12-03T12:00:00Z');
function setup(send) {
  const logs = [];
  const categories = [];
  const errors = [];
  const handlers = createHandlers({ config, sendLog: send ?? (async (data, category) => { logs.push(data); categories.push(category); }),
    reportError: (...args) => errors.push(args), now: () => NOW });
  return { ...handlers, logs, categories, errors };
}
function member(extra = {}) {
  const cache = new Set();
  return { id: '323456789012345678', user: { tag: 'amigo' }, guild, pending: false,
    roles: { cache, add: async id => cache.add(id) }, ...extra };
}
function voice(extra = {}) {
  return { id: '323456789012345678', guild, member: member(), channelId: 'call1',
    selfMute: false, selfDeaf: false, serverMute: false, serverDeaf: false, ...extra };
}
function audit(action, extra = {}) {
  return { id: 'audit1', action, targetId: '323456789012345678', executorId: '423456789012345678',
    reason: 'Teste', changes: [], ...extra };
}

test('configuração exige token e IDs numéricos válidos', () => {
  assert.throws(() => readConfig({}), /DISCORD_TOKEN/);
  const env = { DISCORD_TOKEN: 'token', GUILD_ID: guild.id, MEMBER_ROLE_ID: config.memberRoleId, LOG_CHANNEL_ID: '523456789012345678' };
  assert.equal(readConfig(env).guildId, guild.id);
  assert.throws(() => readConfig({ ...env, GUILD_ID: 'servidor' }), /GUILD_ID/);
});

test('configuração resolve quatro canais distintos sem precisar do canal padrão', () => {
  const env = { DISCORD_TOKEN: 'token', GUILD_ID: guild.id, MEMBER_ROLE_ID: config.memberRoleId,
    LOG_ENTRY_CHANNEL_ID: '1577923136035356702', LOG_EXIT_CHANNEL_ID: '1577923187981946961',
    LOG_VOICE_CHANNEL_ID: '1577923278193041408', LOG_MODERATION_CHANNEL_ID: '1577923321138384937' };
  assert.deepEqual(readConfig(env).logChannelIds, {
    entry: env.LOG_ENTRY_CHANNEL_ID, exit: env.LOG_EXIT_CHANNEL_ID,
    voice: env.LOG_VOICE_CHANNEL_ID, moderation: env.LOG_MODERATION_CHANNEL_ID,
  });
  assert.throws(() => readConfig({ ...env, LOG_VOICE_CHANNEL_ID: '' }), /LOG_VOICE_CHANNEL_ID/);
  assert.throws(() => readConfig({ ...env, LOG_EXIT_CHANNEL_ID: 'inválido' }), /LOG_EXIT_CHANNEL_ID/);
});

test('canal padrão mantém compatibilidade e canais específicos têm prioridade', () => {
  const env = { DISCORD_TOKEN: 'token', GUILD_ID: guild.id, MEMBER_ROLE_ID: config.memberRoleId,
    LOG_CHANNEL_ID: '523456789012345678', LOG_ENTRY_CHANNEL_ID: '1577923136035356702' };
  assert.deepEqual(readConfig(env).logChannelIds, {
    entry: env.LOG_ENTRY_CHANNEL_ID, exit: env.LOG_CHANNEL_ID,
    voice: env.LOG_CHANNEL_ID, moderation: env.LOG_CHANNEL_ID,
  });
});

test('encaminha entrada, saída, calls, mute e punições para suas categorias', async () => {
  const h = setup();
  await h.memberAdd(member());
  await h.memberRemove(member());
  await h.voiceUpdate(voice({ channelId: null }), voice());
  await h.voiceUpdate(voice(), voice({ channelId: 'call2' }));
  await h.voiceUpdate(voice(), voice({ channelId: null }));
  await h.voiceUpdate(voice(), voice({ selfMute: true }));
  await h.auditEntry(audit(AuditLogEvent.MemberBanAdd, { id: 'ban' }), guild);
  await h.auditEntry(audit(AuditLogEvent.MemberBanRemove, { id: 'unban' }), guild);
  await h.auditEntry(audit(AuditLogEvent.MemberKick, { id: 'kick' }), guild);
  await h.auditEntry(audit(AuditLogEvent.MemberUpdate, { id: 'timeout', changes: [
    { key: 'communication_disabled_until', new: new Date(NOW + 60_000).toISOString() },
  ] }), guild);
  assert.deepEqual(h.categories, ['entry', 'exit', 'voice', 'voice', 'voice', 'voice',
    'moderation', 'moderation', 'moderation', 'moderation']);
});

test('entrada atribui cargo, registra membro e ignora outros servidores', async () => {
  const h = setup();
  const m = member();
  await h.memberAdd(m);
  assert.ok(m.roles.cache.has(config.memberRoleId));
  assert.equal(h.logs[0].title, 'Membro entrou no servidor');
  const other = member({ guild: { id: 'outro' } });
  await h.memberAdd(other);
  assert.equal(other.roles.cache.size, 0);
  assert.equal(h.logs.length, 1);
});

test('aguarda triagem e não reatribui cargo em atualização comum', async () => {
  const h = setup();
  const m = member({ pending: true });
  await h.memberAdd(m);
  assert.equal(m.roles.cache.size, 0);
  await h.memberUpdate(m, { ...m, pending: false });
  assert.ok(m.roles.cache.has(config.memberRoleId));
  m.roles.cache.clear();
  await h.memberUpdate({ ...m, pending: false }, { ...m, pending: false });
  assert.equal(m.roles.cache.size, 0);
});

test('falha no cargo gera erro visível e ainda registra entrada', async () => {
  const h = setup();
  await h.memberAdd(member({ roles: { cache: new Set(), add: async () => { throw new Error('Sem permissão'); } } }));
  assert.equal(h.errors.length, 1);
  assert.deepEqual(h.logs.map(log => log.title), ['Falha ao atribuir cargo', 'Membro entrou no servidor']);
  assert.deepEqual(h.categories, ['entry', 'entry']);
});

test('falha no envio de logs não impede o cargo automático', async () => {
  const h = setup(async () => { throw new Error('Canal indisponível'); });
  const m = member();
  await assert.rejects(h.memberAdd(m), /Canal indisponível/);
  assert.ok(m.roles.cache.has(config.memberRoleId));
});

test('saída não inventa causa ou responsável', async () => {
  const h = setup();
  await h.memberRemove(member());
  assert.equal(h.logs[0].title, 'Membro saiu do servidor');
  assert.equal(h.logs[0].fields.some(f => f.name === 'Responsável'), false);
});

test('entrada, troca e saída de call não geram falsos mutes', async () => {
  const h = setup();
  await h.voiceUpdate(voice({ channelId: null }), voice({ selfMute: true }));
  await h.voiceUpdate(voice(), voice({ channelId: 'call2' }));
  await h.voiceUpdate(voice({ selfMute: true }), voice({ channelId: null }));
  assert.deepEqual(h.logs.map(log => log.title), ['Entrou na call', 'Mudou de call', 'Saiu da call']);
});

test('registra mute/desmute de microfone e ouvidos, próprio e de moderação', async () => {
  for (const key of ['selfMute', 'selfDeaf', 'serverMute', 'serverDeaf']) {
    const h = setup();
    await h.voiceUpdate(voice(), voice({ [key]: true }));
    await h.voiceUpdate(voice({ [key]: true }), voice());
    assert.equal(h.logs.length, 2, key);
    assert.notEqual(h.logs[0].fields[2].value, h.logs[1].fields[2].value);
  }
  const h = setup();
  await h.voiceUpdate(voice(), voice());
  assert.equal(h.logs.length, 0);
});

test('ban, desban e expulsão incluem o responsável exato e deduplicam', async () => {
  const h = setup();
  for (const [action, title] of [[AuditLogEvent.MemberKick, 'Membro expulso'],
    [AuditLogEvent.MemberBanAdd, 'Membro banido'], [AuditLogEvent.MemberBanRemove, 'Banimento removido']]) {
    const entry = audit(action, { id: String(action) });
    await h.auditEntry(entry, guild);
    await h.auditEntry(entry, guild);
    assert.equal(h.logs.at(-1).title, title);
    assert.match(h.logs.at(-1).fields[1].value, /423456789012345678/);
  }
  assert.equal(h.logs.length, 3);
});

test('castigos aplicados, alterados e removidos sem duplicar atualizações de cargos', async () => {
  const h = setup();
  const future = new Date(NOW + 60_000).toISOString();
  for (const [id, old, value] of [['1', null, future], ['2', future, new Date(NOW + 120_000).toISOString()], ['3', future, null]]) {
    await h.auditEntry(audit(AuditLogEvent.MemberUpdate, { id, changes: [{ key: 'communication_disabled_until', old, new: value }] }), guild);
  }
  await h.auditEntry(audit(AuditLogEvent.MemberUpdate, { id: '4', changes: [{ key: 'nick', new: 'teste' }] }), guild);
  assert.deepEqual(h.logs.map(log => log.title), ['Castigo aplicado', 'Castigo alterado', 'Castigo removido']);
  assert.match(h.logs[0].fields.at(-1).value, /<t:\d+:F>/);
});

test('eventos de voz e moderação de outro servidor são ignorados', async () => {
  const h = setup();
  await h.voiceUpdate(voice(), voice({ guild: { id: 'outro' }, selfMute: true }));
  await h.auditEntry(audit(AuditLogEvent.MemberKick), { id: 'outro' });
  assert.equal(h.logs.length, 0);
});

test('limita campos e aceita auditoria sem usuário ou motivo', async () => {
  const h = setup();
  await h.auditEntry(audit(AuditLogEvent.MemberBanAdd, { reason: 'a'.repeat(2000), executorId: null }), guild);
  assert.equal(h.logs[0].fields[2].value.length, 1024);
  assert.equal(h.logs[0].fields[1].value, 'Não informado pelo Discord');
});
