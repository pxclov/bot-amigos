import testar from 'node:test';
import verificar from 'node:assert/strict';
import { AuditLogEvent } from 'discord.js';
import { lerConfiguracao } from '../src/config.js';
import { criarManipuladores } from '../src/events.js';

const servidor = { id: '123456789012345678' };
const configuracao = { idServidor: servidor.id, idCargoMembro: '223456789012345678' };
const AGORA = Date.parse('2026-12-03T12:00:00Z');
function prepararTeste(enviar) {
  const registros = [];
  const categorias = [];
  const erros = [];
  const manipuladores = criarManipuladores({ configuracao, enviarLog: enviar ?? (async (dados, categoria) => { registros.push(dados); categorias.push(categoria); }),
    registrarErro: (...argumentos) => erros.push(argumentos), agora: () => AGORA });
  return { ...manipuladores, registros, categorias, erros };
}
function criarMembro(extra = {}) {
  const cargosEmCache = new Set();
  return { id: '323456789012345678', user: { tag: 'amigo' }, guild: servidor, pending: false,
    roles: { cache: cargosEmCache, add: async id => cargosEmCache.add(id) }, ...extra };
}
function criarEstadoVoz(extra = {}) {
  return { id: '323456789012345678', guild: servidor, member: criarMembro(), channelId: 'call1',
    selfMute: false, selfDeaf: false, serverMute: false, serverDeaf: false, ...extra };
}
function criarRegistroAuditoria(acao, extra = {}) {
  return { id: 'audit1', action: acao, targetId: '323456789012345678', executorId: '423456789012345678',
    reason: 'Teste', changes: [], ...extra };
}

testar('configuração exige token e IDs numéricos válidos', () => {
  verificar.throws(() => lerConfiguracao({}), /TOKEN_DISCORD/);
  const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: servidor.id, ID_CARGO_MEMBRO: configuracao.idCargoMembro,
    ID_CANAL_LOGS: '523456789012345678', ID_CANAL_LIMPEZA: '1577933695937945772' };
  verificar.equal(lerConfiguracao(ambiente).idServidor, servidor.id);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_SERVIDOR: 'servidor' }), /ID_SERVIDOR/);
  verificar.equal(lerConfiguracao(ambiente).idCanalInstagram, null);
  verificar.equal(lerConfiguracao(ambiente).idCargoInstagram, null);
  verificar.equal(lerConfiguracao(ambiente).idCanalBaus, null);
  verificar.equal(lerConfiguracao({ ...ambiente, ID_SERVIDOR: '1555405459920392223' }).idCanalBaus, '1579309049588219905');
  verificar.equal(lerConfiguracao({ ...ambiente, ID_CANAL_BAUS: '123456789012345679' }).idCanalBaus, '123456789012345679');
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_BAUS: 'inválido' }), /ID_CANAL_BAUS/);
  verificar.equal(lerConfiguracao({ ...ambiente, ID_SERVIDOR: '1555405459920392223', ATIVAR_INSTAGRAM: 'true' }).idCargoInstagram, '1577979049274380378');
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_INSTAGRAM: '123456789012345679' }), /ID_CARGO_INSTAGRAM/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_INSTAGRAM: '123456789012345679', ID_CARGO_INSTAGRAM: 'inválido' }), /ID_CARGO_INSTAGRAM/);
  verificar.equal(lerConfiguracao({ ...ambiente, ID_SERVIDOR: '1555405459920392223', ATIVAR_INSTAGRAM: 'true' }).idCanalInstagram, '1577976880731259021');
  verificar.equal(lerConfiguracao({ ...ambiente, ID_CANAL_INSTAGRAM: '123456789012345679', ID_CARGO_INSTAGRAM: '1577979049274380378' }).idCanalInstagram, '123456789012345679');
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_INSTAGRAM: 'inválido' }), /ID_CANAL_INSTAGRAM/);
});

testar('configuração resolve sete canais distintos sem precisar do canal padrão', () => {
  const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: servidor.id, ID_CARGO_MEMBRO: configuracao.idCargoMembro,
    ID_CANAL_ENTRADA: '1577923136035356702', ID_CANAL_SAIDA: '1577923187981946961',
    ID_CANAL_VOZ: '1577923278193041408', ID_CANAL_MODERACAO: '1577923321138384937',
    ID_CANAL_ENTRADA_CALL: '1577931796249710642', ID_CANAL_SAIDA_CALL: '1577931726498299934',
    ID_CANAL_LIMPEZA: '1577933695937945772' };
  verificar.deepEqual(lerConfiguracao(ambiente).idsCanaisLogs, {
    entrada: ambiente.ID_CANAL_ENTRADA, saida: ambiente.ID_CANAL_SAIDA,
    voz: ambiente.ID_CANAL_VOZ, moderacao: ambiente.ID_CANAL_MODERACAO,
    entradaCall: ambiente.ID_CANAL_ENTRADA_CALL, saidaCall: ambiente.ID_CANAL_SAIDA_CALL,
    limpeza: ambiente.ID_CANAL_LIMPEZA,
  });
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_VOZ: '' }), /ID_CANAL_VOZ/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_SAIDA: 'inválido' }), /ID_CANAL_SAIDA/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_ENTRADA_CALL: 'inválido' }), /ID_CANAL_ENTRADA_CALL/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_SAIDA_CALL: 'inválido' }), /ID_CANAL_SAIDA_CALL/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_LIMPEZA: 'inválido' }), /ID_CANAL_LIMPEZA/);
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_CANAL_LIMPEZA: '' }), /Preencha ID_CANAL_LIMPEZA/);
});

testar('canal padrão mantém compatibilidade e canais específicos têm prioridade', () => {
  const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: servidor.id, ID_CARGO_MEMBRO: configuracao.idCargoMembro,
    ID_CANAL_LOGS: '523456789012345678', ID_CANAL_ENTRADA: '1577923136035356702', ID_CANAL_LIMPEZA: '1577933695937945772' };
  verificar.deepEqual(lerConfiguracao(ambiente).idsCanaisLogs, {
    entrada: ambiente.ID_CANAL_ENTRADA, saida: ambiente.ID_CANAL_LOGS,
    voz: ambiente.ID_CANAL_LOGS, moderacao: ambiente.ID_CANAL_LOGS,
    entradaCall: ambiente.ID_CANAL_LOGS, saidaCall: ambiente.ID_CANAL_LOGS,
    limpeza: ambiente.ID_CANAL_LIMPEZA,
  });
});

testar('configuração antiga usa o canal de voz para entrada e saída de call', () => {
  const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: servidor.id, ID_CARGO_MEMBRO: configuracao.idCargoMembro,
    ID_CANAL_LOGS: '523456789012345678', ID_CANAL_VOZ: '1577923278193041408', ID_CANAL_LIMPEZA: '1577933695937945772' };
  const canais = lerConfiguracao(ambiente).idsCanaisLogs;
  verificar.equal(canais.entradaCall, ambiente.ID_CANAL_VOZ);
  verificar.equal(canais.saidaCall, ambiente.ID_CANAL_VOZ);
});

testar('limpeza explicitamente reativada mantém destino próprio, sem usar o canal de ban', () => {
  const ambiente = { TOKEN_DISCORD: 'token', ID_SERVIDOR: '1555405459920392223',
    ID_CARGO_MEMBRO: configuracao.idCargoMembro, ID_CANAL_LOGS: '523456789012345678',
    ID_CANAL_MODERACAO: '1577923321138384937', ATIVAR_LOGS_LIMPEZA: 'true' };
  for (const valor of [undefined, '', '   ']) {
    const canais = lerConfiguracao({ ...ambiente, ID_CANAL_LIMPEZA: valor }).idsCanaisLogs;
    verificar.equal(canais.limpeza, '1577933695937945772');
    verificar.notEqual(canais.limpeza, canais.moderacao);
    verificar.notEqual(canais.limpeza, ambiente.ID_CANAL_LOGS);
  }
  verificar.equal(lerConfiguracao({ ...ambiente, ID_CANAL_LIMPEZA: '623456789012345678' }).idsCanaisLogs.limpeza,
    '623456789012345678');
  verificar.throws(() => lerConfiguracao({ ...ambiente, ID_SERVIDOR: servidor.id }), /Preencha ID_CANAL_LIMPEZA/);
});

testar('encaminha entrada, saída, calls, mute e punições para suas categorias', async () => {
  const cenario = prepararTeste();
  await cenario.aoEntrarMembro(criarMembro());
  await cenario.aoSairMembro(criarMembro());
  await cenario.aoAtualizarVoz(criarEstadoVoz({ channelId: null }), criarEstadoVoz());
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ channelId: 'call2' }));
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ channelId: null }));
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ selfMute: true }));
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberBanAdd, { id: 'ban' }), servidor);
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberBanRemove, { id: 'unban' }), servidor);
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberKick, { id: 'kick' }), servidor);
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberUpdate, { id: 'timeout', changes: [
    { key: 'communication_disabled_until', new: new Date(AGORA + 60_000).toISOString() },
  ] }), servidor);
  verificar.deepEqual(cenario.categorias, ['entrada', 'saida', 'entradaCall', 'saidaCall', 'entradaCall', 'saidaCall', 'voz',
    'moderacao', 'moderacao', 'moderacao', 'moderacao']);
});

testar('entrada atribui cargo, registra membro e ignora outros servidores', async () => {
  const cenario = prepararTeste();
  const membro = criarMembro();
  await cenario.aoEntrarMembro(membro);
  verificar.ok(membro.roles.cache.has(configuracao.idCargoMembro));
  verificar.equal(cenario.registros[0].title, 'Membro entrou no servidor');
  const outroMembro = criarMembro({ guild: { id: 'outro' } });
  await cenario.aoEntrarMembro(outroMembro);
  verificar.equal(outroMembro.roles.cache.size, 0);
  verificar.equal(cenario.registros.length, 1);
});

testar('aguarda triagem e não reatribui cargo em atualização comum', async () => {
  const cenario = prepararTeste();
  const membro = criarMembro({ pending: true });
  await cenario.aoEntrarMembro(membro);
  verificar.equal(membro.roles.cache.size, 0);
  await cenario.aoAtualizarMembro(membro, { ...membro, pending: false });
  verificar.ok(membro.roles.cache.has(configuracao.idCargoMembro));
  membro.roles.cache.clear();
  await cenario.aoAtualizarMembro({ ...membro, pending: false }, { ...membro, pending: false });
  verificar.equal(membro.roles.cache.size, 0);
});

testar('falha no cargo gera erro visível e ainda registra entrada', async () => {
  const cenario = prepararTeste();
  await cenario.aoEntrarMembro(criarMembro({ roles: { cache: new Set(), add: async () => { throw new Error('Sem permissão'); } } }));
  verificar.equal(cenario.erros.length, 1);
  verificar.deepEqual(cenario.registros.map(registro => registro.title), ['Falha ao atribuir cargo', 'Membro entrou no servidor']);
  verificar.deepEqual(cenario.categorias, ['entrada', 'entrada']);
});

testar('falha no envio de registros não impede o cargo automático', async () => {
  const cenario = prepararTeste(async () => { throw new Error('Canal indisponível'); });
  const membro = criarMembro();
  await verificar.rejects(cenario.aoEntrarMembro(membro), /Canal indisponível/);
  verificar.ok(membro.roles.cache.has(configuracao.idCargoMembro));
});

testar('saída não inventa causa ou responsável', async () => {
  const cenario = prepararTeste();
  await cenario.aoSairMembro(criarMembro());
  verificar.equal(cenario.registros[0].title, 'Membro saiu do servidor');
  verificar.equal(cenario.registros[0].fields.some(campo => campo.name === 'Responsável'), false);
});

testar('entrada, troca e saída de call não geram falsos mutes', async () => {
  const cenario = prepararTeste();
  await cenario.aoAtualizarVoz(criarEstadoVoz({ channelId: null }), criarEstadoVoz({ selfMute: true }));
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ channelId: 'call2' }));
  await cenario.aoAtualizarVoz(criarEstadoVoz({ selfMute: true }), criarEstadoVoz({ channelId: null }));
  verificar.deepEqual(cenario.registros.map(registro => registro.title), ['Entrou na call', 'Saiu da call', 'Entrou na call', 'Saiu da call']);
  verificar.deepEqual(cenario.categorias, ['entradaCall', 'saidaCall', 'entradaCall', 'saidaCall']);
  verificar.equal(cenario.registros[1].fields[1].value, '<#call1>');
  verificar.equal(cenario.registros[1].fields[2].value, '<#call2>');
  verificar.equal(cenario.registros[2].fields[1].value, '<#call2>');
  verificar.equal(cenario.registros[2].fields[2].value, '<#call1>');
});

testar('falha no log de saída não impede entrada e mute durante uma troca de call', async () => {
  const categorias = [];
  const cenario = prepararTeste(async (dados, categoria) => {
    categorias.push(categoria);
    if (categoria === 'saidaCall') throw new Error('Canal indisponível');
  });
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ channelId: 'call2', selfMute: true }));
  verificar.deepEqual(categorias, ['saidaCall', 'entradaCall', 'voz']);
  verificar.equal(cenario.erros.length, 1);
});

testar('registra mute/desmute de microfone e ouvidos, próprio e de moderação', async () => {
  for (const chave of ['selfMute', 'selfDeaf', 'serverMute', 'serverDeaf']) {
    const cenario = prepararTeste();
    await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ [chave]: true }));
    await cenario.aoAtualizarVoz(criarEstadoVoz({ [chave]: true }), criarEstadoVoz());
    verificar.equal(cenario.registros.length, 2, chave);
    verificar.notEqual(cenario.registros[0].fields[2].value, cenario.registros[1].fields[2].value);
  }
  const cenario = prepararTeste();
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz());
  verificar.equal(cenario.registros.length, 0);
});

testar('ban, desban e expulsão incluem o responsável exato e deduplicam', async () => {
  const cenario = prepararTeste();
  for (const [acao, titulo] of [[AuditLogEvent.MemberKick, 'Membro expulso'],
    [AuditLogEvent.MemberBanAdd, 'Membro banido'], [AuditLogEvent.MemberBanRemove, 'Banimento removido']]) {
    const registroAuditoria = criarRegistroAuditoria(acao, { id: String(acao) });
    await cenario.aoCriarRegistroAuditoria(registroAuditoria, servidor);
    await cenario.aoCriarRegistroAuditoria(registroAuditoria, servidor);
    verificar.equal(cenario.registros.at(-1).title, titulo);
    verificar.match(cenario.registros.at(-1).fields[1].value, /423456789012345678/);
  }
  verificar.equal(cenario.registros.length, 3);
});

testar('castigos aplicados, alterados e removidos sem duplicar atualizações de cargos', async () => {
  const cenario = prepararTeste();
  const fimFuturo = new Date(AGORA + 60_000).toISOString();
  for (const [id, anterior, valor] of [['1', null, fimFuturo], ['2', fimFuturo, new Date(AGORA + 120_000).toISOString()], ['3', fimFuturo, null]]) {
    await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberUpdate, { id, changes: [{ key: 'communication_disabled_until', old: anterior, new: valor }] }), servidor);
  }
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberUpdate, { id: '4', changes: [{ key: 'nick', new: 'teste' }] }), servidor);
  verificar.deepEqual(cenario.registros.map(registro => registro.title), ['Castigo aplicado', 'Castigo alterado', 'Castigo removido']);
  verificar.match(cenario.registros[0].fields.at(-1).value, /<t:\d+:F>/);
});

testar('eventos de voz e moderação de outro servidor são ignorados', async () => {
  const cenario = prepararTeste();
  await cenario.aoAtualizarVoz(criarEstadoVoz(), criarEstadoVoz({ guild: { id: 'outro' }, selfMute: true }));
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberKick), { id: 'outro' });
  verificar.equal(cenario.registros.length, 0);
});

testar('limita campos e aceita auditoria sem usuário ou motivo', async () => {
  const cenario = prepararTeste();
  await cenario.aoCriarRegistroAuditoria(criarRegistroAuditoria(AuditLogEvent.MemberBanAdd, { reason: 'a'.repeat(2000), executorId: null }), servidor);
  verificar.equal(cenario.registros[0].fields[2].value.length, 1024);
  verificar.equal(cenario.registros[0].fields[1].value, 'Não informado pelo Discord');
});
