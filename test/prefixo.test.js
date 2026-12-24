import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { criarComandoBan, criarManipuladorBan } from '../src/ban.js';
import { criarComandoInstagram } from '../src/instagram-comando.js';
import { criarComandoFalar } from '../src/falar.js';
import { criarComandosBackup } from '../src/backup.js';
import { lerConfiguracao } from '../src/config.js';
import { criarComandosPrivados } from '../src/comando-privado.js';
import { interpretarArgumentos, criarRespostaMensagem, criarManipuladorPrefixo, removerComandosBarra } from '../src/prefixo.js';

const alvo = { id: '530971580780511244' };
const mensagem = () => ({ id: '123', guildId: 'servidor', author: { id: 'autor' },
  client: { users: { fetch: async id => { assert.equal(id, alvo.id); return alvo; } } },
  guild: { channels: { fetch: async id => ({ id }) } }, attachments: new Map() });

test('reffgirls funciona com cargo automático e logs explicitamente desligados', () => {
  const config = lerConfiguracao({ TOKEN_DISCORD: 'teste', ID_SERVIDOR: '1560077048628777062',
    ATIVAR_CARGO_AUTOMATICO: 'false', ATIVAR_LOGS: 'false' });
  assert.equal(config.idCargoMembro, null);
  assert.equal(config.usarPrefixo, true);
  assert.ok(Object.values(config.idsCanaisLogs).every(id => id === null));
});

test('prefixo resolve menção e preserva motivo livre', async () => {
  const opcoes = await interpretarArgumentos(criarComandoBan().toJSON(), `<@${alvo.id}> spam no chat`, mensagem());
  assert.equal(opcoes.getUser('usuario'), alvo);
  assert.equal(opcoes.getString('motivo'), 'spam no chat');
});
test('backup aceita opções nomeadas e valida booleano/página', async () => {
  const esquema = criarComandosBackup()[1].toJSON();
  const opcoes = await interpretarArgumentos(esquema, 'guardar:false id:123 pagina:2', mensagem());
  assert.equal(opcoes.getBoolean('guardar'), false);
  assert.equal(opcoes.getInteger('pagina'), 2);
  await assert.rejects(interpretarArgumentos(esquema, 'guardar:talvez', mensagem()));
  await assert.rejects(interpretarArgumentos(esquema, 'pagina:0', mensagem()));
  await assert.rejects(interpretarArgumentos(criarComandoBan().toJSON(), '', mensagem()));
});
test('respostas privadas vão para DM e editam a mesma mensagem sem flags efêmeras', async () => {
  const envios = [];
  const m = mensagem();
  m.author.send = async dados => { envios.push(dados); return { edit: async dados => envios.push(dados) }; };
  m.channel = { send: () => assert.fail('Não publicar resposta privada') };
  const resposta = criarRespostaMensagem(m, 'ban', {});
  await resposta.deferReply({ flags: MessageFlags.Ephemeral });
  await resposta.editReply({ content: 'concluído' });
  assert.equal(envios.length, 2);
  assert.equal(envios[0].flags, undefined);
  assert.equal(envios[1].content, 'concluído');
});
test('DM bloqueada falha sem publicar o resultado no canal', async () => {
  const m = mensagem();
  m.author.send = async () => { throw new Error('DM bloqueada'); };
  m.channel = { send: () => assert.fail('Não publicar resposta privada') };
  await assert.rejects(criarRespostaMensagem(m, 'ban', {}).deferReply({ flags: MessageFlags.Ephemeral }));
});
// Envia o comando e clica no botão como o próprio autor.
async function enviarEClicar(m, opcoes) {
  const respostas = [];
  const privados = criarComandosPrivados({ registrarErro: opcoes.registrarErro });
  m.channel ??= { send: async () => ({ delete: async () => {} }) };
  m.delete ??= async () => {};
  await criarManipuladorPrefixo({ ...opcoes, privados })(m);
  await privados.aoInteragir({ customId: `cmd:abrir:${m.id}`, user: m.author, guild: m.guild, guildId: m.guildId, client: m.client,
    reply: async dados => respostas.push(dados), deferReply: async function (dados) { this.deferred = true; respostas.push(dados); },
    editReply: async dados => respostas.push(dados) });
  return respostas;
}
test('roteador ignora bots/outro servidor e despacha r!ban com opções', async () => {
  let chamadas = 0;
  const opcoes = { configuracao: { idServidor: 'servidor' },
    executar: async interacao => { chamadas++; assert.equal(interacao.commandName, 'ban'); assert.equal(interacao.options.getUser('usuario'), alvo); },
    registrarErro: () => assert.fail('Sem erro esperado') };
  const receber = criarManipuladorPrefixo(opcoes);
  const m = { ...mensagem(), content: `r!ban <@${alvo.id}> motivo` };
  await receber({ ...m, author: { bot: true } });
  await receber({ ...m, guildId: 'outro' });
  assert.equal(chamadas, 0);
  await enviarEClicar(m, opcoes);
  assert.equal(chamadas, 1);
});

test('IG recebe anexos da mensagem e falar preserva quebras de linha', async () => {
  const m = mensagem();
  const foto = { id: 'foto', contentType: 'image/png' };
  m.attachments.set('foto', foto);
  let opcoes = await interpretarArgumentos(criarComandoInstagram().toJSON(), 'Minha legenda', m);
  assert.equal(opcoes.getAttachment('midia'), foto);
  assert.equal(opcoes.getString('legenda'), 'Minha legenda');
  m.guild.channels.fetch = async id => ({ id, type: 0 });
  opcoes = await interpretarArgumentos(criarComandoFalar().toJSON(), '<#123456789012345678> primeira linha\nsegunda linha', m);
  assert.equal(opcoes.getString('mensagem'), 'primeira linha\nsegunda linha');
});

test('ban pelo prefixo conserva a verificação de permissão antes de banir', async () => {
  const m = { ...mensagem(), content: `r!ban <@${alvo.id}> spam` };
  m.author.send = () => assert.fail('Não usar DM');
  m.guild.roles = { fetch: async () => {} };
  m.guild.members = { fetch: async () => ({ permissions: { has: () => false } }),
    ban: () => assert.fail('Autor sem permissão não pode banir') };
  const registrarErro = () => assert.fail('Sem erro esperado');
  const configuracao = { idServidor: 'servidor' };
  const respostas = await enviarEClicar(m, { configuracao, registrarErro, executar: criarManipuladorBan({ configuracao, registrarErro }) });
  assert.equal(respostas[0].flags, MessageFlags.Ephemeral);
  assert.match(respostas[1].content, /permissão Banir Membros/);
});

test('migração remove somente comandos de barra conhecidos, preservando outros', async () => {
  const removidos = [];
  const criar = (name, type = 1) => ({ name, type, delete: async () => removidos.push(name) });
  const gerenciador = { fetch: async () => new Map([['ban', criar('ban')], ['outro', criar('outro')], ['menu', criar('match', 2)]]) };
  await removerComandosBarra({ guilds: { fetch: async () => ({ commands: gerenciador }) },
    application: { commands: { fetch: async () => new Map([['match', criar('match')]]) } } }, { idServidor: 'servidor' });
  assert.deepEqual(removidos, ['ban', 'match']);
});

test('erro de argumento explica o que falta; erro interno não culpa os argumentos nem a DM', async () => {
  const enviar = async (content, executar = () => assert.fail('Não executar'), extra = {}) => {
    const envios = [];
    const m = { ...mensagem(), content, ...extra, channel: { send: async dados => envios.push(dados.content) } };
    await criarManipuladorPrefixo({ configuracao: { idServidor: 'servidor' }, executar, registrarErro: () => {} })(m);
    assert.equal(envios.length, 1);
    return envios[0];
  };
  assert.match(await enviar('r!match'), /Falta informar usuario[^]*r!match @pessoa/);
  assert.match(await enviar('r!canais agora'), /não leva nada depois do nome[^]*`r!canais`/);
  const desconhecido = { users: { fetch: async () => { throw Object.assign(new Error('Unknown User'), { code: 10013 }); } } };
  assert.match(await enviar(`r!match ${alvo.id}`, undefined, { client: desconhecido }), /Não encontrei essa pessoa/);
  const interno = await enviar(`r!match ${alvo.id}`, async () => { throw new Error('segredo interno'); });
  assert.match(interno, /erro inesperado em r!match/);
  assert.doesNotMatch(interno, /segredo|argumentos|diretas/);
});

test('com DM fechada, r!ig confirma no chat e os demais avisam uma única vez', async () => {
  const dmFechada = async () => { throw Object.assign(new Error('Cannot send messages to this user'), { code: 50007 }); };
  const criarCaso = content => {
    const envios = [];
    const m = { ...mensagem(), content, attachments: new Map([['foto', { id: 'foto' }]]), channel: { send: async dados => {
      envios.push(dados.content); return { edit: async novos => envios.push(novos.content) }; } } };
    m.author = { id: 'autor', send: dmFechada };
    return { m, envios };
  };
  const executar = async interacao => { await interacao.deferReply({ flags: MessageFlags.Ephemeral }); await interacao.editReply({ content: 'Publicado' }); };
  const receber = criarManipuladorPrefixo({ configuracao: { idServidor: 'servidor' }, executar, registrarErro: () => {} });
  const ig = criarCaso('r!ig oi');
  await receber(ig.m);
  assert.deepEqual(ig.envios, ['Processando…', 'Publicado']);
  const match = criarCaso(`r!match ${alvo.id}`);
  await receber(match.m);
  assert.equal(match.envios.length, 1);
  assert.match(match.envios[0], /Habilite mensagens diretas/);
});
