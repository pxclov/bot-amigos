import { Events, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { criarCliente } from './cliente.js';
import { prepararIconesBot } from './icones.js';
import { criarEnviadorLogs } from './enviar-log.js';
import { criarEstadoLogs } from './estado-logs.js';
import { lerConfiguracao } from './config.js';
import { validarCanais } from './canais.js';
import { criarManipuladores } from './events.js';
import { criarManipuladorComandos } from './comandos.js';
import { criarControleBloqueios } from './bloqueios.js';
import { criarControleExclusoes } from './controle-exclusoes.js';
import { criarLogsMensagens } from './logs-mensagens.js';
import { removerTemporariosAntigos } from './arquivo-limpeza.js';
import { resolve } from 'node:path';
import { criarInstagram } from './instagram.js';
import { criarDadosInstagram } from './instagram-dados.js';
import { criarManipuladorBan, registrarComandoBan } from './ban.js';
import { criarManipuladorFalar, registrarComandoFalar } from './falar.js';
import { criarManipuladorMatch, registrarComandoMatch } from './match.js';
import { criarBackup, criarDadosBackup } from './backup.js';
import { criarBackupMensagens } from './backup-mensagens.js';
import { criarManipuladorPrefixo, removerComandosBarra } from './prefixo.js';
import { criarManipuladorNuke } from './nuke.js';
import { criarGestorCanais } from './criar-canais.js';

const pastaTemporaria = resolve('dados/temporarios-limpeza');
let configuracao;
let bloqueios;
let dadosInstagram;
let dadosBackup;
try {
  configuracao = lerConfiguracao();
  dadosBackup = criarDadosBackup({ caminho: resolve(`dados/backup-${configuracao.idServidor}.json`) });
  bloqueios = criarControleBloqueios({ caminho: resolve('dados/bloqueios-limpeza.json') });
  dadosInstagram = criarDadosInstagram({ caminho: resolve('dados/instagram.json') });
} catch (erro) {
  console.error(erro.message);
  process.exit(1);
}

function registrarErro(contexto, erro) {
  const mensagem = String(erro?.message ?? erro).replaceAll(configuracao.token, '[TOKEN OCULTO]');
  console.error(`[${new Date().toISOString()}] ${contexto}: ${mensagem}`);
}

const cliente = criarCliente();

const estadoLogs = criarEstadoLogs({ cliente, configuracao, registrarErro });
const enviarLog = criarEnviadorLogs({ cliente, configuracao, estadoLogs, registrarErro });

async function validarServidor() {
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  const membroBot = await servidor.members.fetchMe();
  if (configuracao.idCargoMembro) {
    const cargo = await servidor.roles.fetch(configuracao.idCargoMembro);
    if (!cargo || cargo.id === servidor.id || cargo.managed) throw new Error('ID_CARGO_MEMBRO precisa ser um cargo comum, como Membro.');
    if (!membroBot.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error('O bot precisa de Gerenciar Cargos.');
    if (!cargo.editable) throw new Error('Coloque o cargo do bot acima do cargo Membro na lista de cargos.');
  }
  if (Object.values(configuracao.idsCanaisLogs).some(Boolean) && !membroBot.permissions.has(PermissionFlagsBits.ViewAuditLog)) throw new Error('O bot precisa de Ver Registro de Auditoria para os logs de moderação.');
  estadoLogs.iniciar();
  await validarCanais({ cliente, servidor, membroBot, configuracao, estadoLogs, registrarErro });
  const semCanal = await gestorCanais.reaproveitar(servidor, membroBot);
  if (semCanal.length) console.log(`Sem canal disponível: ${semCanal.join(', ')}. Use r!canais no Discord para criar os que faltam.`);
}

const manipuladores = criarManipuladores({ configuracao, enviarLog, registrarErro });
const instagram = criarInstagram({ configuracao, dados: dadosInstagram, registrarErro });
const aoBanir = criarManipuladorBan({ configuracao, registrarErro });
const aoFalar = criarManipuladorFalar({ configuracao, registrarErro });
const mensagensBackup = criarBackupMensagens({ pasta: resolve(`dados/mensagens-${configuracao.idServidor}`), dados: dadosBackup,
  idServidor: configuracao.idServidor, registrarErro });
const backup = criarBackup({ dados: dadosBackup, configuracao, registrarErro, enviarLog, mensagens: mensagensBackup });
const aoMatch = criarManipuladorMatch({ configuracao, registrarErro });
const nuke = criarManipuladorNuke({ configuracao, registrarErro, enviarLog });
const gestorCanais = criarGestorCanais({ configuracao, estadoLogs, registrarErro, ligarInstagram: () => instagram.preparar(cliente) });
const controleExclusoes = criarControleExclusoes();
const logsMensagens = criarLogsMensagens({ configuracao, enviarLog, controle: controleExclusoes });
const aoReceberComando = criarManipuladorComandos({ configuracao, enviarLog, registrarErro, bloqueios, controle: controleExclusoes, pastaTemporaria });
function observarEvento(evento, manipulador) {
  cliente.on(evento, (...argumentos) => {
    Promise.resolve().then(() => manipulador(...argumentos)).catch(erro => registrarErro(evento, erro));
  });
}
observarEvento(Events.GuildMemberAdd, manipuladores.aoEntrarMembro);
observarEvento(Events.GuildMemberUpdate, manipuladores.aoAtualizarMembro);
observarEvento(Events.GuildMemberRemove, manipuladores.aoSairMembro);
observarEvento(Events.VoiceStateUpdate, manipuladores.aoAtualizarVoz);
observarEvento(Events.InviteCreate, manipuladores.aoCriarConvite);
observarEvento(Events.GuildAuditLogEntryCreate, manipuladores.aoCriarRegistroAuditoria);
observarEvento(Events.MessageUpdate, logsMensagens.aoEditar);
observarEvento(Events.MessageDelete, logsMensagens.aoApagar);
observarEvento(Events.MessageBulkDelete, logsMensagens.aoApagarLote);
observarEvento(Events.MessageCreate, mensagensBackup.guardar);
observarEvento(Events.MessageUpdate, (_, mensagem) => mensagensBackup.guardar(mensagem));
observarEvento(Events.MessageCreate, instagram.aoReceberMensagem);
observarEvento(Events.MessageCreate, aoReceberComando);
async function executarComando(interacao) {
  if (interacao.isChatInputCommand() && interacao.commandName === 'nuke') { await nuke.aoExecutar(interacao); return; }
  if (interacao.isChatInputCommand() && interacao.commandName === 'canais') { await gestorCanais.aoExecutar(interacao); return; }
  if (await backup.aoInteragir(interacao)) return;
  if (interacao.isChatInputCommand() && interacao.commandName === 'match') { await aoMatch(interacao); return; }
  if (interacao.isChatInputCommand() && interacao.commandName === 'falar') { await aoFalar(interacao); return; }
  if (interacao.isChatInputCommand() && interacao.commandName === 'ban') await aoBanir(interacao);
  else if (interacao.isChatInputCommand()) await instagram.aoPublicar(interacao);
  else await instagram.aoInteragir(interacao);
}
observarEvento(Events.MessageCreate, criarManipuladorPrefixo({ configuracao, executar: executarComando, registrarErro }));
observarEvento(Events.InteractionCreate, async interacao => {
  if (interacao.isChatInputCommand()) {
    await interacao.reply({ content: 'Os comandos agora usam r! no chat. Use r!ajuda.', flags: MessageFlags.Ephemeral });
    return;
  }
  if (await nuke.aoInteragir(interacao)) return;
  await executarComando(interacao);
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
cliente.once(Events.ClientReady, async () => {
  try {
    await validarServidor();
    await prepararIconesBot(cliente, registrarErro);
    await registrarComandoBan(cliente, configuracao);
    await registrarComandoFalar(cliente, configuracao);
    await registrarComandoMatch(cliente, configuracao);
    await backup.preparar(cliente);
    await removerComandosBarra(cliente, configuracao);
    try { await instagram.preparar(cliente); }
    catch (erro) {
      configuracao.idCanalInstagram = null;
      registrarErro('Instagram indisponível nesta execução', erro);
    }
    console.log(`reffgirls conectado como ${cliente.user.tag}. Prefixo: r!; cargo automático ${configuracao.idCargoMembro ? 'ativo' : 'desativado'}; logs conforme a configuração.`);
    console.log(`Logs de limpeza: ${configuracao.idsCanaisLogs.limpeza ?? 'desativados'}`);
    console.log(`Logs de mensagens: ${configuracao.idsCanaisLogs.mensagens ?? 'desativados'}`);
    const semArquivo = enviarLog.motivoBloqueio('mensagens');
    if (semArquivo) console.log(`cl, tomalerda e eliefi não apagam nada por enquanto (ID_CANAL_MENSAGENS): ${semArquivo}.`);
    console.log(`Logs de mute: ${configuracao.idsCanaisLogs.voz ?? 'desativados'}`);
    if (!configuracao.idCanalInstagram) console.log('Instagram desativado.');
    if (configuracao.idCanalInstagram) console.log(`Canal Instagram: ${configuracao.idCanalInstagram}`);
    await enviarLog({ title: 'Bot online', color: 0x57f287, description: 'Bot iniciado. Os recursos disponíveis seguem a configuração do servidor.' }, 'status')
      .catch(erro => registrarErro('Falha ao enviar aviso de bot online', erro));
  } catch (erro) {
    registrarErro('Falha na configuração do servidor', erro);
    estadoLogs.encerrar();
    await cliente.destroy();
    process.exitCode = 1;
  }
});

let encerrando = false;
for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.once(sinal, async () => {
    if (encerrando) return;
    encerrando = true;
    const limite = setTimeout(() => { cliente.destroy(); process.exit(0); }, 5000);
    try { await aoReceberComando.encerrar(); }
    catch (erro) { registrarErro('Falha ao interromper as limpezas', erro); }
    try { await enviarLog({ title: 'Bot offline', color: 0xed4245, description: 'Encerramento normal do bot.' }, 'status'); }
    catch (erro) { registrarErro('Falha ao avisar encerramento', erro); }
    finally { clearTimeout(limite); estadoLogs.encerrar(); await cliente.destroy(); }
  });
}

await removerTemporariosAntigos(pastaTemporaria).catch(erro => registrarErro('Não foi possível remover temporários antigos da limpeza', erro));

try {
  await cliente.login(configuracao.token);
} catch (erro) {
  registrarErro('Não foi possível conectar. Confira o token e habilite Server Members Intent e Message Content Intent em Bot > Privileged Gateway Intents no Discord Developer Portal', erro);
  await cliente.destroy();
  process.exitCode = 1;
}
