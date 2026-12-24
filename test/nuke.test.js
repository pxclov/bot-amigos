import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { criarManipuladorNuke } from '../src/nuke.js';

function contexto({ admin = true, falhaClone = false } = {}) {
  const acoes = [];
  const novo = { id: 'novo', setPosition: async () => acoes.push('posicao'), send: async () => acoes.push('aviso') };
  const canal = { id: 'canal', type: ChannelType.GuildText, rawPosition: 3,
    permissionsFor: () => ({ has: () => true }),
    clone: async () => { acoes.push('clone'); if (falhaClone) throw new Error('falha'); return novo; },
    delete: async () => acoes.push('delete') };
  const interacao = { guildId: 'servidor', user: { id: 'autor' }, channelId: 'canal',
    guild: { roles: { fetch: async () => {} }, members: {
      fetch: async () => ({ permissions: { has: permissao => admin && permissao === PermissionFlagsBits.Administrator } }),
      fetchMe: async () => ({ permissions: { has: () => true } }) }, channels: { fetch: async () => canal } },
    deferReply: async () => {}, editReply: async () => acoes.push('resposta') };
  return { interacao, acoes };
}
test('nuke recusa membro sem administrador', async () => {
  const { interacao, acoes } = contexto({ admin: false });
  await criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, registrarErro() {} })(interacao);
  assert.deepEqual(acoes, ['resposta']);
});
test('nuke clona antes de excluir e confirma no canal novo', async () => {
  const { interacao, acoes } = contexto();
  await criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, registrarErro() {} })(interacao);
  assert.ok(acoes.indexOf('clone') < acoes.indexOf('delete'));
  assert.ok(acoes.includes('aviso'));
});
test('falha na clonagem mantém o canal original', async () => {
  const { interacao, acoes } = contexto({ falhaClone: true });
  await criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, registrarErro() {} })(interacao);
  assert.ok(!acoes.includes('delete'));
});

test('sem Gerenciar Canais ou em outro servidor, nuke não clona', async () => {
  const { interacao, acoes } = contexto();
  interacao.guild.members.fetchMe = async () => ({ permissions: { has: () => false } });
  const executar = criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, registrarErro() {} });
  await executar(interacao);
  await executar({ ...interacao, guildId: 'outro' });
  assert.ok(!acoes.includes('clone'));
});

test('nukes simultâneos criam apenas uma cópia', async () => {
  const { interacao, acoes } = contexto();
  const executar = criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, registrarErro() {} });
  await Promise.all([executar(interacao), executar(interacao)]);
  assert.equal(acoes.filter(acao => acao === 'clone').length, 1);
  assert.equal(acoes.filter(acao => acao === 'delete').length, 1);
});
