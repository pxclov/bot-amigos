import { ChannelType, Client, EmbedBuilder, Events, GatewayIntentBits, Partials, PermissionFlagsBits } from 'discord.js';
import { lerConfiguracao } from './config.js';
import { criarManipuladores } from './events.js';
import { criarManipuladorComandos } from './comandos.js';
import { criarControleBloqueios } from './bloqueios.js';
import { resolve } from 'node:path';

let configuracao;
let bloqueios;
try {
  configuracao = lerConfiguracao();
  bloqueios = criarControleBloqueios({ caminho: resolve('dados/bloqueios-limpeza.json') });
} catch (erro) {
  console.error(erro.message);
  process.exit(1);
}

function registrarErro(contexto, erro) {
  const mensagem = String(erro?.message ?? erro).replaceAll(configuracao.token, '[TOKEN OCULTO]');
  console.error(`[${new Date().toISOString()}] ${contexto}: ${mensagem}`);
}

const cliente = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.GuildMember, Partials.User],
  allowedMentions: { parse: [] },
});

async function obterCanalLogs(idCanal) {
  const canal = await cliente.channels.fetch(idCanal);
  if (!canal || canal.guildId !== configuracao.idServidor || canal.type !== ChannelType.GuildText) {
    throw new Error(`O canal de logs ${idCanal} deve ser um canal de texto do servidor configurado.`);
  }
  return canal;
}

async function enviarLog(dados, categoria = 'moderacao') {
  const canal = await obterCanalLogs(configuracao.idsCanaisLogs[categoria]);
  await canal.send({
    embeds: [new EmbedBuilder(dados).setTimestamp().setFooter({ text: 'Logs do servidor' })],
    allowedMentions: { parse: [] },
  });
}

async function validarServidor() {
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  const membroBot = await servidor.members.fetchMe();
  const cargo = await servidor.roles.fetch(configuracao.idCargoMembro);
  if (!cargo || cargo.id === servidor.id || cargo.managed) throw new Error('ID_CARGO_MEMBRO precisa ser um cargo comum, como Membro.');
  if (!membroBot.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('O bot precisa de Gerenciar Cargos.');
  if (!cargo.editable) throw new Error('Coloque o cargo do bot acima do cargo Membro na lista de cargos.');
  if (!membroBot.permissions.has(PermissionFlagsBits.ViewAuditLog)) throw new Error('O bot precisa de Ver Registro de Auditoria para os logs de moderação.');
  for (const idCanal of new Set(Object.values(configuracao.idsCanaisLogs))) {
    const canal = await obterCanalLogs(idCanal);
    const permissoes = canal.permissionsFor(membroBot);
    for (const permissao of ['ViewChannel', 'SendMessages', 'EmbedLinks']) {
      if (!permissoes?.has(PermissionFlagsBits[permissao])) throw new Error(`Permissão ausente no canal ${idCanal}: ${permissao}.`);
    }
  }
}

const manipuladores = criarManipuladores({ configuracao, enviarLog, registrarErro });
function observarEvento(evento, manipulador) {
  cliente.on(evento, (...argumentos) => {
    Promise.resolve().then(() => manipulador(...argumentos)).catch(erro => registrarErro(evento, erro));
  });
}
observarEvento(Events.GuildMemberAdd, manipuladores.aoEntrarMembro);
observarEvento(Events.GuildMemberUpdate, manipuladores.aoAtualizarMembro);
observarEvento(Events.GuildMemberRemove, manipuladores.aoSairMembro);
observarEvento(Events.VoiceStateUpdate, manipuladores.aoAtualizarVoz);
observarEvento(Events.GuildAuditLogEntryCreate, manipuladores.aoCriarRegistroAuditoria);
observarEvento(Events.MessageCreate, criarManipuladorComandos({ configuracao, enviarLog, registrarErro, bloqueios }));
function aoExcluirCanal(canal) {
  if (canal.guildId === configuracao.idServidor) bloqueios.remover(canal.guildId, canal.id);
}
observarEvento(Events.ChannelDelete, aoExcluirCanal);
observarEvento(Events.ThreadDelete, aoExcluirCanal);
cliente.on(Events.Error, erro => registrarErro('Discord', erro));
cliente.on(Events.ShardError, erro => registrarErro('Conexão', erro));
cliente.once(Events.ClientReady, async () => {
  try {
    await validarServidor();
    console.log(`Bot conectado como ${cliente.user.tag}. Cargo automático e logs ativos.`);
    console.log(`Canal de logs de limpeza: ${configuracao.idsCanaisLogs.limpeza}`);
    await enviarLog({ title: 'Bot online', color: 0x57f287, description: 'Cargo automático e logs de membros, voz e moderação ativos.' });
  } catch (erro) {
    registrarErro('Falha na configuração do servidor', erro);
    await cliente.destroy();
    process.exitCode = 1;
  }
});

for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.once(sinal, () => { cliente.destroy(); });
}

try {
  await cliente.login(configuracao.token);
} catch (erro) {
  registrarErro('Não foi possível conectar. Confira o token e habilite Server Members Intent e Message Content Intent em Bot > Privileged Gateway Intents no Discord Developer Portal', erro);
  await cliente.destroy();
  process.exitCode = 1;
}
