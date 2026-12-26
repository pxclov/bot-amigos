import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Events } from 'discord.js';
import { criarEnviadorLogs } from '../src/enviar-log.js';
import { AGRUPAR_MS, CONFERIR_MS, REPETIR_MS, VALIDADE_MS, criarEstadoLogs } from '../src/estado-logs.js';
import { criarManipuladores } from '../src/events.js';
import { IDS, PRIVADO, criarServidorFalso, permissaoCargo, permissaoMembro } from './apoio/discord-falso.js';

const LOG = '110000000000000001';
const OUTRO = '110000000000000002';
const INSTA = '110000000000000003';
const CATEGORIAS = ['entrada', 'saida', 'entradaCall', 'saidaCall', 'moderacao', 'convite', 'voz', 'limpeza', 'status'];
const SEGREDO = 'conteúdo reservado';
const PUBLICO = [];
const COM_ADMIN = [...PRIVADO, permissaoMembro(IDS.admin, { allow: ['ViewChannel'] })];

const assentar = async () => { for (let vez = 0; vez < 30; vez++) await new Promise(seguir => setImmediate(seguir)); };

async function cenario(contexto, { permissoes = PRIVADO, ids, iniciar = true, ...opcoes } = {}) {
  contexto.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  const falso = criarServidorFalso({ canais: [{ id: LOG, name: 'registros', permission_overwrites: permissoes },
    { id: OUTRO, name: '・bans', permission_overwrites: PRIVADO }, { id: INSTA, name: 'insta' }], ...opcoes });
  const avisos = [], informes = [];
  const configuracao = { idServidor: IDS.servidor, idCanalInstagram: INSTA,
    idsCanaisLogs: ids ?? Object.fromEntries(CATEGORIAS.map(categoria => [categoria, LOG])) };
  const registrarErro = (contextoErro, erro) => avisos.push(`${contextoErro}: ${erro.message}`);
  const estado = criarEstadoLogs({ cliente: falso.cliente, configuracao, registrarErro, informar: texto => informes.push(texto) });
  const enviarLog = criarEnviadorLogs({ cliente: falso.cliente, configuracao, estadoLogs: estado, registrarErro });
  contexto.after(() => estado.encerrar());
  const c = { ...falso, configuracao, estado, enviarLog, avisos, informes,
    enviar: (categoria = 'moderacao', title = SEGREDO) => enviarLog({ title, color: 1 }, categoria),
    enviados: () => falso.enviosPara(LOG).length,
    titulos: () => falso.enviosPara(LOG).map(({ body }) => body.embeds[0].title),
    consultas: () => falso.requisicoes.filter(({ method }) => method === 'GET').length,
    async passar(ms) { contexto.mock.timers.tick(ms); await assentar(); } };
  if (iniciar) { estado.iniciar(); await estado.validarTudo(); }
  return c;
}

// O descarte nunca vira desvio, conserto automático ou perda do destino, nem mostra o conteúdo do log.
async function verificarBloqueado(c, enviosAntes) {
  await c.enviar();
  verificar.equal(c.requisicoes.filter(({ method, rota }) => method === 'POST' && rota.endsWith('/messages')).length, enviosAntes);
  verificar.deepEqual(c.alteracoes(), []);
  verificar.equal(c.canaisCriados().length, 0);
  verificar.equal(c.configuracao.idsCanaisLogs.moderacao, LOG);
  verificar.doesNotMatch([...c.avisos, ...c.informes].join('\n'), new RegExp(SEGREDO));
}

testar('os destinos começam pendentes e uma carga só atende todos os canais e membros', async contexto => {
  const c = await cenario(contexto, { iniciar: false, permissoes: COM_ADMIN, ids: { moderacao: LOG, entrada: OUTRO, saida: LOG } });
  c.remoto.permissoes(OUTRO, COM_ADMIN);
  await verificarBloqueado(c, 0);
  verificar.equal(c.consultas(), 0);
  c.estado.iniciar();
  await c.estado.validarTudo();
  // Servidor, canais, o próprio bot e o membro com permissão individual nos dois canais.
  verificar.equal(c.consultas(), 4);
  await c.enviar();
  await c.enviar('entrada');
  verificar.deepEqual([c.enviados(), c.enviosPara(OUTRO).length], [1, 1]);
});

testar('vários logs com cache válido não consultam o Discord, em nenhuma categoria', async contexto => {
  const c = await cenario(contexto);
  const antes = c.consultas();
  for (let vez = 0; vez < 5; vez++) await Promise.all(CATEGORIAS.map(categoria => c.enviar(categoria)));
  verificar.equal(c.enviados(), 45);
  verificar.equal(c.consultas(), antes);
});

testar('logs bloqueados não consultam o Discord nem repetem o aviso', async contexto => {
  const c = await cenario(contexto, { permissoes: PUBLICO });
  const antes = c.consultas();
  for (let vez = 0; vez < 20; vez++) await c.enviar();
  await c.passar(REPETIR_MS);
  verificar.equal(c.consultas(), antes);
  verificar.equal(c.enviados(), 0);
  verificar.equal(c.avisos.length, 1);
  verificar.match(c.avisos[0], new RegExp(`moderacao.*${LOG}.*@everyone`));
});

testar('canal aberto bloqueia já no próximo log, antes da nova conferência, e volta quando corrigido, sem reenviar', async contexto => {
  const c = await cenario(contexto);
  await c.enviar('moderacao', 'antes');
  const antes = c.consultas();
  c.definirPermissoes(LOG, PUBLICO);
  verificar.equal(c.estado.situacao(LOG).estado, 'pendente');
  await verificarBloqueado(c, 1);
  await c.passar(AGRUPAR_MS);
  verificar.equal(c.estado.situacao(LOG).estado, 'inseguro');
  await verificarBloqueado(c, 1);
  c.definirPermissoes(LOG, PRIVADO);
  await verificarBloqueado(c, 1);
  await c.passar(AGRUPAR_MS);
  await c.enviar('moderacao', 'depois');
  verificar.deepEqual(c.titulos().map(titulo => titulo.split(' ')[1]), ['antes', 'depois']);
  verificar.equal(c.consultas(), antes, 'os eventos já trouxeram tudo');
  verificar.equal(c.informes.length, 1);
});

testar('allow para cargo comum ou membro específico bloqueia o canal', async contexto => {
  for (const [allow, quem, consultas] of [[permissaoCargo(IDS.cargoComum, { allow: ['ViewChannel'] }), /member/, 0],
    // O membro não estava no cache: só ele é consultado.
    [permissaoMembro(IDS.comum, { allow: ['ViewChannel'] }), new RegExp(IDS.comum), 1]]) {
    contexto.mock.timers.reset();
    const c = await cenario(contexto);
    const antes = c.consultas();
    c.definirPermissoes(LOG, [...PRIVADO, allow]);
    await c.passar(AGRUPAR_MS);
    await verificarBloqueado(c, 0);
    verificar.match(c.avisos.at(-1), quem);
    verificar.equal(c.consultas() - antes, consultas);
  }
});

testar('mudanças em cargos, membros relevantes, dono e categoria invalidam na hora e entram na conta', async contexto => {
  const casos = {
    'cargo de administrador perde a permissão': { permissoes: [...PRIVADO, permissaoCargo(IDS.cargoAdmin, { allow: ['ViewChannel'] })],
      mudar: c => { c.remoto.cargo(IDS.cargoAdmin, []); c.eventos.cargo(IDS.cargoAdmin); } },
    '@everyone ganha Ver Canais': { everyone: [], permissoes: [],
      mudar: c => { c.remoto.cargo(IDS.servidor, ['ViewChannel']); c.eventos.cargo(IDS.servidor); } },
    'cargo de administrador é excluído': { permissoes: COM_ADMIN,
      mudar: c => { c.remoto.excluirCargo(IDS.cargoAdmin); c.eventos.cargoExcluido(IDS.cargoAdmin); } },
    'membro com permissão individual perde o cargo': { permissoes: COM_ADMIN,
      mudar: c => { c.remoto.cargosDoMembro(IDS.admin, []); c.eventos.membro(IDS.admin); } },
    'membro com permissão individual sai': { permissoes: COM_ADMIN,
      mudar: c => { c.remoto.aoReceber(({ rota }) => { if (rota.endsWith(IDS.admin)) throw Object.assign(new Error('Unknown Member'), { code: 10007 }); });
        c.eventos.receber('GUILD_MEMBER_REMOVE', { guild_id: IDS.servidor, user: { id: IDS.admin, username: 'x' } }); } },
    'dono com permissão individual passa o servidor': { permissoes: [...PRIVADO, permissaoMembro(IDS.dono, { allow: ['ViewChannel'] })],
      mudar: c => { c.remoto.dono(IDS.admin); c.eventos.servidor(); } },
    'bot perde o cargo que permite enviar': { permissoes: [PRIVADO[0], permissaoCargo(IDS.cargoBot, { allow: ['ViewChannel'] })],
      mudar: c => { c.remoto.cargosDoMembro(IDS.bot, []); c.eventos.membro(IDS.bot); } },
  };
  for (const [nome, { mudar, ...opcoes }] of Object.entries(casos)) {
    contexto.mock.timers.reset();
    const c = await cenario(contexto, opcoes);
    verificar.equal(c.estado.situacao(LOG).estado, 'seguro', nome);
    mudar(c);
    verificar.equal(c.estado.situacao(LOG).estado, 'pendente', nome);
    await c.passar(AGRUPAR_MS);
    verificar.equal(c.estado.situacao(LOG).estado, 'inseguro', nome);
    await verificarBloqueado(c, 0);
  }
});

testar('mudança na categoria invalida os canais dela', async contexto => {
  const c = await cenario(contexto, { canais: [{ id: IDS.categoria, name: 'equipe', type: 4, permission_overwrites: PRIVADO },
    { id: LOG, name: 'registros', parent_id: IDS.categoria, permission_overwrites: PRIVADO }] });
  const abertas = [...PRIVADO, permissaoCargo(IDS.cargoComum, { allow: ['ViewChannel'] })];
  c.definirPermissoes(IDS.categoria, abertas);
  verificar.equal(c.estado.situacao(LOG).estado, 'pendente');
  c.definirPermissoes(LOG, abertas); // O Discord avisa em separado o canal sincronizado.
  await c.passar(AGRUPAR_MS);
  await verificarBloqueado(c, 0);
  verificar.match(c.avisos.at(-1), /member/);
});

testar('eventos sem relação com os destinos não invalidam', async contexto => {
  const c = await cenario(contexto);
  c.definirPermissoes(INSTA, PRIVADO);
  c.eventos.membro(IDS.comum);
  c.eventos.cargo(IDS.cargoComum);
  c.eventos.servidor();
  verificar.equal(c.estado.situacao(LOG).estado, 'seguro');
});

testar('eventos repetidos são agrupados em uma conferência', async contexto => {
  const c = await cenario(contexto);
  const antes = c.consultas();
  for (let vez = 0; vez < 10; vez++) {
    c.definirPermissoes(LOG, [...PRIVADO, permissaoMembro(IDS.comum, { allow: ['ViewChannel'] })]);
    await c.passar(50);
  }
  verificar.equal(c.consultas(), antes);
  await c.passar(AGRUPAR_MS);
  verificar.equal(c.consultas(), antes + 1);
  verificar.equal(c.avisos.length, 1);
});

testar('resposta antiga que chega depois de uma mudança não aprova o canal e uma nova consulta corrige', async contexto => {
  const c = await cenario(contexto);
  let vezes = 0;
  c.remoto.aoReceber(({ method, rota }) => {
    if (method !== 'GET' || !rota.endsWith(`${IDS.servidor}/channels`) || vezes++) return undefined;
    const antiga = c.remoto.canais();
    c.definirPermissoes(LOG, PUBLICO); // O evento chega antes da resposta, que ainda traz o canal privado.
    return antiga;
  });
  await c.estado.validarTudo();
  verificar.equal(c.estado.situacao(LOG).estado, 'pendente');
  await verificarBloqueado(c, 0);
  await c.passar(AGRUPAR_MS);
  verificar.equal(vezes, 2);
  verificar.equal(c.estado.situacao(LOG).estado, 'inseguro');
});

testar('uma conferência por vez, mesmo com uma consulta lenta e novos pedidos', async contexto => {
  const c = await cenario(contexto);
  let abertas = 0, maximo = 0;
  const soltar = [];
  c.remoto.aoReceber(async ({ rota }) => {
    if (!rota.endsWith(`${IDS.servidor}/channels`)) return;
    maximo = Math.max(maximo, ++abertas);
    await new Promise(seguir => soltar.push(seguir));
    abertas--;
  });
  await c.passar(CONFERIR_MS);
  c.definirPermissoes(LOG, PRIVADO);
  for (let vez = 0; vez < 5; vez++) await c.passar(AGRUPAR_MS);
  verificar.equal(soltar.length, 1);
  soltar[0]();
  await assentar();
  await c.passar(AGRUPAR_MS);
  soltar[1]();
  await assentar();
  verificar.deepEqual([soltar.length, maximo, c.estado.situacao(LOG).estado], [2, 1, 'seguro']);
});

testar('queda de conexão ou do servidor suspende os logs; a volta confere de novo no Discord antes de liberar', async contexto => {
  for (const [cair, voltar] of [
    [c => c.cliente.emit(Events.ShardReconnecting, 0), c => c.cliente.emit(Events.ShardResume, 0, 0)],
    [c => c.cliente.emit(Events.ShardDisconnect, { code: 4004 }, 0), c => c.cliente.emit(Events.ShardReady, 0)],
    [c => c.eventos.servidorFora(), c => c.eventos.servidorDeVolta()],
  ]) {
    contexto.mock.timers.reset();
    const c = await cenario(contexto);
    const antes = c.consultas();
    cair(c);
    await verificarBloqueado(c, 0);
    await c.passar(CONFERIR_MS);
    verificar.equal(c.consultas(), antes, 'sem conexão não há consulta');
    c.remoto.permissoes(LOG, PUBLICO); // Mudou durante a queda, sem evento.
    voltar(c);
    await verificarBloqueado(c, 0);
    await c.passar(AGRUPAR_MS);
    verificar.equal(c.consultas(), antes + 3);
    verificar.equal(c.estado.situacao(LOG).estado, 'inseguro');
    c.definirPermissoes(LOG, PRIVADO);
    await c.passar(AGRUPAR_MS);
    await c.enviar();
    verificar.equal(c.enviados(), 1);
  }
});

testar('conferência periódica acha mudança sem evento e sem nenhum log', async contexto => {
  const c = await cenario(contexto);
  c.remoto.permissoes(LOG, PUBLICO);
  await c.passar(CONFERIR_MS);
  verificar.equal(c.estado.situacao(LOG).estado, 'inseguro');
  c.remoto.permissoes(LOG, PRIVADO);
  await c.passar(CONFERIR_MS);
  await c.enviar();
  verificar.equal(c.enviados(), 1);
});

testar('conferência que trava deixa a aprovação vencer', async contexto => {
  const c = await cenario(contexto);
  c.remoto.aoReceber(({ method }) => method === 'GET' ? new Promise(() => {}) : undefined);
  await c.passar(CONFERIR_MS);
  await c.enviar();
  verificar.equal(c.enviados(), 1);
  await c.passar(VALIDADE_MS - CONFERIR_MS);
  await verificarBloqueado(c, 1);
  await verificarBloqueado(c, 1);
  verificar.match(c.avisos.join('\n'), /venceu/);
  verificar.equal(c.avisos.length, 1);
});

testar('falha em qualquer consulta suspende os logs e só tenta de novo após o intervalo', async contexto => {
  for (const consulta of [/\/guilds\/\d+$/, /\/channels$/, new RegExp(`/members/${IDS.bot}$`), new RegExp(`/members/${IDS.admin}$`)]) {
    contexto.mock.timers.reset();
    const c = await cenario(contexto, { permissoes: COM_ADMIN });
    let falhas = 0;
    c.remoto.aoReceber(({ method, rota }) => { if (method === 'GET' && consulta.test(rota)) { falhas++; throw new Error('Discord indisponível'); } });
    await c.passar(CONFERIR_MS);
    for (let vez = 0; vez < 10; vez++) await verificarBloqueado(c, 0);
    await c.passar(REPETIR_MS - 1);
    verificar.equal(falhas, 1);
    await c.passar(1);
    verificar.equal(falhas, 2);
    verificar.equal(c.avisos.length, 1);
    verificar.match(c.avisos[0], /Discord indisponível/);
    c.remoto.aoReceber(undefined);
    await c.passar(REPETIR_MS);
    await c.enviar();
    verificar.equal(c.enviados(), 1);
  }
});

testar('canal excluído é bloqueado na hora e continua configurado', async contexto => {
  const c = await cenario(contexto);
  c.remoto.excluir(LOG);
  c.eventos.canalExcluido(LOG);
  await verificarBloqueado(c, 0);
  await c.passar(AGRUPAR_MS);
  await verificarBloqueado(c, 0);
  verificar.match(c.avisos.at(-1), /excluído/);
});

testar('perda de acesso percebida no envio invalida o destino, sem uma consulta por log', async contexto => {
  for (const code of [10003, 50001, 50013]) {
    contexto.mock.timers.reset();
    const c = await cenario(contexto);
    const antes = c.consultas();
    c.remoto.aoReceber(({ method }) => { if (method === 'POST') throw Object.assign(new Error('Sem acesso'), { code }); });
    for (let vez = 0; vez < 10; vez++) await c.enviar();
    verificar.equal(c.enviados(), 1, 'só a primeira tentativa chega ao Discord');
    verificar.equal(c.consultas(), antes);
    await c.passar(REPETIR_MS);
    verificar.equal(c.consultas(), antes + 3);
    c.remoto.aoReceber(undefined);
    await c.enviar();
    verificar.equal(c.enviados(), 2);
    verificar.doesNotMatch(c.avisos.join('\n'), new RegExp(SEGREDO));
  }
});

testar('logs na fila de um envio lento são conferidos de novo e descartados se o canal abrir', async contexto => {
  const c = await cenario(contexto);
  c.remoto.aoReceber(({ method }) => { if (method === 'POST' && c.enviados() === 3) c.definirPermissoes(LOG, PUBLICO); });
  await Promise.all(Array.from({ length: 10 }, (_, indice) => c.enviar(CATEGORIAS[indice % CATEGORIAS.length])));
  verificar.equal(c.enviados(), 3);
});

testar('log descartado não impede o cargo automático nem lança erro', async contexto => {
  const c = await cenario(contexto, { permissoes: PUBLICO });
  const cargos = [];
  c.configuracao.idCargoMembro = IDS.cargoComum;
  const eventos = criarManipuladores({ configuracao: c.configuracao, enviarLog: c.enviarLog, registrarErro: () => {} });
  await eventos.aoEntrarMembro({ id: IDS.comum, guild: c.servidor, user: { id: IDS.comum }, pending: false,
    roles: { cache: new Map(), add: async id => cargos.push(id) } });
  verificar.deepEqual(cargos, [IDS.cargoComum]);
  verificar.equal(c.enviados(), 0);
});

testar('encerrar remove timers e listeners e bloqueia os logs', async contexto => {
  const c = await cenario(contexto, { iniciar: false });
  const ouvintes = () => c.cliente.eventNames().reduce((total, evento) => total + c.cliente.listenerCount(evento), 0);
  const antes = ouvintes();
  c.estado.iniciar();
  c.estado.iniciar();
  await c.estado.validarTudo();
  verificar.ok(ouvintes() > antes);
  c.definirPermissoes(LOG, PRIVADO); // Deixa uma conferência marcada.
  c.estado.encerrar();
  verificar.equal(ouvintes(), antes);
  const consultas = c.consultas();
  await c.passar(CONFERIR_MS * 3);
  verificar.equal(c.consultas(), consultas);
  await verificarBloqueado(c, 0);
});

 testar('diagnóstico informa código da queda e retomada somente após revalidar', async contexto => {
  const c = await cenario(contexto);
  c.cliente.emit(Events.ShardDisconnect, { code: 1006, wasClean: false }, 0);
  verificar.ok(c.informes.some(texto => texto.includes('código=1006')));
  c.cliente.emit(Events.ShardResume, 0, 0);
  verificar.ok(!c.informes.some(texto => texto.includes('canais revalidados')));
  await c.passar(AGRUPAR_MS);
  verificar.ok(c.informes.some(texto => texto.includes('1 liberados; 0 bloqueados')));
 });
