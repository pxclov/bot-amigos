// Carregado antes de src/index.js: troca o login por um servidor de mentira, então o bot real nunca conecta.
import { Client, Events } from 'discord.js';
import { IDS, PRIVADO, criarServidorFalso, idEm, mensagemBruta } from './discord-falso.js';

const CANAIS = { publico: '110000000000000001', privado: '110000000000000002', insta: '110000000000000003',
  publicoPorId: '110000000000000004', mensagens: '110000000000000005' };

Client.prototype.login = async function login() {
  const falso = criarServidorFalso({ cliente: this, permissoesBot: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles',
    'ReadMessageHistory', 'ManageChannels', 'ManageMessages', 'ViewAuditLog'], canais: [
    { id: CANAIS.publico, name: '・bans' },
    { id: CANAIS.privado, name: '・entrada', permission_overwrites: PRIVADO },
    { id: CANAIS.insta, name: 'insta' },
    { id: CANAIS.publicoPorId, name: 'saidas' },
    { id: CANAIS.mensagens, name: 'mensagens', permission_overwrites: PRIVADO },
  ] });
  this.application = { commands: { fetch: async () => new Map() }, emojis: { fetch: async () => new Map(), create: async ({ name }) => ({ id: '1', name }) } };
  this.destroy = async () => {};
  this.emit(Events.ClientReady, this);
  // Uma saída logo após conectar, antes de o bot terminar de conferir os canais.
  this.emit(Events.GuildMemberRemove, { id: IDS.comum, guild: falso.servidor, user: { id: IDS.comum } });
  // Dá tempo para a inicialização terminar antes dos eventos.
  while (!logs.some(linha => /conectado como|Falha na configuração/.test(linha))) await new Promise(seguir => setTimeout(seguir, 10));
  const { servidor } = falso;
  const membro = servidor.members._add({ user: { id: IDS.comum, username: 'x', discriminator: '0', avatar: null }, roles: [], joined_at: '2026-01-01T00:00:00Z', flags: 0 });
  this.emit(Events.GuildMemberAdd, membro);
  this.emit(Events.GuildAuditLogEntryCreate, { action: 22, targetId: IDS.comum, executorId: IDS.admin, target: null, executor: null,
    reason: null, changes: [], createdTimestamp: Date.now(), id: '1' }, servidor);
  await new Promise(seguir => setTimeout(seguir, 200));
  const mensagens = falso.requisicoes.filter(({ method, rota }) => method === 'POST' && rota.endsWith('/messages'))
    .map(({ rota }) => rota.split('/')[2]);
  const inicio = { mensagens, criados: falso.canaisCriados().length, alteracoes: falso.alteracoes().length };

  // Comandos digitados por um administrador, pela mesma ligação de eventos do bot real.
  const pausa = () => new Promise(seguir => setTimeout(seguir, 100));
  const desde = async acao => { const antes = falso.requisicoes.length; await acao(); await pausa();
    return falso.requisicoes.slice(antes).filter(({ method }) => method !== 'GET').map(({ method, rota, body }) => ({ method, rota, body })); };
  const canal = servidor.channels.cache.get(CANAIS.publico);
  const digitar = (id, content) => this.emit(Events.MessageCreate, canal.messages._add({ id, channel_id: canal.id, guild_id: servidor.id, content, type: 0,
    author: { id: IDS.admin, username: 'admin', discriminator: '0', avatar: null }, embeds: [], attachments: [], mentions: [], mention_roles: [],
    timestamp: '2026-01-01T00:00:00Z' }));
  const clicar = customId => this.emit(Events.InteractionCreate, { customId, guild: servidor, guildId: servidor.id, user: { id: IDS.admin },
    isChatInputCommand: () => false, isButton: () => true, update: async () => {}, reply: async () => {}, editReply: async () => {} });
  // Em um canal que não é destino de log: nesses, edições e exclusões são ignoradas.
  const nova = (sequencia, content) => {
    const bruta = mensagemBruta({ id: idEm(Date.now(), sequencia), canal: CANAIS.insta, content });
    falso.remoto.mensagens(CANAIS.insta).set(bruta.id, bruta);
    falso.eventos.mensagemCriada(bruta);
    return bruta;
  };
  const comandos = {
    editada: await desde(() => falso.eventos.mensagemEditada({ ...nova(1, 'antes'), content: 'depois', edited_timestamp: new Date().toISOString() })),
    apagada: await desde(() => falso.eventos.mensagemApagada(CANAIS.insta, nova(2, 'sumiu').id)),
    limpeza: await desde(() => nova(3, 'r!cl')),
    ajuda: await desde(() => digitar('500000000000000001', 'r!ajuda')),
    backup: await desde(() => digitar('500000000000000002', 'r!backup')),
    nuke: await desde(() => digitar('500000000000000003', 'r!nuke')),
    cancelado: await desde(() => clicar('cmd:cancelar:500000000000000003')),
    nukeDeNovo: await desde(() => digitar('500000000000000004', 'r!nuke')),
    confirmado: await desde(() => clicar('cmd:confirmar:500000000000000004')),
  };
  process.stdout.write(`RESULTADO ${JSON.stringify({ ...inicio, comandos, canais: CANAIS, logs, erros })}\n`);
  process.exit(0);
};

const logs = [], erros = [];
console.log = (...valores) => logs.push(valores.join(' '));
console.error = (...valores) => { erros.push(valores.join(' ')); logs.push(valores.join(' ')); };
