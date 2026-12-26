import testar from 'node:test';
import verificar from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Events } from 'discord.js';
import { criarManipuladorComandos } from '../src/comandos.js';
import { criarControleExclusoes } from '../src/controle-exclusoes.js';
import { criarEnviadorLogs } from '../src/enviar-log.js';
import { criarEstadoLogs } from '../src/estado-logs.js';
import { criarLogsMensagens } from '../src/logs-mensagens.js';
import { IDS, anexoBruto, criarServidorFalso, idEm, mensagemBruta, permissaoCargo, permissaoMembro } from './apoio/discord-falso.js';

const CHAT = '110000000000000001';
const ARQUIVO = '110000000000000002';
const LIMPEZA = '110000000000000003';
const BAN = '110000000000000004';
const ELIEFI = '1390601734132596837';
const DIA = 86_400_000;
const permissoesArquivo = (...extras) => [permissaoCargo(IDS.servidor, { deny: ['ViewChannel'] }),
  permissaoMembro(IDS.bot, { allow: ['ViewChannel', 'SendMessages', 'EmbedLinks', ...extras] })];
const PRIVADO = permissoesArquivo('AttachFiles');

async function cenario(contexto, { permissoes = PRIVADO, idsCanaisLogs, validar = true, limiteParte, permissoesBot = ['ViewChannel', 'SendMessages', 'EmbedLinks',
  'ReadMessageHistory', 'ManageMessages'] } = {}) {
  const falso = criarServidorFalso({ permissoesBot, canais: [{ id: CHAT, name: 'geral' }, { id: ARQUIVO, name: 'mensagens', permission_overwrites: permissoes },
    { id: LIMPEZA, name: 'limpeza', permission_overwrites: PRIVADO }, { id: BAN, name: 'bans', permission_overwrites: PRIVADO }] });
  const pasta = mkdtempSync(join(tmpdir(), 'reffgirls-limpeza-'));
  const erros = [];
  const registrarErro = (texto, erro) => erros.push(`${texto}: ${erro.message}`);
  const configuracao = { idServidor: IDS.servidor, idsCanaisLogs: idsCanaisLogs ?? { mensagens: ARQUIVO, limpeza: LIMPEZA, moderacao: BAN } };
  const estadoLogs = criarEstadoLogs({ cliente: falso.cliente, configuracao, registrarErro, informar: () => {} });
  contexto.after(() => { estadoLogs.encerrar(); rmSync(pasta, { recursive: true, force: true }); });
  estadoLogs.iniciar();
  if (validar) await estadoLogs.validarTudo();
  const enviarLog = criarEnviadorLogs({ cliente: falso.cliente, configuracao, estadoLogs, registrarErro });
  const controle = criarControleExclusoes();
  const logs = criarLogsMensagens({ configuracao, enviarLog, controle });
  falso.cliente.on(Events.MessageUpdate, logs.aoEditar);
  falso.cliente.on(Events.MessageDelete, logs.aoApagar);
  falso.cliente.on(Events.MessageBulkDelete, logs.aoApagarLote);
  const executar = criarManipuladorComandos({ configuracao, enviarLog, registrarErro, controle, pastaTemporaria: pasta, limiteParte });
  const agora = Date.now();
  const guardadas = falso.remoto.mensagens(CHAT);
  const c = { ...falso, executar, controle, erros, pasta, guardadas, agora,
    adicionar(dados) { const bruta = mensagemBruta({ canal: CHAT, ...dados }); guardadas.set(bruta.id, bruta); return bruta.id; },
    async digitar(content, autor = IDS.comum) {
      const bruta = mensagemBruta({ id: idEm(agora), canal: CHAT, autor, content });
      guardadas.set(bruta.id, bruta);
      falso.eventos.mensagemCriada(bruta);
      const mensagem = falso.cliente.channels.cache.get(CHAT).messages.cache.get(bruta.id);
      await executar(mensagem);
      await new Promise(seguir => setTimeout(seguir, 20));
      return bruta.id;
    },
    arquivos: () => falso.enviosPara(ARQUIVO).flatMap(({ arquivos }) => arquivos ?? []),
    textos: canal => falso.enviosPara(canal).map(({ body }) => JSON.stringify(body)),
    exclusoes: () => falso.requisicoes.filter(({ method, rota }) => method === 'DELETE' || rota.endsWith('/bulk-delete')),
    resumo: () => c.textos(ARQUIVO).at(-1) };
  return c;
}

testar('arquiva em TXT só as mensagens do autor anteriores ao comando, com o comando, antes de apagar', async contexto => {
  for (const [content, autor] of [['cl', IDS.comum], ['r!cl', IDS.comum], ['tomalerda', IDS.comum], ['r!tomalerda', IDS.comum], ['eliefi', ELIEFI], ['r!eliefi', ELIEFI]]) {
    const c = await cenario(contexto);
    const antiga = c.adicionar({ id: idEm(c.agora - 90 * DIA), autor, content: 'primeira 🎉\nsegunda linha ç <:x:123>' });
    const recente = c.adicionar({ id: idEm(c.agora - 5000), autor, content: '', attachments: [anexoBruto('600000000000000001', 'foto.png')] });
    const outra = c.adicionar({ id: idEm(c.agora - 4000), autor: IDS.admin, content: 'segredo de outra pessoa' });
    const depois = c.adicionar({ id: idEm(c.agora + 5000), autor, content: 'mensagem posterior' });
    const comando = await c.digitar(content, autor);

    verificar.deepEqual([...c.guardadas.keys()].sort(), [outra, depois].sort());
    const [arquivo, ...resto] = c.arquivos();
    verificar.equal(resto.length, 0);
    verificar.match(arquivo.nome, new RegExp(`^limpeza-${CHAT}-${autor}-\\d{8}-\\d{6}-parte-001\\.txt$`));
    for (const trecho of [`teste (${IDS.servidor})`, `geral (${CHAT})`, `(${autor})`, `Comando: ${content}`, 'Mensagens selecionadas: 3', 'UTC-03:00',
      'primeira 🎉', 'segunda linha ç <:x:123>', 'foto.png', 'image/png', 'https://cdn.discordapp.com/attachments/1/600000000000000001/foto.png?ex=a']) {
      verificar.ok(arquivo.texto.includes(trecho), trecho);
    }
    verificar.match(arquivo.texto, /primeira 🎉\n\s+segunda linha/);
    verificar.doesNotMatch(arquivo.texto, /segredo de outra|mensagem posterior/);
    const posicoes = [antiga, recente, comando].map(id => arquivo.texto.indexOf(`Mensagem ${id}`));
    verificar.ok(posicoes[0] > 0 && posicoes[0] < posicoes[1] && posicoes[1] < posicoes[2], 'ordem cronológica');

    const ordem = c.requisicoes.map(({ method, rota, arquivos }) => arquivos ? 'txt' : method === 'DELETE' || rota.endsWith('bulk-delete') ? 'apagar' : '').filter(Boolean);
    verificar.equal(ordem[0], 'txt');
    verificar.deepEqual(readdirSync(c.pasta), [], 'os temporários são removidos');
    verificar.equal(c.enviosPara(BAN).length, 0);
    verificar.equal(c.enviosPara(LIMPEZA).length, 1);
    verificar.equal(c.enviosPara(LIMPEZA)[0].arquivos, undefined);
  }
});

testar('histórico longo é dividido em partes completas e nada é apagado antes da última', async contexto => {
  const c = await cenario(contexto, { limiteParte: 10_000 });
  const ids = Array.from({ length: 250 }, (_, i) => c.adicionar({ id: idEm(c.agora - 1_000_000 + i * 1000), content: `texto número ${i} fim` }));
  let apagadasNoEnvio = 0;
  c.remoto.aoReceber(({ files }) => { if (files?.length) apagadasNoEnvio = c.exclusoes().length; });
  await c.digitar('cl');
  const partes = c.arquivos();
  verificar.ok(partes.length > 2, JSON.stringify([partes.length, c.erros, c.textos(CHAT)]));
  verificar.equal(apagadasNoEnvio, 0);
  partes.forEach(({ nome, texto }, i) => {
    verificar.ok(nome.endsWith(`-parte-${String(i + 1).padStart(3, '0')}.txt`));
    verificar.ok(Buffer.byteLength(texto) <= 10_000);
    verificar.match(texto, /Mensagens selecionadas: 251/);
  });
  const tudo = partes.map(({ texto }) => texto).join('');
  verificar.deepEqual([...tudo.matchAll(/Mensagem (\d+)\n/g)].map(([, id]) => id).slice(0, 250), ids);
  verificar.ok(ids.every((_, i) => tudo.includes(`texto número ${i} fim`)));
  verificar.equal(c.guardadas.size, 0);
  verificar.match(c.resumo(), /Limpeza concluída.*Arquivadas\*\*: 251.*Apagadas\*\*: 251/);
});

testar('destino ausente, inseguro, pendente, sem anexar ou falhando no envio impede qualquer exclusão', async contexto => {
  const casos = {
    'sem configuração': [{ idsCanaisLogs: { limpeza: LIMPEZA } }],
    inseguro: [{ permissoes: [] }],
    pendente: [{ validar: false }],
    'sem Anexar Arquivos': [{ permissoes: permissoesArquivo() }],
    'falha na primeira parte': [{}, 1],
    'falha na segunda parte': [{ limiteParte: 3000 }, 2],
  };
  for (const [nome, [opcoes, falharNa]] of Object.entries(casos)) {
    const c = await cenario(contexto, opcoes);
    for (let i = 0; i < 20; i++) c.adicionar({ id: idEm(c.agora - 60_000 + i), content: `conteúdo reservado ${i}` });
    let envios = 0;
    c.remoto.aoReceber(({ files }) => { if (files?.length && ++envios === falharNa) throw Object.assign(new Error('Falha no upload'), { code: 40005 }); });
    await c.digitar('cl');
    verificar.deepEqual(c.exclusoes(), [], nome);
    verificar.equal(c.guardadas.size, 21, nome);
    const avisos = c.textos(CHAT);
    verificar.equal(avisos.length, 1, nome);
    verificar.match(avisos[0], /Nada foi apagado/, nome);
    verificar.doesNotMatch(avisos[0], /reservado/, nome);
    verificar.equal(c.enviosPara(LIMPEZA).length, 0, nome);
    verificar.deepEqual(readdirSync(c.pasta), [], nome);
    if (falharNa === 2) verificar.match(c.resumo(), /Limpeza cancelada/);
  }
});

testar('envio aceito sem o arquivo completo conta como falha', async contexto => {
  const c = await cenario(contexto);
  c.adicionar({ id: idEm(c.agora - 1000), content: 'x' });
  c.remoto.aoReceber(({ files }) => files?.length ? { ...mensagemBruta({ id: idEm(c.agora, 9), canal: ARQUIVO, autor: IDS.bot }), attachments: [] } : undefined);
  await c.digitar('cl');
  verificar.deepEqual(c.exclusoes(), []);
});

testar('sem destino, o eliefi não ativa o bloqueio dos outros', async contexto => {
  const c = await cenario(contexto, { permissoes: [] });
  await c.digitar('eliefi', ELIEFI);
  verificar.doesNotMatch(c.textos(CHAT)[0], /10 minutos/);
});

testar('mensagem editada depois de arquivada não é apagada, mesmo sem o evento de edição', async contexto => {
  for (const comEvento of [true, false]) {
    const c = await cenario(contexto);
    const editada = c.adicionar({ id: idEm(c.agora - 3000), content: 'versão antiga' });
    const soEmbed = c.adicionar({ id: idEm(c.agora - 2000), content: 'https://exemplo.com' });
    c.adicionar({ id: idEm(c.agora - 1000), content: 'normal' });
    c.remoto.aoReceber(({ files }) => {
      if (!files?.length) return;
      Object.assign(c.guardadas.get(editada), { content: 'versão nova', edited_timestamp: new Date().toISOString() });
      c.guardadas.get(soEmbed).embeds = [{ type: 'link', title: 'prévia' }];
      if (comEvento) { c.eventos.mensagemEditada(c.guardadas.get(editada)); c.eventos.mensagemEditada(c.guardadas.get(soEmbed)); }
    });
    await c.digitar('cl');
    verificar.deepEqual([...c.guardadas.keys()], [editada]);
    verificar.match(c.resumo(), /Limpeza parcial.*Editadas durante a limpeza.*: 1/);
  }
});

testar('edição recebida entre uma exclusão individual e outra também protege a mensagem', async contexto => {
  const c = await cenario(contexto);
  const alvo = c.adicionar({ id: idEm(c.agora - 40 * DIA), content: 'alvo' });
  const antes = c.adicionar({ id: idEm(c.agora - 39 * DIA), content: 'some antes' });
  c.remoto.aoReceber(({ method, rota }) => {
    if (method !== 'DELETE' || !rota.endsWith(antes)) return;
    c.guardadas.get(alvo).content = 'mudou';
    c.eventos.mensagemEditada(c.guardadas.get(alvo));
  });
  await c.digitar('cl');
  verificar.deepEqual([...c.guardadas.keys()], [alvo]);
});

testar('mensagem removida por terceiros não interrompe; a exclusão dela tem log próprio', async contexto => {
  const c = await cenario(contexto);
  const terceiro = c.adicionar({ id: idEm(c.agora - 3000), content: 'apagada por outro' });
  c.adicionar({ id: idEm(c.agora - 2000), content: 'b' });
  c.adicionar({ id: idEm(c.agora - 1000), content: 'c' });
  c.remoto.aoReceber(({ files }) => { if (files?.length && c.guardadas.delete(terceiro)) c.eventos.mensagemApagada(CHAT, terceiro); });
  await c.digitar('cl');
  verificar.equal(c.guardadas.size, 0);
  verificar.match(c.resumo(), /Limpeza concluída.*Arquivadas\*\*: 4.*Apagadas\*\*: 3.*Já removidas.*: 1/);
  verificar.equal(c.textos(ARQUIVO).filter(texto => /Mensagem apagada/.test(texto) && texto.includes(terceiro)).length, 1);
});

testar('as exclusões da limpeza não geram logs; outra exclusão no mesmo canal e momento gera', async contexto => {
  const c = await cenario(contexto);
  for (let i = 0; i < 5; i++) c.adicionar({ id: idEm(c.agora - 5000 + i), content: `m${i}` });
  c.adicionar({ id: idEm(c.agora - 60 * DIA), content: 'velha' });
  const alheia = c.adicionar({ id: idEm(c.agora - 100), autor: IDS.admin, content: 'alheia' });
  let feita = false;
  c.remoto.aoReceber(({ rota }) => {
    if (!rota.endsWith('bulk-delete') || feita) return;
    feita = true;
    c.guardadas.delete(alheia);
    c.eventos.mensagemApagada(CHAT, alheia);
  });
  await c.digitar('cl');
  const logs = c.textos(ARQUIVO).filter(texto => /apagada|apagadas em lote/.test(texto) && !/Limpeza|Arquivo/.test(texto.slice(0, 200)));
  verificar.equal(logs.length, 1);
  verificar.ok(logs[0].includes(alheia));
});

testar('falha parcial de exclusão continua com as demais e é informada', async contexto => {
  const c = await cenario(contexto);
  const teimosa = c.adicionar({ id: idEm(c.agora - 50 * DIA), content: 'a' });
  c.adicionar({ id: idEm(c.agora - 49 * DIA), content: 'b' });
  c.adicionar({ id: idEm(c.agora - 51 * DIA), content: 'c' });
  c.remoto.aoReceber(({ method, rota }) => { if (method === 'DELETE' && rota.endsWith(teimosa)) throw Object.assign(new Error('Erro interno'), { status: 500 }); });
  await c.digitar('cl');
  verificar.deepEqual([...c.guardadas.keys()], [teimosa]);
  verificar.match(c.resumo(), /Limpeza parcial.*Arquivadas\*\*: 4.*Apagadas\*\*: 3.*Falhas\*\*: 1/);
  verificar.match(c.textos(CHAT)[0], /1 mensagem/);
});

testar('perder a permissão no meio interrompe e registra limpeza parcial', async contexto => {
  const c = await cenario(contexto);
  for (let i = 0; i < 4; i++) c.adicionar({ id: idEm(c.agora - (50 + i) * DIA), content: 'a' });
  let vezes = 0;
  c.remoto.aoReceber(({ method }) => { if (method === 'DELETE' && ++vezes === 3) throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); });
  await c.digitar('cl');
  verificar.equal(vezes, 3);
  verificar.match(c.resumo(), /Limpeza parcial.*Arquivadas\*\*: 5.*Apagadas\*\*: 2.*Falhas\*\*: 1.*Não processadas\*\*: 2/);
  verificar.match(c.textos(CHAT)[0], /parou no meio/);
});

testar('encerrar o bot interrompe a limpeza em andamento e registra como parcial', async contexto => {
  const c = await cenario(contexto);
  for (let i = 0; i < 4; i++) c.adicionar({ id: idEm(c.agora - (50 + i) * DIA), content: 'a' });
  let fim;
  c.remoto.aoReceber(({ method }) => { if (method === 'DELETE') fim ??= c.executar.encerrar(); });
  await c.digitar('cl');
  await fim;
  verificar.equal(c.exclusoes().length, 1);
  verificar.match(c.resumo(), /Limpeza parcial.*Não processadas\*\*: 4/);
});

testar('controle de exclusões esquece IDs por prazo e por limite', () => {
  let instante = 0;
  const controle = criarControleExclusoes({ agora: () => instante, prazo: 1000, limite: 3 });
  controle.registrar(['1']);
  verificar.equal(controle.consumir('1'), true);
  verificar.equal(controle.consumir('1'), false, 'cada exclusão registrada vale uma vez');
  controle.registrar(['2']);
  instante = 1001;
  verificar.equal(controle.consumir('2'), false);
  controle.registrar(['a', 'b', 'c', 'd']);
  verificar.equal(controle.consumir('a'), false);
  verificar.equal(controle.consumir('d'), true);
});
