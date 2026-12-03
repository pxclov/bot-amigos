import { ChannelType, Client, EmbedBuilder, Events, GatewayIntentBits, Partials, PermissionFlagsBits } from 'discord.js';
import { readConfig } from './config.js';
import { createHandlers } from './events.js';

let config;
try {
  config = readConfig();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

function reportError(context, error) {
  const message = String(error?.message ?? error).replaceAll(config.token, '[TOKEN OCULTO]');
  console.error(`[${new Date().toISOString()}] ${context}: ${message}`);
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration],
  partials: [Partials.GuildMember, Partials.User],
  allowedMentions: { parse: [] },
});

async function getLogChannel(channelId) {
  const channel = await client.channels.fetch(channelId);
  if (!channel || channel.guildId !== config.guildId || channel.type !== ChannelType.GuildText) {
    throw new Error(`O canal de logs ${channelId} deve ser um canal de texto do servidor configurado.`);
  }
  return channel;
}

async function sendLog(data, category = 'moderation') {
  const channel = await getLogChannel(config.logChannelIds[category]);
  await channel.send({
    embeds: [new EmbedBuilder(data).setTimestamp().setFooter({ text: 'Logs do servidor' })],
    allowedMentions: { parse: [] },
  });
}

async function validateServer() {
  const guild = await client.guilds.fetch(config.guildId);
  const me = await guild.members.fetchMe();
  const role = await guild.roles.fetch(config.memberRoleId);
  if (!role || role.id === guild.id || role.managed) throw new Error('MEMBER_ROLE_ID precisa ser um cargo comum, como Membro.');
  if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('O bot precisa de Gerenciar Cargos.');
  if (!role.editable) throw new Error('Coloque o cargo do bot acima do cargo Membro na lista de cargos.');
  if (!me.permissions.has(PermissionFlagsBits.ViewAuditLog)) throw new Error('O bot precisa de Ver Registro de Auditoria para os logs de moderação.');
  for (const channelId of new Set(Object.values(config.logChannelIds))) {
    const channel = await getLogChannel(channelId);
    const permissions = channel.permissionsFor(me);
    for (const permission of ['ViewChannel', 'SendMessages', 'EmbedLinks']) {
      if (!permissions?.has(PermissionFlagsBits[permission])) throw new Error(`Permissão ausente no canal ${channelId}: ${permission}.`);
    }
  }
}

const handlers = createHandlers({ config, sendLog, reportError });
function listen(event, handler) {
  client.on(event, (...args) => {
    Promise.resolve().then(() => handler(...args)).catch(error => reportError(event, error));
  });
}
listen(Events.GuildMemberAdd, handlers.memberAdd);
listen(Events.GuildMemberUpdate, handlers.memberUpdate);
listen(Events.GuildMemberRemove, handlers.memberRemove);
listen(Events.VoiceStateUpdate, handlers.voiceUpdate);
listen(Events.GuildAuditLogEntryCreate, handlers.auditEntry);
client.on(Events.Error, error => reportError('Discord', error));
client.on(Events.ShardError, error => reportError('Conexão', error));
client.once(Events.ClientReady, async () => {
  try {
    await validateServer();
    console.log(`Bot conectado como ${client.user.tag}. Cargo automático e logs ativos.`);
    await sendLog({ title: 'Bot online', color: 0x57f287, description: 'Cargo automático e logs de membros, voz e moderação ativos.' });
  } catch (error) {
    reportError('Falha na configuração do servidor', error);
    await client.destroy();
    process.exitCode = 1;
  }
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { client.destroy(); });
}

try {
  await client.login(config.token);
} catch (error) {
  reportError('Não foi possível conectar. Confira o token e o Server Members Intent', error);
  await client.destroy();
  process.exitCode = 1;
}
