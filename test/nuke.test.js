import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { criarManipuladorNuke } from '../src/nuke.js';

function contexto({ falhas = {} } = {}) {
  const c = { acoes: [], respostas: [], noNovo: [], logs: [], erros: [], admin: true, permissoesBot: true, existe: true };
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
  const executar = criarManipuladorNuke({ configuracao: { idServidor: 'servidor' }, enviarLog: async (dados, categoria) => c.logs.push({ dados, categoria }),
    registrarErro: (contexto, erro) => c.erros.push(`${contexto}: ${erro.message}`) });
  const recusar = nome => async () => assert.fail(`Não usar ${nome}`);
  c.pedir = (extra = {}) => executar({ id: '1', guildId: 'servidor', user: { id: 'autor' }, channelId: 'canal', guild,
    deferReply: recusar('deferReply'), editReply: recusar('editReply'),
    reply: async dados => { c.acoes.push('resposta'); if (!c.existe) throw Object.assign(new Error('Unknown Channel'), { code: 10003 }); c.respostas.push(dados); }, ...extra });
  return c;
}

test('r!nuke de um administrador executa na hora e só fala no canal novo', async () => {
  const c = contexto();
  await c.pedir();
  assert.deepEqual(c.acoes, ['clone', 'posicao', 'delete', 'aviso']);
  assert.deepEqual(c.respostas, []);
  assert.deepEqual(c.noNovo, [{ content: '🗑️ Canal recriado por <@autor>.', allowedMentions: { parse: [] } }]);
  assert.deepEqual(c.erros, []);
});

test('o log de nuke guarda quem executou e os dois canais', async () => {
  const c = contexto();
  await c.pedir();
  assert.equal(c.logs.length, 1);
  assert.equal(c.logs[0].categoria, 'nuke');
  assert.equal(c.logs[0].dados.responsavel.id, 'autor');
  assert.deepEqual(c.logs[0].dados.fields.map(campo => campo.value), ['canal', 'novo']);
});

test('sem administrador, sem permissão do bot, em outro servidor ou outro tipo de canal nada muda', async () => {
  const casos = [[c => { c.admin = false; }, /Somente administradores/], [c => { c.permissoesBot = false; }, /O bot precisa/],
    [c => { c.canal.type = ChannelType.GuildVoice; }, /canal de texto comum/]];
  for (const [mudar, texto] of casos) {
    const c = contexto();
    mudar(c);
    await c.pedir();
    assert.deepEqual(c.acoes, ['resposta']);
    assert.match(c.respostas[0].content, texto);
    assert.equal(c.respostas[0].components, undefined);
  }
  const outro = contexto();
  await outro.pedir({ guildId: 'outro' });
  assert.deepEqual(outro.acoes, []);
});

test('comandos simultâneos ou repetidos depois criam uma cópia só', async () => {
  const c = contexto();
  await Promise.all([c.pedir(), c.pedir()]);
  assert.match(c.respostas[0].content, /em andamento/);
  await c.pedir(); // O canal antigo já não existe.
  assert.equal(c.acoes.filter(acao => acao === 'clone').length, 1);
  assert.equal(c.acoes.filter(acao => acao === 'delete').length, 1);
});

test('uma recusa libera o canal para a próxima tentativa', async () => {
  const c = contexto();
  c.permissoesBot = false;
  await c.pedir();
  c.permissoesBot = true;
  await c.pedir();
  assert.equal(c.acoes.filter(acao => acao === 'delete').length, 1);
});

test('falhas parciais dizem o que aconteceu e não repetem a operação', async () => {
  const casos = {
    clone: [['clone'], /Nada foi apagado/],
    posicao: [['clone', 'posicao'], /cópia <#novo>[^]*canal original não foi apagado/],
    delete: [['clone', 'posicao', 'delete'], /cópia <#novo>[^]*não consegui confirmar se o canal antigo foi apagado/],
  };
  for (const [etapa, [acoes, texto]] of Object.entries(casos)) {
    const c = contexto({ falhas: { [etapa]: new Error('falha') } });
    await c.pedir();
    assert.deepEqual(c.acoes, [...acoes, 'resposta']);
    assert.match(c.respostas[0].content, texto);
    assert.deepEqual(c.logs, []);
  }
});

test('se o canal antigo sumir durante a exclusão, a falha é contada no canal novo', async () => {
  const c = contexto({ falhas: { delete: new Error('tempo esgotado') } });
  const apagar = c.canal.delete;
  c.canal.delete = async () => { c.existe = false; return apagar(); };
  await c.pedir();
  assert.match(c.noNovo[0].content, /não consegui confirmar se o canal antigo foi apagado/);
});

test('sem conseguir avisar no canal novo, registra que o canal foi recriado', async () => {
  const c = contexto({ falhas: { aviso: new Error('sem acesso') } });
  await c.pedir();
  assert.equal(c.acoes.filter(acao => acao === 'aviso').length, 1);
  assert.match(c.erros.join('\n'), /novo[^]*sem acesso/);
});
