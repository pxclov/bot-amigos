import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, PermissionFlagsBits } from 'discord.js';
import { after } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarManipuladorComandos } from '../src/comandos.js';
import { criarControleBloqueios } from '../src/bloqueios.js';

const AGORA = Date.now();
const configuracao = { idServidor: 'servidor' };
const pastaTemporaria = mkdtempSync(join(tmpdir(), 'reffgirls-comandos-'));
after(() => rmSync(pastaTemporaria, { recursive: true, force: true }));

function prepararCenario({ quantidade = 0, permitir = true, idAutor = 'autor', agora = () => AGORA, bloqueios } = {}) {
  const historico = new Map();
  const apagadas = [];
  const lotes = [];
  const consultas = [];
  const avisos = [];
  const registros = [];
  const erros = [];
  const arquivos = [];
  const recebidas = new Map();
  const canal = {
    id: 'canal',
    permissionsFor: () => ({ has: permissoes => {
      verificar.ok(permissoes.includes(PermissionFlagsBits.ManageMessages));
      verificar.ok(permissoes.includes(PermissionFlagsBits.ReadMessageHistory));
      return permitir;
    } }),
    send: async dados => avisos.push(dados),
    messages: { fetch: async opcoes => {
      verificar.equal(opcoes.cache, false);
      if (opcoes.message) return historico.get(opcoes.message) ?? recebidas.get(opcoes.message);
      consultas.push(opcoes);
      const pagina = [...historico.values()].filter(mensagem => BigInt(mensagem.id) < BigInt(opcoes.before))
        .sort((primeira, segunda) => BigInt(primeira.id) > BigInt(segunda.id) ? -1 : 1)
        .slice(0, opcoes.limit);
      return new Collection(pagina.map(mensagem => [mensagem.id, mensagem]));
    }, delete: async id => historico.get(id).delete() },
    bulkDelete: async ids => {
      const mensagens = ids.map(id => historico.get(id));
      verificar.ok(mensagens.length >= 2 && mensagens.length <= 100);
      verificar.ok(mensagens.every(mensagem => mensagem.author.id === idAutor));
      verificar.ok(mensagens.every(mensagem => mensagem.createdTimestamp > AGORA - 14 * 86400000));
      lotes.push(mensagens.map(mensagem => mensagem.id));
      for (const mensagem of mensagens) { historico.delete(mensagem.id); apagadas.push(mensagem.id); }
      return new Collection(mensagens.map(mensagem => [mensagem.id, mensagem]));
    },
  };
  function adicionarMensagem(id, autorMensagem = idAutor, dias = 0) {
    const mensagem = { id: String(id), content: `texto ${id}`, author: { id: autorMensagem }, createdTimestamp: AGORA - dias * 86400000,
      delete: async () => { historico.delete(String(id)); apagadas.push(String(id)); } };
    historico.set(mensagem.id, mensagem);
    return mensagem;
  }
  for (let indice = 1; indice <= quantidade; indice++) adicionarMensagem(indice, indice % 2 ? idAutor : 'outro');
  const comando = {
    id: '1000', guildId: 'servidor', content: 'cl', author: { id: idAutor, bot: false }, channel: canal,
    createdTimestamp: AGORA, guild: { id: 'servidor', name: 'reffgirls', members: { me: {} } }, delete: async () => apagadas.push('1000'),
  };
  // Aqui o destino do TXT sempre aceita; as recusas estão em limpeza.test.js.
  const enviarLog = Object.assign(async (dados, categoria) => {
    (categoria === 'mensagens' ? arquivos : registros).push({ dados, categoria });
    return { ok: true };
  }, { motivoBloqueio: () => null });
  const manipular = criarManipuladorComandos({ configuracao, agora, bloqueios, enviarLog, pastaTemporaria,
    registrarErro: (...argumentos) => erros.push(argumentos),
  });
  const executar = mensagem => { recebidas.set(mensagem.id, mensagem); return manipular(mensagem); };
  return { executar, comando, adicionarMensagem, canal, historico, apagadas, lotes, consultas, avisos, registros, erros, arquivos };
}

testar('ambos os comandos sem barra removem apenas mensagens próprias e o comando', async () => {
  for (const conteudo of ['cl', 'tomalerda', '  CL  ', 'TOMALERDA', 'r!cl', 'r!tomalerda', ' R!CL ']) {
    const cenario = prepararCenario({ quantidade: 8 });
    await cenario.executar({ ...cenario.comando, content: conteudo });
    verificar.deepEqual([...cenario.apagadas].sort(), ['1', '1000', '3', '5', '7']);
    verificar.ok([...cenario.historico.values()].every(mensagem => mensagem.author.id === 'outro'));
    verificar.equal(cenario.registros[0].categoria, 'limpeza');
    verificar.equal(cenario.registros[0].dados.fields[1].value, '5');
    verificar.equal(cenario.registros[0].dados.fields[2].value, conteudo.trim().toLowerCase().replace(/^r!/, ''));
    verificar.equal(cenario.avisos.length, 0);
  }
});

testar('percorre mais de 100 mensagens, inclusive páginas sem mensagens do autor', async () => {
  const cenario = prepararCenario();
  for (let indice = 1; indice <= 250; indice++) cenario.adicionarMensagem(indice, indice <= 120 ? 'autor' : 'outro');
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.apagadas.length, 121);
  verificar.equal(cenario.historico.size, 130);
  verificar.deepEqual(cenario.consultas.map(consulta => consulta.before),
    ['1000', '151', '51', '1', '151', '51'], 'quatro páginas para selecionar e uma conferência em cada página com mensagens do autor');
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
  verificar.deepEqual(cenario.apagadas, ['1000', '4', '3', '1']);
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
  await cenario.executar({ ...cenario.comando,
    delete: async () => { throw Object.assign(new Error('Sem permissão'), { code: 50013 }); } });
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
  let avisarInicio;
  const iniciou = new Promise(resolver => { avisarInicio = resolver; });
  cenario.canal.messages.fetch = async opcoes => { chamadas++; avisarInicio(); await bloqueio; return consultar(opcoes); };
  const primeira = cenario.executar(cenario.comando);
  await iniciou;
  await cenario.executar({ ...cenario.comando, id: '1001', delete: async () => cenario.apagadas.push('1001') });
  verificar.equal(chamadas, 1);
  verificar.deepEqual(cenario.apagadas, []);
  verificar.match(cenario.avisos[0].content, /anterior ainda não terminou/);
  liberar();
  await primeira;
  verificar.deepEqual(cenario.apagadas, ['1000']);
});

testar('se o histórico não puder ser lido, nem a mensagem do comando é apagada', async () => {
  for (const content of ['cl', 'tomalerda', 'eliefi']) {
    const cenario = prepararCenario({ quantidade: 3, idAutor: '1390601734132596837' });
    cenario.canal.messages.fetch = async () => { throw new Error('Sem acesso'); };
    await cenario.executar({ ...cenario.comando, content });
    verificar.deepEqual(cenario.apagadas, []);
    verificar.equal(cenario.arquivos.length, 0);
    verificar.match(cenario.avisos[0].content, /falhou e nada foi apagado/);
  }
});

testar('falha ao apagar o comando é contada e não impede o resto da limpeza', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  await cenario.executar({ ...cenario.comando, delete: async () => { throw new Error('Falha de rede'); } });
  verificar.deepEqual(cenario.apagadas, ['3', '1']);
  verificar.equal(cenario.erros.length, 1);
  verificar.equal(cenario.registros[0].dados.fields[1].value, '2');
  verificar.match(cenario.avisos[0].content, /1 mensagem/);
});

testar('falha parcial não anuncia sucesso e libera o usuário para tentar novamente', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  const consultar = cenario.canal.messages.fetch;
  cenario.canal.messages.fetch = async () => { throw new Error('Sem acesso'); };
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.registros.length, 0);
  verificar.match(cenario.avisos[0].content, /falhou|parou no meio/);
  cenario.canal.messages.fetch = consultar;
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.registros.length, 1);
});

testar('mensagem já apagada não interrompe a limpeza', async () => {
  const cenario = prepararCenario();
  cenario.adicionarMensagem(1, 'autor', 90).delete = async () => { throw Object.assign(new Error('Já apagada'), { code: 10008 }); };
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.erros.length, 0);
  verificar.equal(cenario.registros[0].dados.fields[1].value, '1');
});

testar('lote que ultrapassou 14 dias é apagado individualmente', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  cenario.canal.bulkDelete = async () => { throw Object.assign(new Error('Lote antigo'), { code: 50034 }); };
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['1000', '3', '1']);
  verificar.equal(cenario.erros.length, 0);
});

testar('funciona sem exclusão em lote e mantém o escopo no canal recebido', async () => {
  const cenario = prepararCenario({ quantidade: 3 });
  delete cenario.canal.bulkDelete;
  cenario.canal.id = 'thread';
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['1000', '3', '1']);
  verificar.equal(cenario.registros[0].dados.fields[0].value, '<#thread>');
});

testar('preserva avisos do sistema e a mensagem de abertura de uma thread', async () => {
  const cenario = prepararCenario();
  cenario.canal.id = '1';
  cenario.canal.isThread = () => true;
  cenario.adicionarMensagem(1);
  cenario.adicionarMensagem(2).system = true;
  cenario.adicionarMensagem(3);
  await cenario.executar(cenario.comando);
  verificar.deepEqual(cenario.apagadas, ['1000', '3']);
  verificar.equal(cenario.historico.size, 2);
});

testar('eliefi só pode ser usado pelos dois IDs autorizados e limpa as próprias mensagens', async () => {
  for (const idAutor of ['1390601734132596837', '530971580780511244']) {
    const cenario = prepararCenario({ idAutor, quantidade: 4 });
    await cenario.executar({ ...cenario.comando, content: ' ELIEFI ' });
    verificar.deepEqual(cenario.apagadas, ['3', '1', '1000']);
    verificar.equal(cenario.registros[0].dados.fields[2].value, 'eliefi');
    verificar.equal(cenario.registros[0].dados.fields[3].name, 'Bloqueio de limpeza');
    verificar.equal(cenario.registros[0].categoria, 'limpeza');
  }
  const cenario = prepararCenario({ quantidade: 4 });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  verificar.equal(cenario.consultas.length, 0);
  verificar.equal(cenario.apagadas.length, 0);
  verificar.match(cenario.avisos[0].content, /não tem autorização/);
  await cenario.executar(cenario.comando);
  verificar.equal(cenario.apagadas.length, 3);
});

testar('eliefi bloqueia cl e tomalerda dos demais por exatamente 10 minutos', async () => {
  let instante = AGORA;
  const cenario = prepararCenario({ idAutor: '1390601734132596837', agora: () => instante });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  const outro = { ...cenario.comando, author: { id: 'outro', bot: false } };
  for (const content of ['cl', 'tomalerda']) {
    instante = AGORA + 599999;
    await cenario.executar({ ...outro, content });
  }
  // Bloqueados, os comandos também ficam no chat: nada some sem ter sido arquivado.
  verificar.equal(cenario.apagadas.length, 1);
  verificar.equal(cenario.consultas.length, 1);
  verificar.equal(cenario.avisos.length, 2);
  verificar.match(cenario.avisos[0].content, /bloqueada/);
  instante = AGORA + 600000;
  await cenario.executar(outro);
  verificar.equal(cenario.apagadas.length, 2);
});

testar('os dois autorizados continuam usando cl e tomalerda durante o bloqueio', async () => {
  const cenario = prepararCenario({ idAutor: '1390601734132596837' });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  for (const id of ['1390601734132596837', '530971580780511244']) {
    for (const content of ['cl', 'tomalerda']) await cenario.executar({ ...cenario.comando, content, author: { id } });
  }
  verificar.equal(cenario.apagadas.length, 5);
  verificar.equal(cenario.avisos.length, 0);
});

testar('novo eliefi autorizado renova os 10 minutos', async () => {
  let instante = AGORA;
  const bloqueios = criarControleBloqueios({ agora: () => instante });
  const cenario = prepararCenario({ idAutor: '1390601734132596837', agora: () => instante, bloqueios });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  instante += 300000;
  await cenario.executar({ ...cenario.comando, content: 'eliefi', author: { id: '530971580780511244' } });
  verificar.equal(bloqueios.obter('servidor', 'canal'), AGORA + 900000);
});

testar('bloqueio é por canal e não é herdado pelo canal recriado após nuke', async () => {
  const bloqueios = criarControleBloqueios({ agora: () => AGORA });
  const cenario = prepararCenario({ idAutor: '1390601734132596837', bloqueios });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  const outro = { ...cenario.comando, author: { id: 'outro' } };
  await cenario.executar({ ...outro, channel: { ...cenario.canal, id: 'outro-canal' } });
  verificar.equal(cenario.apagadas.length, 2);
  bloqueios.remover('servidor', 'canal');
  await cenario.executar({ ...outro, channel: { ...cenario.canal, id: 'canal-recriado' } });
  verificar.equal(cenario.apagadas.length, 3);
  verificar.equal(bloqueios.obter('servidor', 'canal'), null);
});

testar('sem permissões do bot, eliefi não ativa bloqueio', async () => {
  const bloqueios = criarControleBloqueios({ agora: () => AGORA });
  const cenario = prepararCenario({ idAutor: '1390601734132596837', permitir: false, bloqueios });
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  verificar.equal(bloqueios.obter('servidor', 'canal'), null);
});

testar('bloqueio continua ativo se a limpeza do eliefi falhar depois de iniciada', async () => {
  const bloqueios = criarControleBloqueios({ agora: () => AGORA });
  const cenario = prepararCenario({ idAutor: '1390601734132596837', bloqueios });
  cenario.canal.messages.fetch = async () => { throw new Error('Falha de rede'); };
  await cenario.executar({ ...cenario.comando, content: 'eliefi' });
  verificar.equal(bloqueios.obter('servidor', 'canal'), AGORA + 600000);
  verificar.match(cenario.avisos[0].content, /continua ativo/);
});

testar('eliefi interrompe novas exclusões de uma limpeza que já estava consultando o histórico', async () => {
  const cenario = prepararCenario({ quantidade: 4 });
  let liberar;
  const espera = new Promise(resolver => { liberar = resolver; });
  const consultar = cenario.canal.messages.fetch;
  let primeiraConsulta = true;
  let avisarConsulta;
  const consultaIniciada = new Promise(resolver => { avisarConsulta = resolver; });
  cenario.canal.messages.fetch = async opcoes => {
    if (primeiraConsulta) { primeiraConsulta = false; avisarConsulta(); await espera; }
    return consultar(opcoes);
  };
  const limpezaComum = cenario.executar(cenario.comando);
  await consultaIniciada;
  await cenario.executar({ ...cenario.comando, id: '1001', content: 'eliefi',
    author: { id: '1390601734132596837' }, delete: async () => cenario.apagadas.push('1001') });
  liberar();
  await limpezaComum;
  verificar.deepEqual(cenario.apagadas, ['1001']);
  verificar.equal(cenario.historico.size, 4);
  verificar.match(cenario.avisos[0].content, /bloqueada/);
});
