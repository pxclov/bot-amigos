import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { criarConfirmacoes } from '../src/comando-privado.js';

const esperar = ms => new Promise(resolver => setTimeout(resolver, ms));

async function cenario({ prazo, falhaAviso, falhaClique } = {}) {
  const c = { confirmados: 0, avisos: [], edicoes: [], atualizacoes: [], respostas: [], erros: [] };
  const confirmacoes = criarConfirmacoes({ registrarErro: (_, erro) => c.erros.push(erro), prazo });
  const interacao = { id: '123', user: { id: 'autor' }, reply: async dados => {
    c.avisos.push(dados);
    return { edit: async novos => { if (falhaAviso) throw falhaAviso; c.edicoes.push(novos); } };
  } };
  await confirmacoes.abrir({ interacao, conteudo: 'Apagar?', rotulo: 'Apagar', cancelado: 'Cancelado.', expirado: 'Expirou.',
    aoConfirmar: async () => { c.confirmados++; } });
  c.botoes = c.avisos[0].components[0].toJSON().components;
  c.clicar = (indice, extra = {}) => confirmacoes.aoInteragir({ customId: c.botoes[indice].custom_id, user: { id: 'autor' },
    update: async dados => { if (falhaClique) throw falhaClique; c.atualizacoes.push(dados); }, reply: async dados => c.respostas.push(dados), ...extra });
  return c;
}

test('confirmação mostra a ação e Cancelar, sem mencionar ninguém', async () => {
  const c = await cenario();
  assert.deepEqual(c.botoes.map(botao => botao.label), ['Apagar', 'Cancelar']);
  assert.deepEqual(c.avisos[0].allowedMentions, { parse: [] });
  await c.clicar(1);
});

test('só o autor confirma ou cancela; o clique de outra pessoa não gasta o pedido', async () => {
  const c = await cenario();
  for (const botao of [0, 1]) await c.clicar(botao, { user: { id: 'outro' } });
  assert.equal(c.confirmados, 0);
  assert.deepEqual(c.atualizacoes, []);
  assert.ok(c.respostas.every(dados => /Só quem enviou/.test(dados.content) && dados.flags === MessageFlags.Ephemeral));
  await c.clicar(0);
  assert.equal(c.confirmados, 1);
});

test('cliques simultâneos e repetidos executam uma vez e os botões saem', async () => {
  const c = await cenario();
  await Promise.all([c.clicar(0), c.clicar(0), c.clicar(1)]);
  await c.clicar(0);
  assert.equal(c.confirmados, 1);
  assert.deepEqual(c.atualizacoes, [{ content: 'Processando…', components: [], allowedMentions: { parse: [] } }]);
  assert.equal(c.respostas.length, 3);
});

test('cancelar não executa e tira os botões', async () => {
  const c = await cenario();
  await c.clicar(1);
  await c.clicar(0);
  assert.equal(c.confirmados, 0);
  assert.equal(c.atualizacoes[0].content, 'Cancelado.');
  assert.deepEqual(c.atualizacoes[0].components, []);
});

test('expirar não executa, tira os botões e recusa cliques atrasados', async () => {
  const c = await cenario({ prazo: 5 });
  await esperar(30);
  assert.equal(c.edicoes[0].content, 'Expirou.');
  assert.deepEqual(c.edicoes[0].components, []);
  await c.clicar(0);
  assert.equal(c.confirmados, 0);
  assert.match(c.respostas[0].content, /não está mais ativa/);
});

test('depois do clique o prazo não altera mais a mensagem', async () => {
  const c = await cenario({ prazo: 10 });
  await c.clicar(0);
  await esperar(30);
  assert.deepEqual(c.edicoes, []);
});

test('expirar em um canal ou mensagem que já sumiu não vira erro no terminal', async () => {
  const c = await cenario({ prazo: 5, falhaAviso: Object.assign(new Error('sumiu'), { code: 10008 }) });
  await esperar(30);
  assert.deepEqual(c.erros, []);
});

test('se o Discord recusar o clique, nada é executado', async () => {
  const c = await cenario({ falhaClique: new Error('rede') });
  await c.clicar(0);
  assert.equal(c.confirmados, 0);
  assert.equal(c.erros.length, 1);
  assert.match(c.edicoes[0].content, /Nada foi feito/);
  assert.deepEqual(c.edicoes[0].components, []);
});

test('botões de outros recursos passam adiante', async () => {
  const confirmacoes = criarConfirmacoes({ registrarErro() {} });
  assert.equal(await confirmacoes.aoInteragir({ customId: 'ig:curtir:1' }), false);
  assert.equal(await confirmacoes.aoInteragir({}), false);
});
