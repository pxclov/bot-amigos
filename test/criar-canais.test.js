import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, Collection, PermissionFlagsBits } from 'discord.js';
import { lerConfiguracao } from '../src/config.js';
import { criarGestorCanais } from '../src/criar-canais.js';

const NOMES_LOGS = ['・entrada', '・saida', '・entrada-call', '・saida-call', '・bans', '・convite'];

function cenario({ admin = true, canais = [], logsAtivos = true, instagramAtivo = false, ids = {}, falharEm } = {}) {
  const criados = [], respostas = [], erros = [];
  const guardados = new Collection();
  const adicionar = dados => {
    const canal = { type: ChannelType.GuildText, topic: null, parentId: null, permissionsFor: () => ({ has: () => !dados.semPermissao }),
      guild: { id: 'servidor', roles: { cache: new Collection() } }, permissionOverwrites: { cache: new Collection() }, ...dados };
    guardados.set(canal.id, canal);
    return canal;
  };
  canais.forEach(adicionar);
  const configuracao = { idServidor: 'servidor', logsAtivos, instagramAtivo, idCargoInstagram: instagramAtivo ? 'cargo' : null,
    idCanalInstagram: null, idsCanaisLogs: { entrada: null, saida: null, entradaCall: null, saidaCall: null, moderacao: null,
      convite: null, voz: null, limpeza: null, ...ids } };
  const membroBot = { id: 'bot', permissions: { has: () => true } };
  const servidor = { id: 'servidor',
    roles: { fetch: async id => id === undefined || id === 'cargo' ? {} : null },
    members: { fetch: async () => ({ permissions: { has: permissao => admin && permissao === PermissionFlagsBits.Administrator } }),
      fetchMe: async () => membroBot },
    channels: { fetch: async () => guardados, create: async dados => {
      if (dados.name === falharEm) throw new Error('limite');
      criados.push(dados);
      return adicionar({ id: `novo-${criados.length}`, name: dados.name, topic: dados.topic, parentId: dados.parent });
    } } };
  const interacao = { guildId: 'servidor', guild: servidor, user: { id: 'autor' },
    deferReply: async () => {}, editReply: async ({ content }) => respostas.push(content) };
  // A privacidade tem testes próprios; aqui todo canal passa.
  const estadoLogs = { validarTudo: async () => {}, validarPendentes: async () => {}, situacao: () => ({ estado: 'seguro' }) };
  let instagramLigado = 0;
  const gestor = criarGestorCanais({ configuracao, estadoLogs, registrarErro: (...erro) => erros.push(erro), ligarInstagram: async () => { instagramLigado++; } });
  return { gestor, configuracao, servidor, membroBot, interacao, criados, respostas, erros, guardados, instagramLigado: () => instagramLigado };
}

testar('cria somente os canais que faltam, privados e na categoria dos outros logs', async () => {
  const c = cenario({ canais: [{ id: 'e', name: '・entrada', parentId: 'pasta' }, { id: 'b', name: 'punicoes', parentId: 'pasta' }], ids: { moderacao: 'b' } });
  await c.gestor.aoExecutar(c.interacao);
  verificar.deepEqual(c.criados.map(canal => canal.name), ['・saida', '・entrada-call', '・saida-call', '・convite']);
  for (const canal of c.criados) {
    verificar.equal(canal.parent, 'pasta');
    verificar.deepEqual(canal.permissionOverwrites[0], { id: 'servidor', deny: [PermissionFlagsBits.ViewChannel] });
    verificar.equal(canal.permissionOverwrites[1].id, 'bot');
  }
  verificar.equal(c.configuracao.idsCanaisLogs.entrada, 'e');
  verificar.equal(c.configuracao.idsCanaisLogs.moderacao, 'b');
  verificar.equal(c.configuracao.idsCanaisLogs.convite, 'novo-4');
  verificar.equal(c.configuracao.idsCanaisLogs.voz, null);
  verificar.equal(c.configuracao.idsCanaisLogs.limpeza, null);
  await c.gestor.aoExecutar(c.interacao);
  verificar.equal(c.criados.length, 4);
  verificar.match(c.respostas.at(-1), /Nenhum canal faltando\.$/);
});

testar('sem administrador, em outro servidor ou com logs desligados não cria nada', async () => {
  const semAdmin = cenario({ admin: false });
  await semAdmin.gestor.aoExecutar(semAdmin.interacao);
  await semAdmin.gestor.aoExecutar({ ...semAdmin.interacao, guildId: 'outro' });
  const desligado = cenario({ logsAtivos: false });
  await desligado.gestor.aoExecutar(desligado.interacao);
  verificar.equal(semAdmin.criados.length + desligado.criados.length, 0);
  verificar.equal(semAdmin.respostas.length, 1);
  verificar.match(desligado.respostas[0], /desligados/);
});

testar('pedidos simultâneos não duplicam canais e uma falha não impede os demais', async () => {
  const c = cenario({ falharEm: '・bans' });
  await Promise.all([c.gestor.aoExecutar(c.interacao), c.gestor.aoExecutar(c.interacao)]);
  verificar.deepEqual(c.criados.map(canal => canal.name), NOMES_LOGS.filter(nome => nome !== '・bans'));
  verificar.equal(c.erros.length, 1);
  verificar.ok(c.respostas.some(resposta => /Não consegui preparar: ・bans/.test(resposta)));
});

testar('canal existente sem permissão é informado, não duplicado', async () => {
  const c = cenario({ canais: [{ id: 'e', name: 'renomeado', semPermissao: true }], ids: { entrada: 'e' } });
  c.configuracao.idsCanaisLogs.entrada = null; // Resultado da validação na inicialização.
  await c.gestor.aoExecutar(c.interacao);
  verificar.equal(c.criados.some(canal => canal.name === '・entrada'), false);
  verificar.match(c.respostas[0], /Faltam permissões para o bot em <#e>/);
});

testar('inicialização reaproveita por nome ou tópico, sem criar canais', async () => {
  const c = cenario({ canais: [{ id: 'e', name: '・entrada' }, { id: 'c', name: 'outro-nome', topic: 'Canal do bot [convite]. x' },
    { id: 's', name: '・saida', semPermissao: true }] });
  const faltando = await c.gestor.reaproveitar(c.servidor, c.membroBot);
  verificar.equal(c.configuracao.idsCanaisLogs.entrada, 'e');
  verificar.equal(c.configuracao.idsCanaisLogs.convite, 'c');
  verificar.deepEqual(faltando, ['・saida', '・entrada-call', '・saida-call', '・bans']);
  verificar.equal(c.criados.length, 0);
});

testar('canal do Instagram é criado visível e entra em uso com o cargo configurado', async () => {
  const c = cenario({ logsAtivos: false, instagramAtivo: true });
  c.configuracao.idCargoInstagram = null; // A validação limpa o cargo quando o canal some.
  await c.gestor.aoExecutar(c.interacao);
  verificar.deepEqual(c.criados.map(canal => canal.name), ['insta']);
  verificar.equal(c.criados[0].permissionOverwrites, undefined);
  verificar.equal(c.configuracao.idCanalInstagram, 'novo-1');
  verificar.equal(c.configuracao.idCargoInstagram, 'cargo');
  verificar.equal(c.instagramLigado(), 1);
});

testar('configuração aceita canais criáveis sem ID, mas mute e limpeza ainda exigem', () => {
  const ambiente = { TOKEN_DISCORD: 't', ID_SERVIDOR: '123456789012345678', ATIVAR_CARGO_AUTOMATICO: 'false',
    ATIVAR_LOGS_VOZ: 'false', ATIVAR_LOGS_LIMPEZA: 'false', ID_CARGO_INSTAGRAM: '223456789012345678' };
  const configuracao = lerConfiguracao(ambiente);
  verificar.equal(Object.values(configuracao.idsCanaisLogs).some(Boolean), false);
  verificar.equal(configuracao.logsAtivos, true);
  verificar.equal(configuracao.instagramAtivo, true);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ATIVAR_LOGS_VOZ: 'true' }), /ID_CANAL_VOZ/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ATIVAR_LOGS_LIMPEZA: 'true' }), /ID_CANAL_LIMPEZA/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CARGO_INSTAGRAM: 'x' }), /ID_CARGO_INSTAGRAM/);
});
