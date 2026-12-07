import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, Collection, MessageFlags } from 'discord.js';
import { criarDadosOvocoins, contaOvocoins } from '../src/ovocoins-dados.js';
import { criarOvocoins } from '../src/ovocoins.js';

testar('ovocoins inicializam, registram comandos, mostram saldo privado e deixam /ig e /ban seguirem', async contexto => {
  const dados = criarDadosOvocoins(); const registrados = [], erros = [];
  dados.alterar(estado => { contaOvocoins(estado, 'a').saldo = 15; });
  const servidor = { id: 'servidor', available: true, shardId: 0, voiceStates: { cache: new Collection() },
    members: { fetchMe: async () => ({}) }, commands: { create: async comando => registrados.push(comando.name) } };
  const canal = { id: 'sms', guildId: 'servidor', type: ChannelType.GuildText, permissionsFor: () => ({ has: () => true }) };
  const cliente = { guilds: { fetch: async () => servidor }, channels: { fetch: async () => canal }, isReady: () => true };
  const economia = criarOvocoins({ dados, configuracao: { idServidor: 'servidor', idCanalBaus: 'sms' }, registrarErro: (...valores) => erros.push(valores) });
  contexto.after(() => economia.parar());
  await economia.iniciar(cliente); await economia.iniciar(cliente);
  verificar.deepEqual(registrados, ['saldo', 'cargo']);
  const respostas = [];
  const evento = { commandName: 'saldo', isChatInputCommand: () => true, isButton: () => false,
    guildId: 'servidor', guild: servidor, user: { id: 'a', bot: false }, deferred: false,
    deferReply: async resposta => { evento.deferred = true; respostas.push(resposta); },
    editReply: async resposta => respostas.push(resposta), reply: async resposta => respostas.push(resposta) };
  verificar.equal(await economia.aoInteragir(evento), true);
  verificar.equal(respostas[0].flags, MessageFlags.Ephemeral);
  verificar.match(respostas.at(-1).content, /15 ovocoins/);
  for (const commandName of ['ig', 'ban']) verificar.equal(await economia.aoInteragir({ ...evento, commandName }), false);
  await economia.aoInteragir({ ...evento, guildId: null, guild: null });
  verificar.match(respostas.at(-1).content, /não estão disponíveis/);
  verificar.equal(erros.length, 0);
});
