import test from 'node:test';
import assert from 'node:assert/strict';
import { Collection, MessageFlags } from 'discord.js';
import { criarComandosPrivados } from '../src/comando-privado.js';
import { criarManipuladorPrefixo } from '../src/prefixo.js';
import { criarManipuladorFalar, ID_CRIADOR } from '../src/falar.js';

const configuracao = { idServidor: 'servidor' };
const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function cenario(content, executar, prazo) {
  const c = { chat: [], apagadas: [], respostas: [], formularios: [], dms: [], erros: [], execucoes: [] };
  const registrarErro = (contexto, erro) => c.erros.push(`${contexto}: ${erro.message}`);
  const autor = { id: ID_CRIADOR, send: async dados => c.dms.push(dados) };
  const guild = { channels: { fetch: async id => ({ id, type: 0 }) } };
  const mensagem = { id: '123', guildId: 'servidor', guild, author: autor, client: {}, attachments: new Map(), content,
    channel: { send: async dados => { c.chat.push(dados); return { delete: async () => c.apagadas.push('botao') }; } },
    delete: async () => c.apagadas.push('comando') };
  const privados = criarComandosPrivados({ registrarErro, prazo });
  c.receber = () => criarManipuladorPrefixo({ configuracao, registrarErro, privados,
    executar: executar ?? (async interacao => { c.execucoes.push(interacao); await interacao.deferReply(); }) })(mensagem);
  c.interagir = (extra = {}) => {
    const interacao = { customId: 'cmd:abrir:123', user: autor, guild, guildId: 'servidor', channelId: 'canal', deferred: false, replied: false,
      reply: async dados => { interacao.replied = true; c.respostas.push(dados); },
      deferReply: async dados => { interacao.deferred = true; c.respostas.push(dados); },
      editReply: async dados => c.respostas.push(dados), showModal: async modal => c.formularios.push(modal.toJSON()), ...extra };
    return privados.aoInteragir(interacao);
  };
  return c;
}

test('comando só roda após o clique do autor, em privado, e some do chat', async () => {
  for (const comando of ['nuke', 'canais', 'backup', 'recuperar', 'falar <#123456789012345678> oi', 'backupgeral 123456789012345678']) {
    const c = cenario(`r!${comando}`);
    await c.receber();
    assert.equal(c.execucoes.length, 0);
    assert.equal(c.chat.length, 1);
    assert.deepEqual(c.apagadas, ['comando']);
    await c.interagir({ user: { id: 'outro' } });
    assert.match(c.respostas[0].content, /Só quem enviou/);
    assert.equal(c.execucoes.length, 0);
    await Promise.all([c.interagir(), c.interagir()]);
    assert.equal(c.execucoes.length, 1);
    assert.equal(c.execucoes[0].commandName, comando.split(' ')[0]);
    assert.deepEqual(c.apagadas, ['comando', 'botao']);
    assert.ok(c.respostas.every(dados => dados.flags === MessageFlags.Ephemeral));
    assert.deepEqual(c.erros, []);
  }
});

test('ajuda aparece só para quem pediu', async () => {
  const c = cenario('r!ajuda');
  await c.receber();
  assert.doesNotMatch(c.chat[0].content, /comandos\*\*/);
  await c.interagir();
  assert.match(c.respostas[0].content, /reffgirls — comandos/);
  assert.equal(c.respostas[0].flags, MessageFlags.Ephemeral);
});

test('falar sozinho abre o formulário e publica o que foi preenchido', async () => {
  const envios = [];
  const canal = { id: '9', guildId: 'servidor', type: 0, permissionsFor: () => ({ has: () => true }),
    send: async dados => { envios.push(dados); return { id: 'm' }; } };
  const c = cenario('r!falar', criarManipuladorFalar({ configuracao, registrarErro: (_, erro) => { throw erro; } }));
  await c.receber();
  await c.interagir();
  const [canalCampo, textoCampo] = c.formularios[0].components.map(item => item.component);
  assert.deepEqual([canalCampo.type, canalCampo.channel_types, textoCampo.type, textoCampo.max_length], [8, [0], 4, 2000]);
  const guild = { channels: { fetch: async () => canal }, members: { fetchMe: async () => ({}) } };
  await c.interagir({ customId: 'cmd:form:123', guild, fields: {
    getSelectedChannels: () => new Collection([['9', canal]]), getTextInputValue: () => 'linha 1\nlinha 2' } });
  assert.equal(envios[0].content, 'linha 1\nlinha 2');
  assert.match(c.respostas.at(-1).content, /Mensagem enviada/);
});

test('ban e backupgeral usam seletores e campo opcional vazio vira null', async () => {
  const ban = cenario('r!ban');
  await ban.receber();
  await ban.interagir();
  assert.deepEqual(ban.formularios[0].components.map(item => [item.component.type, item.component.required]), [[5, true], [4, false]]);
  await ban.interagir({ customId: 'cmd:form:123', fields: {
    getSelectedUsers: () => new Collection([['7', { id: '7' }]]), getTextInputValue: () => '' } });
  assert.equal(ban.execucoes[0].options.getUser('usuario').id, '7');
  assert.equal(ban.execucoes[0].options.getString('motivo'), null);
  const geral = cenario('r!backupgeral');
  await geral.receber();
  await geral.interagir();
  assert.deepEqual(geral.formularios[0].components[0].component.channel_types, [4]);
  await geral.interagir({ customId: 'cmd:form:123', fields: { getSelectedChannels: () => new Collection([['8', { id: '8' }]]) } });
  assert.equal(geral.execucoes[0].options.getString('categoria_id'), '8');
});

test('botão expira sozinho e avisa quem clicar depois', async () => {
  const c = cenario('r!nuke', undefined, 5);
  await c.receber();
  await esperar(30);
  assert.deepEqual(c.apagadas, ['comando', 'botao']);
  await c.interagir();
  assert.match(c.respostas[0].content, /não está mais ativo/);
  assert.equal(c.execucoes.length, 0);
});

test('resposta privada perdida confirma por DM; outras falhas não', async () => {
  const executar = async interacao => { await interacao.deferReply(); await interacao.editReply({ content: 'Concluído' }); };
  for (const [code, dms] of [[50027, 1], [10003, 1], [50013, 0]]) {
    const c = cenario('r!nuke', executar);
    await c.receber();
    await c.interagir({ editReply: async () => { throw Object.assign(new Error('falhou'), { code }); } });
    assert.equal(c.dms.length, dms);
    if (dms) assert.equal(c.dms[0].content, 'Concluído');
  }
});

test('botões de outros recursos passam adiante', async () => {
  assert.equal(await cenario('r!nuke').interagir({ customId: 'ig:curtir:1' }), false);
});
