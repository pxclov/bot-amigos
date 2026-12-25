import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, Collection } from 'discord.js';
import { lerConfiguracao } from '../src/config.js';
import { obterCanalTexto, validarCanais } from '../src/canais.js';
import { registrarComandoInstagram } from '../src/instagram-comando.js';
import { criarInstagram } from '../src/instagram.js';
import { criarDadosInstagram } from '../src/instagram-dados.js';

testar('servidor mantém IG e logs removidos desativados mesmo com IDs antigos no ambiente da hospedagem', () => {
  const ambiente = { TOKEN_DISCORD: 'teste', ID_SERVIDOR: '1555405459920392223', ID_CARGO_MEMBRO: '1556652743836573736',
    ID_CANAL_LOGS: '1577923321138384937', ID_CANAL_VOZ: '1577923278193041408',
    ID_CANAL_LIMPEZA: '1577933695937945772', ID_CANAL_INSTAGRAM: '1577976880731259021', ID_CARGO_INSTAGRAM: '1577979049274380378' };
  const configuracao = lerConfiguracao(ambiente);
  verificar.equal(configuracao.idsCanaisLogs.voz, null);
  verificar.equal(configuracao.idsCanaisLogs.limpeza, null);
  verificar.equal(configuracao.idCanalInstagram, null);
  verificar.equal(configuracao.idCargoInstagram, null);
  verificar.equal(configuracao.idsCanaisLogs.moderacao, ambiente.ID_CANAL_LOGS);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ATIVAR_INSTAGRAM: 'talvez' }), /true ou false/);
  verificar.equal(lerConfiguracao({ ...ambiente, ATIVAR_LOGS_VOZ: 'true' }).idsCanaisLogs.voz, ambiente.ID_CANAL_VOZ);
});

testar('diagnóstico identifica variável, ID e falta de acesso ou exclusão do canal', async () => {
  for (const [codigo, texto] of [[10003, 'excluído'], [50001, 'acesso'], [50013, 'acesso']]) {
    const cliente = { channels: { fetch: async () => { throw Object.assign(new Error('Discord'), { code: codigo }); } } };
    await verificar.rejects(obterCanalTexto(cliente, 'servidor', 'canal', 'ID_CANAL_ENTRADA'), erro =>
      erro.message.includes('ID_CANAL_ENTRADA=canal') && erro.message.includes(texto));
  }
  await verificar.rejects(obterCanalTexto({ channels: { fetch: async () => null } }, 'servidor', 'id', 'ID_CANAL_VOZ'), /ID_CANAL_VOZ=id/);
});

function cenario() {
  const consultas = [], erros = [];
  const cliente = { channels: { fetch: async id => {
    consultas.push(id);
    if (id === 'apagado') throw Object.assign(new Error('Unknown Channel'), { code: 10003 });
    return { id, guildId: 'servidor', type: ChannelType.GuildText, permissionsFor: () => ({ has: () => true }) };
  } } };
  const configuracao = { idServidor: 'servidor', idsCanaisLogs: { entrada: 'valido', saida: 'apagado',
    moderacao: 'sem-permissao', voz: null, limpeza: null }, idCanalInstagram: null };
  const servidor = { roles: { fetch: async () => null } };
  const estadoLogs = { validarTudo: async () => {}, situacao: id => ({ estado: id === 'valido' ? 'seguro' : 'inseguro', invalido: id === 'apagado' }) };
  return { cliente, estadoLogs, configuracao, servidor, membroBot: {}, registrarErro: (...valores) => erros.push(valores), consultas, erros };
}

testar('canais de logs ausentes não derrubam inicialização nem redirecionam logs para outro canal', async () => {
  const c = cenario(); await validarCanais(c);
  verificar.deepEqual(c.configuracao.idsCanaisLogs, { entrada: 'valido', saida: null, moderacao: 'sem-permissao', voz: null, limpeza: null });
  verificar.equal(c.erros.length, 1);
  verificar.match(c.erros[0][1].message, /ID_CANAL_SAIDA=apagado/);
});

testar('canal ou cargo IG removido desativa só Instagram durante a validação', async () => {
  for (const idCanalInstagram of ['apagado', 'valido']) {
    const c = cenario(); c.configuracao.idCanalInstagram = idCanalInstagram; c.configuracao.idCargoInstagram = 'cargo-ausente';
    await validarCanais(c);
    verificar.equal(c.configuracao.idCanalInstagram, null);
    verificar.equal(c.configuracao.idCargoInstagram, null);
    verificar.equal(c.configuracao.idsCanaisLogs.entrada, 'valido');
    verificar.match(c.erros.at(-1)[1].message, /ID_CANAL_INSTAGRAM=apagado|ID_CARGO_INSTAGRAM=cargo-ausente/);
  }
});

testar('Instagram desativado remove apenas /ig e bloqueia botões antigos', async () => {
  const removidos = [];
  const comandos = new Collection([['ig', { id: 'ig', name: 'ig', type: 1 }], ['ban', { id: 'ban', name: 'ban', type: 1 }]]);
  const cliente = { guilds: { fetch: async () => ({ commands: { fetch: async () => comandos, delete: async id => removidos.push(id) } }) } };
  const configuracao = { idServidor: 'servidor', idCanalInstagram: null };
  await registrarComandoInstagram(cliente, configuracao);
  verificar.deepEqual(removidos, ['ig']);
  const instagram = criarInstagram({ configuracao, dados: criarDadosInstagram(), registrarErro: () => {} });
  let resposta;
  await instagram.aoInteragir({ guildId: 'servidor', customId: 'ig:curtir:post', isButton: () => true,
    reply: async valor => { resposta = valor; } });
  verificar.match(resposta.content, /desativado/);
});
