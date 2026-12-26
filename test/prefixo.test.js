import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { criarComandoBan, criarManipuladorBan } from '../src/ban.js';
import { criarComandoInstagram } from '../src/instagram-comando.js';
import { criarComandoFalar, criarManipuladorFalar, ID_CRIADOR } from '../src/falar.js';
import { criarComandosBackup } from '../src/backup.js';
import { lerConfiguracao } from '../src/config.js';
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
// Mensagem de mentira: anota o que foi respondido, publicado sem vínculo e editado. DM ou exclusão derrubam o teste.
function mensagemNoChat(content, extra = {}) {
  const chat = { respostas: [], soltas: [], edicoes: [] };
  const enviada = { edit: async dados => { chat.edicoes.push(dados); } };
  const m = { ...mensagem(), content, reply: async dados => { chat.respostas.push(dados); return enviada; },
    channel: { send: async dados => { chat.soltas.push(dados); return enviada; } },
    delete: () => assert.fail('Não apagar o comando'), ...extra };
  m.author = { id: 'autor', send: () => assert.fail('Não usar DM') };
  return { m, chat };
}
const configuracao = { idServidor: 'servidor' };
const semErro = (contexto, erro) => assert.fail(`${contexto}: ${erro.message}`);

test('resposta fica vinculada ao comando, sem menções, e o processamento edita a mesma mensagem', async () => {
  const { m, chat } = mensagemNoChat('');
  const resposta = criarRespostaMensagem(m, 'ban', {});
  await resposta.deferReply({ flags: MessageFlags.Ephemeral });
  assert.equal(resposta.deferred, true);
  await resposta.editReply({ content: 'concluído', flags: MessageFlags.Ephemeral });
  assert.deepEqual(chat.respostas, [{ content: 'Processando…', allowedMentions: { parse: [], repliedUser: false }, failIfNotExists: false }]);
  assert.deepEqual(chat.edicoes, [{ content: 'concluído', allowedMentions: { parse: [], repliedUser: false } }]);
  assert.deepEqual(chat.soltas, []);
});

test('se alguém apagar o "Processando…", o resultado sai em uma nova resposta; outras falhas não duplicam', async () => {
  for (const [code, total] of [[10008, 2], [50013, 1]]) {
    const { m, chat } = mensagemNoChat('');
    m.reply = async dados => { chat.respostas.push(dados); return { edit: async () => { throw Object.assign(new Error('falhou'), { code }); } }; };
    const resposta = criarRespostaMensagem(m, 'ban', {});
    await resposta.deferReply();
    const edicao = resposta.editReply({ content: 'concluído' });
    if (code === 10008) await edicao; else await assert.rejects(edicao);
    assert.equal(chat.respostas.length, total);
  }
});

test('comandos executam na hora, sem botão, e respondem ao comando', async () => {
  for (const comando of ['canais', 'backup', 'backupgeral 123456789012345678', 'recuperar', 'falar <#123456789012345678> oi', `ban <@${alvo.id}> spam`]) {
    const { m, chat } = mensagemNoChat(`r!${comando}`);
    m.guild.channels.fetch = async id => ({ id, type: 0 });
    let chamadas = 0;
    await criarManipuladorPrefixo({ configuracao, registrarErro: semErro, executar: async interacao => {
      chamadas++;
      assert.equal(interacao.commandName, comando.split(' ')[0]);
      await interacao.deferReply();
      await interacao.editReply({ content: 'feito' });
    } })(m);
    assert.equal(chamadas, 1);
    assert.equal(chat.respostas.length, 1);
    assert.equal(chat.respostas[0].components, undefined);
    assert.equal(chat.edicoes[0].content, 'feito');
  }
});

test('r!ajuda responde direto, sem botão', async () => {
  const { m, chat } = mensagemNoChat('r!ajuda');
  await criarManipuladorPrefixo({ configuracao, registrarErro: semErro, executar: () => assert.fail('Não executar') })(m);
  assert.match(chat.respostas[0].content, /reffgirls — comandos/);
  assert.doesNotMatch(chat.respostas[0].content, /só você vê|painel para preencher/i);
  assert.equal(chat.respostas[0].components, undefined);
});

test('ban, falar e backupgeral sozinhos respondem com exemplo de uso, sem executar nem abrir formulário', async () => {
  for (const [nome, uso] of [['ban', 'r!ban @pessoa motivo'], ['falar', 'r!falar #canal texto'], ['backupgeral', 'r!backupgeral ID_DA_CATEGORIA']]) {
    const { m, chat } = mensagemNoChat(`r!${nome}`);
    await criarManipuladorPrefixo({ configuracao, registrarErro() {}, executar: () => assert.fail('Não executar') })(m);
    assert.equal(chat.respostas.length, 1);
    assert.ok(chat.respostas[0].content.includes(uso));
    assert.equal(chat.respostas[0].components, undefined);
    assert.deepEqual(chat.soltas, []);
  }
});

test('falar publica no canal escolhido e confirma na resposta ao comando', async () => {
  const { m, chat } = mensagemNoChat('r!falar <#123456789012345678> oi @everyone');
  m.author.id = ID_CRIADOR;
  const envios = [];
  const canal = { id: '123456789012345678', guildId: 'servidor', type: 0, permissionsFor: () => ({ has: () => true }),
    send: async dados => { envios.push(dados); return { id: 'm' }; } };
  m.guild = { channels: { fetch: async () => canal }, members: { fetchMe: async () => ({}) } };
  await criarManipuladorPrefixo({ configuracao, registrarErro: semErro, executar: criarManipuladorFalar({ configuracao, registrarErro: semErro }) })(m);
  assert.equal(envios[0].content, 'oi @everyone');
  assert.deepEqual(envios[0].allowedMentions, { parse: [] });
  assert.equal(chat.respostas.length, 1);
  assert.match(chat.edicoes[0].content, /Mensagem enviada/);
});

test('falha inesperada troca o "Processando…" pelo aviso de erro', async () => {
  const { m, chat } = mensagemNoChat('r!canais');
  await criarManipuladorPrefixo({ configuracao, registrarErro() {}, executar: async interacao => {
    await interacao.deferReply();
    throw new Error('segredo interno');
  } })(m);
  assert.equal(chat.respostas.length, 1);
  assert.match(chat.edicoes[0].content, /Não consegui concluir o r!canais/);
  assert.doesNotMatch(chat.edicoes[0].content, /segredo/);
});

test('match continua público no canal e não usa DM nem para avisos', async () => {
  const { m, chat } = mensagemNoChat(`r!match ${alvo.id}`);
  await criarManipuladorPrefixo({ configuracao, registrarErro: semErro,
    executar: interacao => interacao.reply({ content: 'Escolha outra pessoa', flags: MessageFlags.Ephemeral }) })(m);
  assert.equal(chat.soltas[0].content, 'Escolha outra pessoa');
  assert.equal(chat.soltas[0].flags, undefined);
});

test('recuperar recebe o limite de upload do nível do servidor', () => {
  for (const [premiumTier, megas] of [[0, 10], [2, 50], [3, 100]]) {
    const { m } = mensagemNoChat('');
    m.guild.premiumTier = premiumTier;
    assert.equal(criarRespostaMensagem(m, 'recuperar', {}).attachmentSizeLimit, megas * 1024 * 1024);
  }
});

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
  await receber(m);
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
  const { m, chat } = mensagemNoChat(`r!ban <@${alvo.id}> spam`);
  m.guild.roles = { fetch: async () => {} };
  m.guild.members = { fetch: async () => ({ permissions: { has: () => false } }),
    ban: () => assert.fail('Autor sem permissão não pode banir') };
  await criarManipuladorPrefixo({ configuracao, registrarErro: semErro, executar: criarManipuladorBan({ configuracao, registrarErro: semErro }) })(m);
  assert.match(chat.edicoes[0].content, /permissão Banir Membros/);
});

test('migração remove somente comandos de barra conhecidos, preservando outros', async () => {
  const removidos = [];
  const criar = (name, type = 1) => ({ name, type, delete: async () => removidos.push(name) });
  const gerenciador = { fetch: async () => new Map([['ban', criar('ban')], ['saldo', criar('saldo')], ['cargo', criar('cargo')], ['outro', criar('outro')], ['menu', criar('match', 2)]]) };
  await removerComandosBarra({ guilds: { fetch: async () => ({ commands: gerenciador }) },
    application: { commands: { fetch: async () => new Map([['match', criar('match')]]) } } }, { idServidor: 'servidor' });
  assert.deepEqual(removidos, ['ban', 'saldo', 'cargo', 'match']);
});

test('erro de argumento explica o que falta; erro interno não culpa os argumentos nem a DM', async () => {
  const enviar = async (content, executar = () => assert.fail('Não executar'), extra = {}) => {
    const { m, chat } = mensagemNoChat(content, extra);
    await criarManipuladorPrefixo({ configuracao, executar, registrarErro: () => {} })(m);
    assert.equal(chat.respostas.length, 1);
    assert.deepEqual(chat.soltas, []);
    return chat.respostas[0].content;
  };
  for (const removido of ['saldo', 'cargo', 'cargo nome:x']) assert.match(await enviar(`r!${removido}`), /Comando desconhecido/);
  assert.match(await enviar('r!match'), /Falta informar a pessoa[^]*r!match @pessoa/);
  assert.match(await enviar('r!canais agora'), /não leva nada depois do nome[^]*`r!canais`/);
  const desconhecido = { users: { fetch: async () => { throw Object.assign(new Error('Unknown User'), { code: 10013 }); } } };
  assert.match(await enviar(`r!match ${alvo.id}`, undefined, { client: desconhecido }), /Não encontrei essa pessoa/);
  const interno = await enviar(`r!match ${alvo.id}`, async () => { throw new Error('segredo interno'); });
  assert.match(interno, /Não consegui concluir o r!match/);
  assert.doesNotMatch(interno, /segredo|argumentos|diretas/);
});

test('com DM fechada, r!ig com mídia confirma no chat', async () => {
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
});
