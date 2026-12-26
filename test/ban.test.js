import testar from 'node:test';
import verificar from 'node:assert/strict';
import { AuditLogEvent, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { criarComandoBan, criarManipuladorBan, registrarComandoBan } from '../src/ban.js';
import { criarManipuladores } from '../src/events.js';

function cenario() {
  const configuracao = { idServidor: 'servidor' };
  const respostas = [], bans = [], erros = [];
  const membro = (id, posicao) => ({ id, permissions: { has: permissao => permissao === PermissionFlagsBits.BanMembers },
    roles: { highest: { posicao, comparePositionTo(outro) { return this.posicao - outro.posicao; } } } });
  const autor = membro('autor', 5), bot = membro('bot', 10), alvo = membro('alvo', 2);
  const servidor = { id: 'servidor', ownerId: 'dono', roles: { fetch: async () => {} }, members: {
    fetch: async ({ user, force }) => { verificar.equal(force, true); return user === autor.id ? autor : alvo; },
    fetchMe: async ({ force }) => { verificar.equal(force, true); return bot; },
    ban: async (id, opcoes) => bans.push({ id, ...opcoes }),
  } };
  const interacao = { guildId: 'servidor', guild: servidor, commandName: 'ban', isChatInputCommand: () => true,
    user: { id: autor.id }, client: { user: { id: bot.id } }, deferred: false,
    options: { getUser: () => ({ id: alvo.id }), getString: () => 'Quebra de regras' },
    reply: async resposta => respostas.push(resposta),
    deferReply: async resposta => { interacao.deferred = true; respostas.push(resposta); },
    editReply: async resposta => respostas.push(resposta),
  };
  const executar = criarManipuladorBan({ configuracao, registrarErro: (...dados) => erros.push(dados) });
  return { configuracao, executar, interacao, servidor, autor, bot, alvo, respostas, bans, erros };
}

testar('r!ban registra usuário obrigatório, motivo opcional e permissão Banir Membros sem substituir /ig', async () => {
  const comando = criarComandoBan().toJSON();
  verificar.equal(comando.default_member_permissions, String(PermissionFlagsBits.BanMembers));
  verificar.equal(comando.options[0].name, 'usuario');
  verificar.equal(comando.options[0].type, 6);
  verificar.equal(comando.options[0].required, true);
  verificar.equal(comando.options[1].max_length, 400);
  let registrado;
  await registrarComandoBan({ guilds: { fetch: async id => {
    verificar.equal(id, 'servidor');
    return { commands: { create: async dados => { registrado = dados; } } };
  } } }, { idServidor: 'servidor' });
  verificar.deepEqual(registrado, comando);
});

testar('r!ban bane o alvo correto, preserva mensagens e registra solicitante e motivo no log existente', async () => {
  const c = cenario();
  await c.executar(c.interacao);
  verificar.deepEqual(c.bans, [{ id: 'alvo', reason: 'r!ban solicitado por autor | Motivo: Quebra de regras', deleteMessageSeconds: 0 }]);
  verificar.equal(c.respostas[0].flags, MessageFlags.Ephemeral);
  verificar.match(c.respostas.at(-1).content, /foi banido por <@[^>]+>\.$/);
  verificar.deepEqual(c.respostas.at(-1).allowedMentions, { parse: [] });
  const logs = [];
  const manipuladores = criarManipuladores({ configuracao: c.configuracao, enviarLog: async (dados, categoria) => logs.push({ dados, categoria }), registrarErro: () => {} });
  const registro = { id: 'auditoria', action: AuditLogEvent.MemberBanAdd, targetId: 'alvo', executorId: 'bot', reason: c.bans[0].reason };
  await manipuladores.aoCriarRegistroAuditoria(registro, c.servidor);
  await manipuladores.aoCriarRegistroAuditoria(registro, c.servidor);
  verificar.equal(logs.length, 1);
  verificar.equal(logs[0].categoria, 'moderacao');
  verificar.match(logs[0].dados.fields.find(campo => campo.name === 'Motivo').value, /solicitado por autor/);
});

testar('r!ban bloqueia falta de permissão atual mesmo quando a interação possui permissão antiga', async () => {
  for (const tipo of ['autor', 'bot']) {
    const c = cenario();
    c[tipo].permissions.has = () => false;
    c.interacao.memberPermissions = { has: () => true };
    await c.executar(c.interacao);
    verificar.equal(c.bans.length, 0);
    verificar.match(c.respostas.at(-1).content, /permissão Banir Membros/);
  }
});

testar('r!ban impede auto-ban, ban do dono e ban do próprio bot', async () => {
  for (const id of ['autor', 'dono', 'bot']) {
    const c = cenario(); c.alvo.id = id;
    await c.executar(c.interacao);
    verificar.equal(c.bans.length, 0);
    verificar.match(c.respostas.at(-1).content, /Não é possível/);
  }
});

testar('r!ban respeita cargos iguais e superiores aos do autor e do bot', async () => {
  for (const tipo of ['autor', 'bot']) for (const diferenca of [0, 1]) {
    const c = cenario();
    c.alvo.roles.highest.posicao = c[tipo].roles.highest.posicao + diferenca;
    if (tipo === 'bot') c.servidor.ownerId = c.autor.id;
    await c.executar(c.interacao);
    verificar.equal(c.bans.length, 0);
    verificar.match(c.respostas.at(-1).content, /cargo/);
  }
});

testar('r!ban permite ao dono superar sua hierarquia e aceita motivo vazio', async () => {
  const c = cenario(); c.servidor.ownerId = c.autor.id;
  c.alvo.roles.highest.posicao = 7;
  c.interacao.options.getString = () => null;
  await c.executar(c.interacao);
  verificar.equal(c.bans.length, 1);
  verificar.match(c.bans[0].reason, /Não informado/);
});

testar('r!ban ignora outros comandos e recusa DM, outro servidor, motivo longo e alvo ausente', async () => {
  for (const tipo of ['comando', 'dm', 'servidor', 'motivo', 'ausente']) {
    const c = cenario();
    if (tipo === 'comando') c.interacao.commandName = 'ig';
    if (tipo === 'dm') { c.interacao.guild = null; c.interacao.guildId = null; }
    if (tipo === 'servidor') c.interacao.guildId = 'outro';
    if (tipo === 'motivo') c.interacao.options.getString = () => 'x'.repeat(401);
    if (tipo === 'ausente') c.servidor.members.fetch = async ({ user }) => {
      if (user === 'autor') return c.autor;
      throw Object.assign(new Error('Unknown Member'), { code: 10007 });
    };
    await c.executar(c.interacao);
    verificar.equal(c.bans.length, 0);
    if (tipo === 'comando') verificar.equal(c.respostas.length, 0);
    else verificar.ok(c.respostas.at(-1).content);
  }
});

testar('r!ban impede bans simultâneos do mesmo alvo e libera o bloqueio após falha', async () => {
  const c = cenario();
  let falhar, avisarInicio;
  const iniciado = new Promise(resolver => { avisarInicio = resolver; });
  c.servidor.members.ban = async () => { avisarInicio(); await new Promise((_, rejeitar) => { falhar = rejeitar; }); };
  const primeira = c.executar(c.interacao);
  await iniciado;
  await c.executar({ ...c.interacao });
  verificar.match(c.respostas.at(-1).content, /em andamento/);
  falhar(new Error('Sem permissão'));
  await primeira;
  verificar.match(c.respostas.at(-1).content, /Não consegui confirmar o ban/);
  c.servidor.members.ban = async (id, opcoes) => c.bans.push({ id, ...opcoes });
  await c.executar(c.interacao);
  verificar.equal(c.bans.length, 1);
});

testar('r!ban não anuncia falha no ban nem repete a ação quando a confirmação falha', async () => {
  const c = cenario(); let tentativas = 0;
  c.interacao.editReply = async resposta => { if (++tentativas === 1) throw new Error('Resposta indisponível'); c.respostas.push(resposta); };
  await c.executar(c.interacao);
  verificar.equal(c.bans.length, 1);
  verificar.match(c.respostas.at(-1).content, /foi banido por/);
});
