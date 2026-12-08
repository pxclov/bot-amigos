import { Client, EmbedBuilder, Events, GatewayIntentBits, Partials, PermissionFlagsBits } from 'discord.js';
import { lerConfiguracao, VARIAVEIS_CANAIS_LOGS } from './config.js';
import { obterCanalTexto, validarCanais } from './canais.js';
import { criarManipuladores } from './events.js';
import { criarManipuladorComandos } from './comandos.js';
import { criarControleBloqueios } from './bloqueios.js';
import { resolve } from 'node:path';
import { criarInstagram } from './instagram.js';
import { criarDadosInstagram } from './instagram-dados.js';
import { criarManipuladorBan, registrarComandoBan } from './ban.js';
import { criarDadosOvocoins } from './ovocoins-dados.js';
import { criarOvocoins } from './ovocoins.js';
import { criarManipuladorFalar, registrarComandoFalar } from './falar.js';
import { criarManipuladorMatch, registrarComandoMatch } from './match.js';
import { criarBackup, criarDadosBackup } from './backup.js';
import { criarBackupMensagens } from './backup-mensagens.js';

let configuracao;
let bloqueios;
let dadosInstagram;
let dadosOvocoins;
let dadosBackup;
try {
  configuracao = lerConfiguracao();
  dadosBackup = criarDadosBackup({ caminho: resolve(`dados/backup-${configuracao.idServidor}.json`) });
  bloqueios = criarControleBloqueios({ caminho: resolve('dados/bloqueios-limpeza.json') });
  dadosInstagram = criarDadosInstagram({ caminho: resolve('dados/instagram.json') });
  dadosOvocoins = criarDadosOvocoins({ caminho: resolve(`dados/ovocoins-${configuracao.idServidor}.json`) });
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

async function enviarLog(dados, categoria = 'moderacao') {
  const idCanal = configuracao.idsCanaisLogs[categoria];
  if (!idCanal) return;
  const canal = await obterCanalTexto(cliente, configuracao.idServidor, idCanal, VARIAVEIS_CANAIS_LOGS[categoria] ?? 'ID_CANAL_STATUS');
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
  await validarCanais({ cliente, servidor, membroBot, configuracao, registrarErro });
}

const manipuladores = criarManipuladores({ configuracao, enviarLog, registrarErro });
const instagram = criarInstagram({ configuracao, dados: dadosInstagram, registrarErro });
const aoBanir = criarManipuladorBan({ configuracao, registrarErro });
const aoFalar = criarManipuladorFalar({ configuracao, registrarErro });
const mensagensBackup = criarBackupMensagens({ pasta: resolve(`dados/mensagens-${configuracao.idServidor}`), dados: dadosBackup,
  idServidor: configuracao.idServidor, registrarErro });
const backup = criarBackup({ dados: dadosBackup, configuracao, registrarErro, mensagens: mensagensBackup });
const aoMatch = criarManipuladorMatch({ configuracao, registrarErro });
const ovocoins = criarOvocoins({ dados: dadosOvocoins, configuracao, registrarErro });
const aoReceberComando = criarManipuladorComandos({ configuracao, enviarLog, registrarErro, bloqueios });
function observarEvento(evento, manipulador) {
  cliente.on(evento, (...argumentos) => {
    Promise.resolve().then(() => manipulador(...argumentos)).catch(erro => registrarErro(evento, erro));
  });
}
observarEvento(Events.GuildMemberAdd, manipuladores.aoEntrarMembro);
observarEvento(Events.GuildMemberUpdate, manipuladores.aoAtualizarMembro);
observarEvento(Events.GuildMemberRemove, manipuladores.aoSairMembro);
observarEvento(Events.GuildMemberRemove, membro => ovocoins.aoAtualizarVoz(null,
  { id: membro.id, guild: membro.guild, member: membro, channelId: null }));
observarEvento(Events.VoiceStateUpdate, manipuladores.aoAtualizarVoz);
observarEvento(Events.VoiceStateUpdate, ovocoins.aoAtualizarVoz);
observarEvento(Events.GuildAuditLogEntryCreate, manipuladores.aoCriarRegistroAuditoria);
observarEvento(Events.MessageCreate, mensagensBackup.guardar);
observarEvento(Events.MessageUpdate, (_, mensagem) => mensagensBackup.guardar(mensagem));
observarEvento(Events.MessageCreate, aoReceberComando);
observarEvento(Events.InteractionCreate, async interacao => {
  if (await backup.aoInteragir(interacao)) return;
  if (await ovocoins.aoInteragir(interacao)) return;
  if (interacao.isChatInputCommand() && interacao.commandName === 'match') { await aoMatch(interacao); return; }
  if (interacao.isChatInputCommand() && interacao.commandName === 'falar') { await aoFalar(interacao); return; }
  if (interacao.isChatInputCommand() && interacao.commandName === 'ban') await aoBanir(interacao);
  else if (interacao.isChatInputCommand()) await instagram.aoPublicar(interacao);
  else await instagram.aoInteragir(interacao);
});
observarEvento(Events.MessageDelete, instagram.aoExcluirMensagem);
observarEvento(Events.MessageBulkDelete, async mensagens => {
  await Promise.all([...mensagens.values()].map(mensagem => instagram.aoExcluirMensagem(mensagem)));
});
async function aoExcluirCanal(canal) {
  if (canal.guildId === configuracao.idServidor) {
    bloqueios.remover(canal.guildId, canal.id);
    await instagram.aoExcluirCanal(canal);
  }
}
observarEvento(Events.ChannelUpdate, (_, canal) => backup.atualizar(canal));
observarEvento(Events.ChannelDelete, canal => backup.atualizar(canal));
observarEvento(Events.ChannelDelete, aoExcluirCanal);
observarEvento(Events.ThreadDelete, aoExcluirCanal);
cliente.on(Events.Error, erro => registrarErro('Discord', erro));
cliente.on(Events.ShardError, erro => registrarErro('Conexão', erro));
cliente.on(Events.ShardDisconnect, (_, id) => ovocoins.pausar(id));
cliente.on(Events.ShardReconnecting, id => ovocoins.pausar(id));
cliente.on(Events.ShardResume, id => ovocoins.retomar(id));
cliente.on(Events.ShardReady, id => ovocoins.retomar(id));
cliente.on(Events.GuildUnavailable, servidor => { if (servidor.id === configuracao.idServidor) ovocoins.pausar(); });
cliente.on(Events.GuildAvailable, servidor => { if (servidor.id === configuracao.idServidor) ovocoins.retomar(); });
cliente.once(Events.ClientReady, async () => {
  try {
    await validarServidor();
    await registrarComandoBan(cliente, configuracao);
    await registrarComandoFalar(cliente, configuracao);
    await registrarComandoMatch(cliente, configuracao);
    await backup.preparar(cliente);
    try { await instagram.preparar(cliente); }
    catch (erro) {
      configuracao.idCanalInstagram = null;
      registrarErro('Instagram indisponível nesta execução', erro);
    }
    try { await ovocoins.iniciar(cliente); }
    catch (erro) { ovocoins.parar(); registrarErro('Ovocoins indisponíveis nesta execução', erro); }
    console.log(`Bot conectado como ${cliente.user.tag}. Cargo automático ativo; logs conforme a configuração.`);
    console.log(`Logs de limpeza: ${configuracao.idsCanaisLogs.limpeza ?? 'desativados'}`);
    console.log(`Logs de mute: ${configuracao.idsCanaisLogs.voz ?? 'desativados'}`);
    if (!configuracao.idCanalInstagram) console.log('Instagram desativado.');
    if (configuracao.idCanalInstagram) console.log(`Canal Instagram: ${configuracao.idCanalInstagram}`);
    await enviarLog({ title: 'Bot online', color: 0x57f287, description: 'Bot iniciado. Os recursos disponíveis seguem a configuração do servidor.' }, 'status')
      .catch(erro => registrarErro('Falha ao enviar aviso de bot online', erro));
  } catch (erro) {
    registrarErro('Falha na configuração do servidor', erro);
    ovocoins.parar();
    await cliente.destroy();
    process.exitCode = 1;
  }
});

let encerrando = false;
for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.once(sinal, async () => {
    if (encerrando) return;
    encerrando = true;
    ovocoins.parar();
    const limite = setTimeout(() => { cliente.destroy(); process.exit(0); }, 5000);
    try { await enviarLog({ title: 'Bot offline', color: 0xed4245, description: 'Encerramento normal do bot.' }, 'status'); }
    catch (erro) { registrarErro('Falha ao avisar encerramento', erro); }
    finally { clearTimeout(limite); await cliente.destroy(); }
  });
}

try {
  await cliente.login(configuracao.token);
} catch (erro) {
  registrarErro('Não foi possível conectar. Confira o token e habilite Server Members Intent e Message Content Intent em Bot > Privileged Gateway Intents no Discord Developer Portal', erro);
  await cliente.destroy();
  process.exitCode = 1;
}
