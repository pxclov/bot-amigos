import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, Collection } from 'discord.js';
import { lerConfiguracao } from '../src/config.js';
import { criarDadosOvocoins } from '../src/ovocoins-dados.js';
import { ligarOvocoins } from '../src/ovocoins-ligar.js';

const SERVIDOR = '1555405459920392223';
const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: SERVIDOR, ID_CARGO_MEMBRO: '12345678901234567',
  ID_CANAL_LOGS: '12345678901234568', ID_CANAL_LIMPEZA: '12345678901234569' };

function criarCenario() {
  const apagados = [], criados = [], eventos = [], erros = [];
  const comando = name => ({ name, delete: async () => apagados.push(name) });
  const servidor = { id: SERVIDOR, available: true, shardId: 0, voiceStates: { cache: new Collection() },
    members: { fetchMe: async () => ({}) },
    commands: { fetch: async () => new Collection(['ban', 'saldo', 'cargo'].map(nome => [nome, comando(nome)])),
      create: async dados => criados.push(dados.name) } };
  const canal = { id: 'sms', guildId: SERVIDOR, type: ChannelType.GuildText, permissionsFor: () => ({ has: () => true }) };
  const cliente = { guilds: { fetch: async () => servidor }, channels: { fetch: async () => canal }, isReady: () => true };
  return { apagados, criados, eventos, erros, cliente, observarEvento: evento => eventos.push(evento),
    registrarErro: (...valores) => erros.push(valores) };
}
const saldo = { commandName: 'saldo', isChatInputCommand: () => true, isButton: () => false };

testar('ovocoins ficam desligadas por padrão em qualquer servidor', () => {
  for (const ID_SERVIDOR of [SERVIDOR, '12345678901234560']) {
    const configuracao = lerConfiguracao({ ...ambiente, ID_SERVIDOR, ID_CANAL_BAUS: '12345678901234561' });
    verificar.equal(configuracao.ovocoinsAtivas, false);
    verificar.equal(configuracao.idCanalBaus, null);
  }
});

testar('ATIVAR_OVOCOINS=true usa o canal de baús padrão ou o informado', () => {
  const ligado = { ...ambiente, ATIVAR_OVOCOINS: 'true' };
  verificar.equal(lerConfiguracao(ligado).ovocoinsAtivas, true);
  verificar.equal(lerConfiguracao(ligado).idCanalBaus, '1579309049588219905');
  verificar.equal(lerConfiguracao({ ...ligado, ID_CANAL_BAUS: '12345678901234561' }).idCanalBaus, '12345678901234561');
  verificar.throws(() => lerConfiguracao({ ...ligado, ID_CANAL_BAUS: 'sms' }), /ID_CANAL_BAUS/);
  verificar.throws(() => lerConfiguracao({ ...ligado, ID_SERVIDOR: '12345678901234560' }), /ID_CANAL_BAUS/);
});

testar('desligadas, não leem dados, não escutam eventos e só removem /saldo e /cargo', async () => {
  const cenario = criarCenario();
  const ovocoins = ligarOvocoins({ ...cenario, configuracao: { idServidor: SERVIDOR, ovocoinsAtivas: false },
    criarDados: () => { throw new Error('não deveria ler os saldos'); } });
  await ovocoins.preparar();
  verificar.deepEqual(cenario.apagados, ['saldo', 'cargo']);
  verificar.deepEqual([cenario.criados, cenario.eventos, cenario.erros], [[], [], []]);
  verificar.equal(await ovocoins.aoInteragir(saldo), false);
  ovocoins.parar();
});

testar('ligadas, registram os comandos e acompanham a call', async contexto => {
  const cenario = criarCenario();
  const ovocoins = ligarOvocoins({ ...cenario, criarDados: () => criarDadosOvocoins(),
    configuracao: { idServidor: SERVIDOR, ovocoinsAtivas: true, idCanalBaus: 'sms' } });
  contexto.after(() => ovocoins.parar());
  await ovocoins.preparar();
  verificar.deepEqual(cenario.criados, ['saldo', 'cargo']);
  verificar.deepEqual(cenario.apagados, []);
  verificar.ok(cenario.eventos.includes('voiceStateUpdate'));
  verificar.deepEqual(cenario.erros, []);
});

testar('saldos corrompidos desligam só as ovocoins, sem derrubar o bot', async () => {
  const cenario = criarCenario();
  const ovocoins = ligarOvocoins({ ...cenario, criarDados: () => { throw new Error('Formato inválido'); },
    configuracao: { idServidor: SERVIDOR, ovocoinsAtivas: true, idCanalBaus: 'sms' } });
  await ovocoins.preparar();
  verificar.equal(cenario.erros.length, 1);
  verificar.equal(await ovocoins.aoInteragir(saldo), false);
});
