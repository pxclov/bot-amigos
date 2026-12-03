import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, PermissionFlagsBits } from 'discord.js';
import { criarManipuladorComandos } from '../src/comandos.js';

const AGORA = Date.now();
const configuracao = { idServidor: 'servidor' };

function prepararCenario({ quantidade = 0, permitir = true } = {}) {
  const historico = new Map();
  const apagadas = [];
  const lotes = [];
  const consultas = [];
  const avisos = [];
  const registros = [];
  const erros = [];
  const canal = {
    id: 'canal',
    permissionsFor: () => ({ has: permissoes => {
      verificar.ok(permissoes.includes(PermissionFlagsBits.ManageMessages));
      verificar.ok(permissoes.includes(PermissionFlagsBits.ReadMessageHistory));
      return permitir;
    } }),
    send: async dados => avisos.push(dados),
    messages: { fetch: async opcoes => {
      consultas.push(opcoes);
      verificar.equal(opcoes.cache, false);
      const pagina = [...historico.values()].filter(mensagem => BigInt(mensagem.id) < BigInt(opcoes.before))
        .sort((primeira, segunda) => BigInt(primeira.id) > BigInt(segunda.id) ? -1 : 1)
        .slice(0, opcoes.limit);
      return new Collection(pagina.map(mensagem => [mensagem.id, mensagem]));
    } },
    bulkDelete: async mensagens => {
      verificar.ok(mensagens.length >= 2 && mensagens.length <= 100);
      verificar.ok(mensagens.every(mensagem => mensagem.author.id === 'autor'));
      verificar.ok(mensagens.every(mensagem => mensagem.createdTimestamp > AGORA - 14 * 86400000));
      lotes.push(mensagens.map(mensagem => mensagem.id));
      for (const mensagem of mensagens) { historico.delete(mensagem.id); apagadas.push(mensagem.id); }
      return new Collection(mensagens.map(mensagem => [mensagem.id, mensagem]));
    },
  };
  function adicionarMensagem(id, idAutor = 'autor', dias = 0) {
    const mensagem = { id: String(id), author: { id: idAutor }, createdTimestamp: AGORA - dias * 86400000,
      delete: async () => { historico.delete(String(id)); apagadas.push(String(id)); } };
    historico.set(mensagem.id, mensagem);
    return mensagem;
  }
  for (let indice = 1; indice <= quantidade; indice++) adicionarMensagem(indice, indice % 2 ? 'autor' : 'outro');
  const comando = {
    id: '1000', guildId: 'servidor', content: 'cl', author: { id: 'autor', bot: false }, channel: canal,
    guild: { members: { me: {} } }, delete: async () => apagadas.push('1000'),
  };
  const executar = criarManipuladorComandos({ configuracao,
    enviarLog: async (dados, categoria) => registros.push({ dados, categoria }),
    registrarErro: (...argumentos) => erros.push(argumentos),
  });
  return { executar, comando, adicionarMensagem, canal, historico, apagadas, lotes, consultas, avisos, registros, erros };
}

testar('ambos os comandos sem barra removem apenas mensagens próprias e o comando', async () => {
  for (const conteudo of ['cl', 'tomalerda', '  CL  ', 'TOMALERDA']) {
    const cenario = prepararCenario({ quantidade: 8 });
    await cenario.executar({ ...cenario.comando, content: conteudo });
    verificar.deepEqual([...cenario.apagadas].sort(), ['1', '1000', '3', '5', '7']);
    verificar.ok([...cenario.historico.values()].every(mensagem => mensagem.author.id === 'outro'));
    verificar.equal(cenario.registros[0].categoria, 'limpeza');
    verificar.equal(cenario.registros[0].dados.fields[2].value, '5');
    verificar.equal(cenario.registros[0].dados.fields[3].value, conteudo.trim().toLowerCase());
    verificar.equal(cenario.avisos.length, 0);
  }
});

testar('percorre mais de 100 mensagens, inclusive páginas sem mensagens do autor', async () => {
  const cenario = prepararCenario();
  for (let indice = 1; indice <= 250; indice++) cenario.adicionarMensagem(indice, indice <= 120 ? 'autor' : 'outro');
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.apagadas.length, 121);
  verificar.equal(cenario.historico.size, 130);
  verificar.deepEqual(cenario.consultas.map(consulta => consulta.before), ['1000', '151', '51', '1']);
});

testar('apaga mensagens antigas individualmente e preserva mensagens posteriores ao comando', async () => {
  const cenario = prepararCenario();
  cenario.adicionarMensagem(1, 'autor', 90);
  cenario.adicionarMensagem(2, 'outro', 90);
  cenario.adicionarMensagem(3);
  cenario.adicionarMensagem(4);
  cenario.adicionarMensagem(1001);
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.lotes, [['4', '3']]);
  verificar.deepEqual(cenario.apagadas, ['4', '3', '1', '1000']);
  verificar.ok(cenario.historico.has('1001'));
  verificar.ok(cenario.historico.has('2'));
});

testar('ignora frases, barra, menções, bots, webhooks, DMs e outros servidores', async () => {
  const cenario = prepararCenario({ quantidade: 5 });
  const variacoes = [
    ...['/cl', '/tomalerda', 'cl @outra_pessoa', 'oi tomalerda', 'cl 100'].map(content => ({ content })),
    { author: { id: 'autor', bot: true } }, { webhookId: 'webhook' }, { guildId: null }, { guildId: 'outro' },
  ];
  for (const variacao of variacoes) await cenario.executar({ ...cenario.comando, ...variacao });
  verificar.equal(cenario.apagadas.length, 0);
  verificar.equal(cenario.consultas.length, 0);
});

testar('sem permissão não consulta nem apaga histórico e informa o problema', async () => {
  const cenario = prepararCenario({ quantidade: 5, permitir: false });
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.apagadas.length, 0);
  verificar.equal(cenario.consultas.length, 0);
  verificar.match(cenario.avisos[0].content, /Gerenciar Mensagens/);
});

testar('ignora uma segunda limpeza simultânea do mesmo autor no canal', async () => {
  const cenario = prepararCenario();
  let liberar;
  const bloqueio = new Promise(resolver => { liberar = resolver; });
  const consultar = cenario.canal.messages.fetch;
  let chamadas = 0;
  cenario.canal.messages.fetch = async opcoes => { chamadas++; await bloqueio; return consultar(opcoes); };
  const primeira = cenario.executar(cenario.comando);
  await cenario.executar(cenario.comando);
  verificar.equal(chamadas, 1);
  liberar();
  await primeira;
  verificar.deepEqual(cenario.apagadas, ['1000']);
});

testar('falha parcial não anuncia sucesso e libera o usuário para tentar novamente', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  const consultar = cenario.canal.messages.fetch;
  cenario.canal.messages.fetch = async () => { throw new Error('Sem acesso'); };
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.registros.length, 0);
  verificar.match(cenario.avisos[0].content, /interrompida/);
  cenario.canal.messages.fetch = consultar;
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.registros.length, 1);
});

testar('mensagem já apagada não interrompe a limpeza', async () => {
  const cenario = prepararCenario();
  cenario.adicionarMensagem(1, 'autor', 90).delete = async () => { throw Object.assign(new Error('Já apagada'), { code: 10008 }); };
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.erros.length, 0);
  verificar.equal(cenario.registros[0].dados.fields[2].value, '1');
});

testar('lote que ultrapassou 14 dias é apagado individualmente', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  cenario.canal.bulkDelete = async () => { throw Object.assign(new Error('Lote antigo'), { code: 50034 }); };
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['3', '1', '1000']);
  verificar.equal(cenario.erros.length, 0);
});

testar('funciona sem exclusão em lote e mantém o escopo no canal recebido', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  delete cenario.canal.bulkDelete;
  cenario.canal.id = 'thread';
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['3', '1', '1000']);
  verificar.equal(cenario.registros[0].dados.fields[1].value, '<#thread>');
});

testar('preserva avisos do sistema e a mensagem de abertura de uma thread', async () => {
  const cenario = prepararCenario();
  cenario.canal.id = '1';
  cenario.canal.isThread = () => true;
  cenario.adicionarMensagem(1);
  cenario.adicionarMensagem(2).system = true;
  cenario.adicionarMensagem(3);
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['3', '1000']);
  verificar.equal(cenario.historico.size, 2);
});
