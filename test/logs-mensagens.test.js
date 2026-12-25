import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Events } from 'discord.js';
import { lerConfiguracao } from '../src/config.js';
import { criarControleExclusoes } from '../src/controle-exclusoes.js';
import { criarEnviadorLogs } from '../src/enviar-log.js';
import { criarEstadoLogs } from '../src/estado-logs.js';
import { criarLogsMensagens } from '../src/logs-mensagens.js';
import { IDS, anexoBruto, criarServidorFalso, idEm, mensagemBruta, permissaoCargo, permissaoMembro } from './apoio/discord-falso.js';

const CHAT = '110000000000000001';
const LOG = '110000000000000002';
const OUTRO_LOG = '110000000000000003';
const PRIVADO = [permissaoCargo(IDS.servidor, { deny: ['ViewChannel'] }), permissaoMembro(IDS.bot, { allow: ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles'] })];

async function cenario(contexto, { permissoes = PRIVADO } = {}) {
  const falso = criarServidorFalso({ permissoesBot: [], canais: [{ id: CHAT, name: 'geral' }, { id: LOG, name: 'mensagens', permission_overwrites: permissoes },
    { id: OUTRO_LOG, name: 'bans', permission_overwrites: PRIVADO }] });
  const configuracao = { idServidor: IDS.servidor, idsCanaisLogs: { mensagens: LOG, moderacao: OUTRO_LOG, voz: null } };
  const registrarErro = () => {};
  const estadoLogs = criarEstadoLogs({ cliente: falso.cliente, configuracao, registrarErro, informar: () => {} });
  contexto.after(() => estadoLogs.encerrar());
  estadoLogs.iniciar();
  await estadoLogs.validarTudo();
  const enviarLog = criarEnviadorLogs({ cliente: falso.cliente, configuracao, estadoLogs, registrarErro });
  const logs = criarLogsMensagens({ configuracao, enviarLog, controle: criarControleExclusoes() });
  falso.cliente.on(Events.MessageUpdate, logs.aoEditar);
  falso.cliente.on(Events.MessageDelete, logs.aoApagar);
  falso.cliente.on(Events.MessageBulkDelete, logs.aoApagarLote);
  const inicio = falso.requisicoes.length;
  const agora = Date.now();
  return { ...falso, agora, id: (atras = 1000, n = 0) => idEm(agora - atras, n), bruta: dados => mensagemBruta({ canal: CHAT, ...dados }),
    async logs() {
      await new Promise(seguir => setTimeout(seguir, 20));
      // Nenhum log consulta o Discord, nem para tentar recuperar o que foi apagado.
      verificar.deepEqual(falso.requisicoes.slice(inicio).filter(({ method }) => method === 'GET'), []);
      return falso.enviosPara(LOG).map(({ body, arquivos = [] }) => ({ titulo: body.embeds[0].title, texto: body.embeds[0].description, arquivos, mencoes: body.allowed_mentions }));
    } };
}
const editar = (bruta, dados) => ({ ...bruta, edited_timestamp: new Date().toISOString(), ...dados });

testar('edição com conteúdo conhecido mostra antes, depois, autor, canal, link e anexos alterados', async contexto => {
  const c = await cenario(contexto);
  const id = c.id();
  const original = c.bruta({ id, content: 'antes 🎉\nlinha 2', attachments: [anexoBruto('600000000000000001', 'velho.png')] });
  c.eventos.mensagemCriada(original);
  c.eventos.mensagemEditada(editar(original, { content: 'depois ```x```', attachments: [anexoBruto('600000000000000002', 'novo.png')] }));
  const [log, ...resto] = await c.logs();
  verificar.equal(resto.length, 0);
  verificar.match(log.titulo, /Mensagem editada/);
  for (const trecho of [`<@${IDS.comum}>`, `<#${CHAT}>`, id, `https://discord.com/channels/${IDS.servidor}/${CHAT}/${id}`, 'antes 🎉\nlinha 2', 'depois', 'velho.png', 'novo.png', 'Editada em']) {
    verificar.ok(log.texto.includes(trecho), trecho);
  }
  verificar.ok(log.texto.indexOf('antes 🎉') < log.texto.indexOf('depois'));
  verificar.deepEqual(log.mencoes, { parse: [] });
});

testar('edição sem o conteúdo anterior avisa e não repete o texto novo como antigo', async contexto => {
  const c = await cenario(contexto);
  c.eventos.mensagemEditada(editar(c.bruta({ id: c.id(9_000_000) }), { content: 'texto novo' }));
  const [log] = await c.logs();
  verificar.match(log.texto, /anterior.*não disponível/i);
  verificar.equal(log.texto.split('texto novo').length, 2);
});

testar('embed de link, fixar e URL renovada de anexo não geram log', async contexto => {
  const c = await cenario(contexto);
  const original = c.bruta({ id: c.id(), content: 'https://exemplo.com', attachments: [anexoBruto('600000000000000001', 'a.png')] });
  c.eventos.mensagemCriada(original);
  c.eventos.mensagemEditada({ ...original, embeds: [{ type: 'link', title: 'x' }] });
  c.eventos.mensagemEditada({ ...original, pinned: true });
  c.eventos.mensagemEditada({ ...original, attachments: [anexoBruto('600000000000000001', 'a.png', { url: 'https://cdn.discordapp.com/attachments/1/600000000000000001/a.png?ex=b' })] });
  // Fora do cache: nunca editada, ou editada há muito tempo.
  c.eventos.mensagemEditada({ ...c.bruta({ id: c.id(5000), content: 'y' }), embeds: [{ type: 'link', title: 'x' }] });
  c.eventos.mensagemEditada({ ...c.bruta({ id: c.id(6000), content: 'z' }), edited_timestamp: '2026-01-01T00:00:00Z', embeds: [{ type: 'link', title: 'x' }] });
  verificar.deepEqual(await c.logs(), []);
});

testar('exclusão individual registra texto, anexos e datas, sem apontar quem apagou', async contexto => {
  const c = await cenario(contexto);
  const id = c.id();
  c.eventos.mensagemCriada(c.bruta({ id, content: 'some\nisto', attachments: [anexoBruto('600000000000000001', 'foto.png')] }));
  c.eventos.mensagemApagada(CHAT, id);
  const [log] = await c.logs();
  verificar.match(log.titulo, /Mensagem apagada/);
  for (const trecho of [`<@${IDS.comum}>`, `<#${CHAT}>`, id, 'some\nisto', 'foto.png', 'image/png', 'https://cdn.discordapp.com/attachments/1/600000000000000001/foto.png', 'Enviada em', 'Exclusão observada em']) {
    verificar.ok(log.texto.includes(trecho), trecho);
  }
  verificar.doesNotMatch(log.texto, /Responsável/);
});

testar('exclusão fora do cache registra só o que se sabe', async contexto => {
  const c = await cenario(contexto);
  const id = c.id(9_000_000);
  c.eventos.mensagemApagada(CHAT, id);
  const [log] = await c.logs();
  verificar.ok(log.texto.includes(id));
  verificar.match(log.texto, /Autor\*\*: não disponível/i);
  verificar.match(log.texto, /conteúdo não disponível/i);
});

testar('exclusão em lote gera um resumo com TXT em ordem cronológica', async contexto => {
  const c = await cenario(contexto);
  const ids = Array.from({ length: 60 }, (_, i) => c.id(100_000 - i * 1000));
  ids.slice(10).forEach((id, i) => c.eventos.mensagemCriada(c.bruta({ id, autor: i % 2 ? IDS.comum : IDS.admin, content: `lote ${i} ç😀` })));
  c.eventos.loteApagado(CHAT, [...ids].reverse());
  const [log, ...resto] = await c.logs();
  verificar.equal(resto.length, 0);
  verificar.match(log.titulo, /60 mensagens apagadas em lote/);
  verificar.match(log.texto, /Sem conteúdo disponível\*\*: 10/);
  verificar.equal(log.arquivos.length, 1);
  verificar.deepEqual([...log.arquivos[0].texto.matchAll(/Mensagem (\d+)\n/g)].map(([, id]) => id), ids);
  verificar.match(log.arquivos[0].texto, /lote 49 ç😀/);
});

testar('texto longo vai inteiro em TXT', async contexto => {
  const c = await cenario(contexto);
  const id = c.id();
  const content = `${'a'.repeat(3990)} fim-do-texto`;
  c.eventos.mensagemCriada(c.bruta({ id, content }));
  c.eventos.mensagemApagada(CHAT, id);
  const [log] = await c.logs();
  verificar.match(log.texto, /continua no arquivo/);
  verificar.ok(log.arquivos[0].texto.includes(content));
});

testar('ignora o próprio bot, canais de log e outros servidores, sem ciclos', async contexto => {
  const c = await cenario(contexto);
  for (const dados of [{ autor: IDS.bot }, { canal: LOG }, { canal: OUTRO_LOG }]) {
    const original = c.bruta({ id: c.id(1000, 1), content: 'x', ...dados });
    c.eventos.mensagemCriada(original);
    c.eventos.mensagemEditada(editar(original, { content: 'y' }));
    c.eventos.mensagemApagada(original.channel_id, original.id);
  }
  c.eventos.mensagemApagada(LOG, c.id(9_000_000));
  c.eventos.loteApagado(LOG, [c.id(1), c.id(2)]);
  verificar.deepEqual(await c.logs(), []);
  const estrangeira = { id: '1', guildId: 'outro', channelId: 'x', author: { id: 'a' }, content: 'x', attachments: new Map(), createdTimestamp: 1 };
  c.cliente.emit(Events.MessageDelete, estrangeira);
  c.cliente.emit(Events.MessageUpdate, estrangeira, { ...estrangeira, content: 'y' });
  verificar.deepEqual(await c.logs(), []);
});

testar('canal inseguro descarta o log', async contexto => {
  const c = await cenario(contexto, { permissoes: [] });
  const id = c.id();
  c.eventos.mensagemCriada(c.bruta({ id, content: 'x' }));
  c.eventos.mensagemApagada(CHAT, id);
  verificar.deepEqual(await c.logs(), []);
});

testar('ID_CANAL_MENSAGENS é próprio: valida o formato, não usa o canal geral e depende de ATIVAR_LOGS', () => {
  const ambiente = { TOKEN_DISCORD: 't', ID_SERVIDOR: IDS.servidor, ATIVAR_CARGO_AUTOMATICO: 'false', ATIVAR_LOGS: 'true', ATIVAR_LOGS_VOZ: 'false',
    ATIVAR_LOGS_LIMPEZA: 'false', ATIVAR_INSTAGRAM: 'false', ID_CANAL_LOGS: OUTRO_LOG };
  verificar.equal(lerConfiguracao({ ...ambiente, ID_CANAL_MENSAGENS: LOG }).idsCanaisLogs.mensagens, LOG);
  verificar.ok(!lerConfiguracao(ambiente).idsCanaisLogs.mensagens);
  verificar.ok(!lerConfiguracao({ ...ambiente, ATIVAR_LOGS: 'false', ID_CANAL_MENSAGENS: LOG }).idsCanaisLogs.mensagens);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_MENSAGENS: 'x' }), /ID_CANAL_MENSAGENS/);
});
