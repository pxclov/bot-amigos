import testar from 'node:test';
import verificar from 'node:assert/strict';
import { validarCanais } from '../src/canais.js';
import { criarGestorCanais } from '../src/criar-canais.js';
import { criarEnviadorLogs } from '../src/enviar-log.js';
import { criarEstadoLogs } from '../src/estado-logs.js';
import { IDS, PRIVADO, criarServidorFalso, permissaoCargo, permissaoMembro } from './apoio/discord-falso.js';

const BANS = '110000000000000001';
const INSTA = '110000000000000002';
const LIMPEZA = '110000000000000003';
const NEGADO = permissaoCargo(IDS.servidor, { deny: ['ViewChannel'] });

function cenario({ canais = [], ids = {}, instagram = null, ...opcoes } = {}) {
  const falso = criarServidorFalso({ canais, ...opcoes });
  const erros = [], respostas = [];
  const configuracao = { idServidor: IDS.servidor, logsAtivos: true, instagramAtivo: Boolean(instagram),
    idCanalInstagram: instagram?.id ?? null, idCargoInstagram: instagram ? IDS.cargoComum : null,
    idsCanaisLogs: { entrada: null, saida: null, entradaCall: null, saidaCall: null, moderacao: null, convite: null,
      voz: null, limpeza: null, ...ids } };
  const registrarErro = (contexto, erro) => erros.push(`${contexto}: ${erro.message}`);
  // Sem iniciar(): estes testes pedem cada conferência na mão; os eventos ficam em enviar-log.test.js.
  const estadoLogs = criarEstadoLogs({ cliente: falso.cliente, configuracao, registrarErro, informar: () => {} });
  const gestor = criarGestorCanais({ configuracao, estadoLogs, registrarErro });
  const enviarLog = criarEnviadorLogs({ cliente: falso.cliente, configuracao, estadoLogs, registrarErro: () => {} });
  return { ...falso, configuracao, estadoLogs, gestor, erros, respostas,
    // Para onde um log da categoria realmente vai; null se não sair.
    async destinoDoLog(categoria) {
      const envios = () => falso.requisicoes.filter(({ method, rota }) => method === 'POST' && rota.endsWith('/messages'));
      const antes = envios().length;
      await enviarLog({ title: 'x' }, categoria);
      return envios().slice(antes).map(({ rota }) => rota.split('/')[2])[0] ?? null;
    },
    // A mesma sequência de src/index.js.
    async iniciar() {
      const membroBot = await falso.servidor.members.fetchMe();
      await validarCanais({ cliente: falso.cliente, servidor: falso.servidor, membroBot, configuracao, estadoLogs, registrarErro });
      return gestor.reaproveitar(falso.servidor, membroBot);
    },
    async canais() {
      await gestor.aoExecutar({ guildId: IDS.servidor, guild: falso.servidor, user: { id: IDS.admin },
        deferReply: async () => {}, editReply: async ({ content }) => respostas.push(content) });
      return respostas.at(-1);
    } };
}

async function verificarRecusado(c, idCanal, quem) {
  const pendentes = await c.iniciar();
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  verificar.equal(pendentes.includes('・bans'), false, 'r!canais não cria um substituto, então não deve ser sugerido para isso');
  verificar.equal(c.erros.length, 1);
  verificar.match(c.erros[0], new RegExp(idCanal));
  verificar.match(c.erros[0], quem);
  verificar.equal(c.canaisCriados().length, 0);
  const resposta = await c.canais();
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  verificar.match(resposta, new RegExp(`<#${idCanal}>`));
  verificar.match(resposta, /Ver Canal/);
  verificar.equal(c.canaisCriados().some(({ body }) => body.name === '・bans'), false);
  verificar.deepEqual(c.alteracoes(), []);
  return resposta;
}

testar('canal público encontrado pelo nome não recebe logs', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans' }] });
  await verificarRecusado(c, BANS, /@everyone/);
});

testar('canal público encontrado pelo tópico não recebe logs', async () => {
  const c = cenario({ canais: [{ id: BANS, name: 'outro', topic: 'Canal do bot [moderacao]. x' }] });
  await verificarRecusado(c, BANS, /@everyone/);
});

testar('canal público informado por ID é recusado na inicialização e em r!canais', async () => {
  const c = cenario({ canais: [{ id: BANS, name: 'punicoes' }], ids: { moderacao: BANS } });
  await verificarRecusado(c, BANS, /moderacao.*@everyone/);
});

testar('canal inseguro informado por ID mantém o destino, sem desviar para outro canal com o nome padrão', async () => {
  const c = cenario({ canais: [{ id: BANS, name: 'punicoes' }, { id: LIMPEZA, name: '・bans', permission_overwrites: PRIVADO }], ids: { moderacao: BANS } });
  await c.iniciar();
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  c.definirPermissoes(BANS, PRIVADO);
  await c.estadoLogs.validarTudo();
  verificar.equal(await c.destinoDoLog('moderacao'), BANS);
});

testar('@everyone bloqueado com outro cargo comum autorizado continua inseguro', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans',
    permission_overwrites: [...PRIVADO, permissaoCargo(IDS.cargoComum, { allow: ['ViewChannel'] })] }] });
  const resposta = await verificarRecusado(c, BANS, /member/);
  verificar.match(resposta, new RegExp(`<@&${IDS.cargoComum}>`));
  verificar.doesNotMatch(resposta, /visível para @everyone/);
});

testar('permissão individual de um membro comum é detectada', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans',
    permission_overwrites: [...PRIVADO, permissaoMembro(IDS.comum, { allow: ['ViewChannel'] })] }] });
  const resposta = await verificarRecusado(c, BANS, new RegExp(IDS.comum));
  verificar.match(resposta, new RegExp(`<@${IDS.comum}>`));
});

testar('permissão individual de alguém que não dá para confirmar como administrador é recusada', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans',
    permission_overwrites: [...PRIVADO, permissaoMembro('190000000000000001', { allow: ['ViewChannel'] })] }] });
  await verificarRecusado(c, BANS, /190000000000000001/);
});

testar('cargo comum que vê canais pela permissão geral do servidor é detectado', async () => {
  const c = cenario({ everyone: [], canais: [{ id: BANS, name: '・bans' }] });
  c.remoto.cargo(IDS.cargoComum, ['ViewChannel']);
  const membroBot = await c.servidor.members.fetchMe();
  await c.gestor.reaproveitar(c.servidor, membroBot);
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  verificar.match(c.erros[0], /member/);
});

testar('canal sincronizado com uma categoria aberta a um cargo comum é recusado', async () => {
  // O Discord entrega as permissões herdadas da categoria já copiadas no canal.
  const herdadas = [...PRIVADO, permissaoCargo(IDS.cargoComum, { allow: ['ViewChannel'] })];
  const c = cenario({ canais: [{ id: IDS.categoria, name: 'equipe', type: 4, permission_overwrites: herdadas },
    { id: BANS, name: '・bans', parent_id: IDS.categoria, permission_overwrites: herdadas }] });
  verificar.equal(c.servidor.channels.cache.get(BANS).permissionsLocked, true);
  await verificarRecusado(c, BANS, /member/);
});

testar('canal privado para o bot e administradores é aceito por nome e por ID', async () => {
  for (const ids of [{}, { moderacao: BANS }]) {
    const c = cenario({ ids, canais: [{ id: BANS, name: '・bans', permission_overwrites: [...PRIVADO,
      permissaoCargo(IDS.cargoAdmin, { allow: ['ViewChannel'] }), permissaoCargo(IDS.cargoBot, { allow: ['ViewChannel'] }),
      permissaoMembro(IDS.admin, { allow: ['ViewChannel'] }), permissaoMembro(IDS.dono, { allow: ['ViewChannel'] })] }] });
    await c.iniciar();
    verificar.equal(await c.destinoDoLog('moderacao'), BANS);
    verificar.deepEqual(c.erros, []);
    await c.canais();
    verificar.equal(await c.destinoDoLog('moderacao'), BANS);
  }
});

testar('canal privado sem as permissões do bot continua recusado', async () => {
  const c = cenario({ permissoesBot: ['ViewChannel', 'SendMessages', 'ManageChannels'], ids: { moderacao: BANS },
    canais: [{ id: BANS, name: '・bans', permission_overwrites: [NEGADO, permissaoMembro(IDS.bot, { allow: ['ViewChannel'] })] }] });
  await c.iniciar();
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  verificar.match(c.erros[0], /permissão ausente EmbedLinks/);
  verificar.match(await c.canais(), /Faltam permissões para o bot/);
});

testar('canal novo é criado privado, aceito pela checagem e não se repete', async () => {
  const c = cenario();
  await c.iniciar();
  verificar.equal(c.canaisCriados().length, 0);
  await c.canais();
  verificar.equal(c.canaisCriados().length, 6);
  for (const { body } of c.canaisCriados()) {
    verificar.deepEqual(body.permission_overwrites.map(({ id, allow, deny }) => [id, BigInt(allow) & 1024n, BigInt(deny) & 1024n]),
      [[IDS.servidor, 0n, 1024n], [IDS.bot, 1024n, 0n]]);
  }
  for (const categoria of ['entrada', 'saida', 'entradaCall', 'saidaCall', 'moderacao', 'convite']) {
    verificar.ok(c.configuracao.idsCanaisLogs[categoria], categoria);
  }
  await c.canais();
  verificar.equal(c.canaisCriados().length, 6);
});

testar('repetir r!canais com um canal inseguro não gera duplicatas e volta a usar o canal depois de corrigido', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans' }] });
  await c.iniciar();
  for (let vez = 0; vez < 3; vez++) await c.canais();
  verificar.equal(c.canaisCriados().length, 5);
  verificar.equal(await c.destinoDoLog('moderacao'), null);
  c.definirPermissoes(BANS, PRIVADO);
  verificar.doesNotMatch(await c.canais(), /pessoas comuns conseguem ver/);
  verificar.equal(await c.destinoDoLog('moderacao'), BANS);
  verificar.equal(c.canaisCriados().length, 5);
});

testar('r!canais informa um destino que ficou público depois da inicialização', async () => {
  const c = cenario({ canais: [{ id: BANS, name: '・bans', permission_overwrites: PRIVADO }], ids: { moderacao: BANS } });
  await c.iniciar();
  verificar.equal(await c.destinoDoLog('moderacao'), BANS);
  c.definirPermissoes(BANS, []);
  verificar.match(await c.canais(), /pessoas comuns conseguem ver/);
  verificar.equal(await c.destinoDoLog('moderacao'), null);
});

testar('r!canais também confere categorias que só existem por ID, como limpeza e status', async () => {
  const c = cenario({ ids: { limpeza: LIMPEZA, status: LIMPEZA }, canais: [{ id: LIMPEZA, name: 'avisos', permission_overwrites: PRIVADO }] });
  await c.iniciar();
  c.definirPermissoes(LIMPEZA, []);
  verificar.match(await c.canais(), new RegExp(`pessoas comuns conseguem ver[\\s\\S]*<#${LIMPEZA}> \\(limpeza\\)[\\s\\S]*<#${LIMPEZA}> \\(status\\)`));
  verificar.equal(await c.destinoDoLog('limpeza'), null);
  verificar.equal(await c.destinoDoLog('status'), null);
  c.definirPermissoes(LIMPEZA, PRIVADO);
  await c.canais();
  verificar.equal(await c.destinoDoLog('limpeza'), LIMPEZA);
  verificar.equal(await c.destinoDoLog('status'), LIMPEZA);
});

testar('Instagram público continua funcionando, por ID e pelo nome', async () => {
  for (const instagram of [{ id: INSTA }, {}]) {
    const c = cenario({ instagram, canais: [{ id: INSTA, name: 'insta' }] });
    await c.iniciar();
    verificar.equal(c.configuracao.idCanalInstagram, INSTA);
    verificar.equal(c.configuracao.idCargoInstagram, IDS.cargoComum);
    verificar.deepEqual(c.erros, []);
    verificar.doesNotMatch(await c.canais(), /pessoas comuns conseguem ver/);
    verificar.equal(c.configuracao.idCanalInstagram, INSTA);
  }
});
