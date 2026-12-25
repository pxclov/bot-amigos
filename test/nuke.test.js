import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { criarManipuladorNuke } from '../src/nuke.js';

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

function contexto({ falhas = {}, prazo } = {}) {
  const c = { acoes: [], textos: [], avisos: [], noNovo: [], erros: [], admin: true, permissoesBot: true, existe: true };
  const agir = nome => { c.acoes.push(nome); if (falhas[nome]) throw falhas[nome]; };
  const novo = { id: 'novo', setPosition: async () => agir('posicao'),
    send: async dados => { agir('aviso'); c.noNovo.push(dados); } };
  c.canal = { id: 'canal', type: ChannelType.GuildText, rawPosition: 3, permissionsFor: () => ({ has: () => c.permissoesBot }),
    clone: async () => { agir('clone'); return novo; }, delete: async () => { agir('delete'); c.existe = false; } };
  const guild = { roles: { fetch: async () => {} }, members: {
    fetch: async ({ force }) => { assert.equal(force, true);
      return { permissions: { has: permissao => c.admin && permissao === PermissionFlagsBits.Administrator } }; },
    fetchMe: async () => ({ permissions: { has: () => c.permissoesBot } }) },
  channels: { fetch: async (_, { force } = {}) => { assert.equal(force, true);
    if (!c.existe) throw Object.assign(new Error('Unknown Channel'), { code: 10003 });
    return c.canal; } } };
  const nuke = criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, prazo, registrarErro: (contexto, erro) => c.erros.push(`${contexto}: ${erro.message}`) });
  let proximo = 0;
  c.pedir = async (extra = {}) => {
    const interacao = { id: String(++proximo), guildId: 'servidor', user: { id: 'autor' }, channelId: 'canal', guild,
      reply: async dados => { c.avisos.push(dados); return { edit: async novos => c.textos.push(novos.content) }; }, ...extra };
    await nuke.aoExecutar(interacao);
    const botoes = c.avisos.at(-1)?.components?.[0].toJSON().components;
    return (indice, usuario = 'autor') => nuke.aoInteragir({ customId: botoes[indice].custom_id, user: { id: usuario }, guildId: 'servidor', guild,
      update: async dados => c.textos.push(dados.content), reply: async dados => c.textos.push(dados.content),
      editReply: async dados => { if (!c.existe) throw Object.assign(new Error('Unknown Channel'), { code: 10003 }); c.textos.push(dados.content); } });
  };
  return c;
}

test('r!nuke só avisa e pede confirmação; nada muda antes do clique', async () => {
  const c = contexto();
  const clicar = await c.pedir();
  assert.match(c.avisos[0].content, /apagar[^]*histórico[^]*recri/i);
  assert.deepEqual(c.avisos[0].components[0].toJSON().components.map(botao => botao.label), ['Apagar histórico', 'Cancelar']);
  assert.deepEqual(c.acoes, []);
  await clicar(1);
  await clicar(0);
  assert.deepEqual(c.acoes, []);
});

test('sem administrador, sem permissão do bot, em outro servidor ou outro tipo de canal não há botões', async () => {
  const casos = [[c => { c.admin = false; }, /Somente administradores/], [c => { c.permissoesBot = false; }, /O bot precisa/],
    [c => { c.canal.type = ChannelType.GuildVoice; }, /canal de texto comum/]];
  for (const [mudar, texto] of casos) {
    const c = contexto();
    mudar(c);
    await c.pedir();
    assert.equal(c.avisos.length, 1);
    assert.match(c.avisos[0].content, texto);
    assert.equal(c.avisos[0].components, undefined);
  }
  const outro = contexto();
  await outro.pedir({ guildId: 'outro' });
  assert.deepEqual(outro.avisos, []);
});

test('confirmado, clona antes de excluir e confirma somente no canal novo', async () => {
  const c = contexto();
  await (await c.pedir())(0);
  assert.deepEqual(c.acoes, ['clone', 'posicao', 'delete', 'aviso']);
  assert.match(c.noNovo[0].content, /histórico anterior foi apagado[^]*novo ID/);
  assert.deepEqual(c.noNovo[0].allowedMentions, { parse: [] });
  assert.deepEqual(c.textos, ['Processando…']);
  assert.deepEqual(c.erros, []);
});

test('clique de outra pessoa não executa', async () => {
  const c = contexto();
  await (await c.pedir())(0, 'outro');
  assert.deepEqual(c.acoes, []);
});

test('perder a permissão entre o aviso e o clique impede o nuke', async () => {
  for (const [campo, texto] of [['admin', /Somente administradores/], ['permissoesBot', /O bot precisa/]]) {
    const c = contexto();
    const clicar = await c.pedir();
    c[campo] = false;
    await clicar(0);
    assert.deepEqual(c.acoes, []);
    assert.match(c.textos.at(-1), texto);
  }
});

test('expirar não altera o canal', async () => {
  const c = contexto({ prazo: 5 });
  const clicar = await c.pedir();
  await esperar(30);
  assert.match(c.textos[0], /Nada foi apagado/);
  await clicar(0);
  assert.deepEqual(c.acoes, []);
});

test('cliques repetidos e dois pedidos no mesmo canal criam uma cópia só', async () => {
  const c = contexto();
  const primeiro = await c.pedir();
  const segundo = await c.pedir();
  await Promise.all([primeiro(0), primeiro(0), segundo(0)]);
  assert.equal(c.acoes.filter(acao => acao === 'clone').length, 1);
  assert.equal(c.acoes.filter(acao => acao === 'delete').length, 1);
  const depois = contexto();
  const a = await depois.pedir();
  const b = await depois.pedir();
  await a(0);
  await b(0);
  assert.equal(depois.acoes.filter(acao => acao === 'clone').length, 1);
});

test('falhas parciais dizem o que aconteceu e não repetem a operação', async () => {
  const casos = {
    clone: [['clone'], /não solicitei a exclusão/],
    posicao: [['clone', 'posicao'], /cópia <#novo>[^]*canal original não foi apagado/],
    delete: [['clone', 'posicao', 'delete'], /cópia <#novo>[^]*não consegui confirmar a exclusão/],
  };
  for (const [etapa, [acoes, texto]] of Object.entries(casos)) {
    const c = contexto({ falhas: { [etapa]: new Error('falha') } });
    const clicar = await c.pedir();
    await clicar(0);
    await clicar(0);
    assert.deepEqual(c.acoes, acoes);
    assert.ok(c.textos.some(item => texto.test(item)), etapa);
  }
});

test('se o canal antigo sumir durante a exclusão, a falha é contada no canal novo', async () => {
  const c = contexto({ falhas: { delete: new Error('tempo esgotado') } });
  const clicar = await c.pedir();
  const apagar = c.canal.delete;
  c.canal.delete = async () => { c.existe = false; return apagar(); };
  await clicar(0);
  assert.match(c.noNovo[0].content, /não consegui confirmar a exclusão/);
});

test('sem conseguir avisar no canal novo, registra que o canal foi recriado', async () => {
  const c = contexto({ falhas: { aviso: new Error('sem acesso') } });
  await (await c.pedir())(0);
  assert.equal(c.acoes.filter(acao => acao === 'aviso').length, 1);
  assert.match(c.erros.join('\n'), /novo[^]*sem acesso/);
});
