import testar from 'node:test';
import verificar from 'node:assert/strict';
import { EmbedBuilder } from 'discord.js';
import { montarLog } from '../src/logs-visual.js';

const ID = '323456789012345678';
const usuario = { id: ID, user: { tag: 'amigo_1', displayAvatarURL: () => 'https://cdn.discordapp.com/avatar.png' } };
const servidor = { name: 'Servidor teste', iconURL: () => 'https://cdn.discordapp.com/icone.png' };

testar('log de entrada tem seções, avatar e rodapé do servidor', () => {
  const log = montarLog({ title: 'Membro entrou', color: 0x57f287, usuario,
    fields: [{ name: 'ID', value: `\`${ID}\`` }, { name: 'Total de membros', value: '`110`' }] }, 'entrada', servidor);
  verificar.equal(log.description, [
    '- 👤 **Usuário**:', `  - <@${ID}> \`amigo_1 (${ID})\``,
    '- 📋 **Detalhes**:', `  - **ID**: \`${ID}\``, '  - **Total de membros**: `110`',
  ].join('\n'));
  verificar.equal(log.title, '📥 Membro entrou');
  verificar.equal(log.thumbnail.url, 'https://cdn.discordapp.com/avatar.png');
  verificar.deepEqual(log.footer, { text: 'Servidor teste', icon_url: 'https://cdn.discordapp.com/icone.png' });
  verificar.equal('fields' in log || 'usuario' in log, false);
  verificar.doesNotThrow(() => new EmbedBuilder(log).setTimestamp().toJSON());
});

testar('responsável aparece em seção própria e dados ausentes não quebram o log', () => {
  const log = montarLog({ title: 'Membro banido', color: 1, usuario: { id: ID, user: null },
    responsavel: { id: null, user: null }, fields: [{ name: 'Motivo', value: 'linha 1\n- linha 2' }] },
  'moderacao', { name: 'Servidor teste', iconURL: () => null });
  verificar.match(log.description, new RegExp(`<@${ID}> \`${ID}\``));
  verificar.match(log.description, /⚔️ \*\*Responsável\*\*:\n {2}- Não informado pelo Discord/);
  verificar.match(log.description, /\*\*Motivo\*\*: linha 1 - linha 2\n/);
  verificar.equal(log.thumbnail, undefined);
  verificar.deepEqual(log.footer, { text: 'Servidor teste' });
  verificar.doesNotThrow(() => new EmbedBuilder(log).toJSON());
});

testar('avisos de status preservam a descrição', () => {
  const log = montarLog({ title: 'Bot online', color: 1, description: 'Bot iniciado.' }, 'status', servidor);
  verificar.equal(log.description, 'Bot iniciado.');
  verificar.equal(log.title, '✅ Bot online');
});

testar('descrição respeita o limite do Discord', () => {
  const log = montarLog({ title: 'Teste', color: 1, usuario,
    fields: Array.from({ length: 6 }, () => ({ name: 'Texto', value: 'x'.repeat(3000) })) }, 'moderacao', servidor);
  verificar.ok(log.description.length <= 4096);
});

testar('log de convite segue a ordem convite, detalhes e responsável, com a foto de quem criou', () => {
  const log = montarLog({ title: 'Convite criado', color: 1, convite: 'discord.gg/abc123', responsavel: usuario,
    fields: [{ name: 'Canal', value: '<#1>' }] }, 'convite', servidor);
  verificar.equal(log.title, '🔗 Convite criado');
  verificar.equal(log.description, [
    '- 🔗 **Convite**:', '  - `discord.gg/abc123`', '- 📋 **Detalhes**:', '  - **Canal**: <#1>',
    '- ⚔️ **Responsável**:', `  - <@${ID}> \`amigo_1 (${ID})\``,
  ].join('\n'));
  verificar.equal(log.thumbnail.url, 'https://cdn.discordapp.com/avatar.png');
});
