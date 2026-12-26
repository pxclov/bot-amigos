import { ChannelType, Events } from 'discord.js';
import { avaliarCanalLog } from './canais.js';
import { membrosComAcesso } from './privacidade.js';

export const AGRUPAR_MS = 1000;
export const REPETIR_MS = 30_000;
export const CONFERIR_MS = 5 * 60_000;
// Um pouco mais que a conferência periódica: se ela falhar ou travar, a aprovação vence.
export const VALIDADE_MS = 6 * 60_000;

// Guarda em memória quais canais de log podem receber mensagens agora: seguro, inseguro ou pendente.
export function criarEstadoLogs({ cliente, configuracao, registrarErro, informar = console.log }) {
  const canais = new Map();
  const avisos = new Map();
  const ouvintes = [];
  let conectado = true;
  let encerrado = false;
  let quedaAvisada = false;
  let precisaCompleta = true;
  let rodando = 0;
  let fila = Promise.resolve();
  let espera = null;
  let esperaAte = 0;
  let conferencia = null;

  const destinos = () => [...new Set(Object.values(configuracao.idsCanaisLogs).filter(Boolean))];
  const obterServidor = () => cliente.guilds.cache.get(configuracao.idServidor);
  const online = () => !encerrado && conectado && Boolean(obterServidor()?.available);
  function entrada(id) {
    if (!canais.has(id)) canais.set(id, { estado: 'pendente', validadoEm: null, versao: 0 });
    return canais.get(id);
  }

  function publicar(id, estado, { motivo = '', quem = [], invalido = false } = {}) {
    Object.assign(entrada(id), { estado, motivo, quem, invalido });
    if ((avisos.get(id) ?? '') === motivo) return;
    if (motivo) {
      avisos.set(id, motivo);
      const categorias = Object.entries(configuracao.idsCanaisLogs).filter(([, destino]) => destino === id).map(([nome]) => nome);
      registrarErro(`Logs de ${categorias.join(', ')} suspensos no canal ${id}`, new Error(motivo));
    } else {
      avisos.delete(id);
      informar(`Logs liberados de novo no canal ${id}.`);
    }
  }

  function agendar(ms) {
    if (!online()) return;
    const quando = Date.now() + ms;
    if (espera && esperaAte <= quando) return; // Eventos próximos aproveitam a conferência já marcada.
    clearTimeout(espera);
    esperaAte = quando;
    espera = setTimeout(() => {
      espera = null;
      if (rodando) agendar(AGRUPAR_MS);
      else rodar(false);
    }, ms);
  }

  function invalidar(ids = destinos(), { completa = false, esperar = AGRUPAR_MS } = {}) {
    if (encerrado || !ids.length) return;
    for (const id of ids) {
      const atual = entrada(id);
      atual.versao++;
      atual.estado = 'pendente';
    }
    // Uma resposta pedida antes deste evento pode regravar dados velhos no cache; nesse caso só outra consulta resolve.
    precisaCompleta ||= completa || rodando > 0;
    agendar(esperar);
  }

  async function buscarMembro(servidor, id, force) {
    try { await servidor.members.fetch({ user: id, force }); }
    catch (erro) {
      if (![10007, 10013].includes(erro.code)) throw erro;
      servidor.members.cache.delete(id); // Saiu do servidor: conta como membro comum.
    }
  }

  async function buscarCanal(id) {
    try { return await cliente.channels.fetch(id); }
    catch (erro) {
      if ([10003, 50001].includes(erro.code)) return null;
      throw erro;
    }
  }

  // Completa: busca servidor (cargos e dono), canais, bot e membros com permissão individual, uma vez para todos os destinos.
  // Parcial: usa o que os eventos já trouxeram e consulta só o que faltar.
  async function carregar(alvo, completa) {
    const servidor = obterServidor();
    const [lista] = completa ? await Promise.all([servidor.channels.fetch(),
      cliente.guilds.fetch({ guild: servidor.id, force: true, withCounts: false })]) : [null];
    await servidor.members.fetchMe({ force: completa });
    const encontrados = new Map();
    const consultados = new Set();
    for (const id of alvo) {
      const canal = completa ? lista.get(id) : await buscarCanal(id);
      if (!canal || canal.guildId !== servidor.id || canal.type !== ChannelType.GuildText) continue;
      encontrados.set(id, canal);
      for (const idMembro of membrosComAcesso(canal, cliente.user.id)) {
        if (consultados.has(idMembro)) continue;
        consultados.add(idMembro);
        await buscarMembro(servidor, idMembro, completa);
      }
    }
    return encontrados;
  }

  async function rodada(pedidaCompleta) {
    if (!online()) return;
    const completa = pedidaCompleta || precisaCompleta;
    const alvo = destinos().filter(id => completa || entrada(id).estado === 'pendente');
    if (!alvo.length) return;
    precisaCompleta = false;
    const versoes = new Map(alvo.map(id => [id, entrada(id).versao]));
    // Quem foi invalidado durante a consulta continua pendente; a próxima rodada já está marcada.
    const semMudanca = () => alvo.filter(id => entrada(id).versao === versoes.get(id));
    let encontrados;
    try { encontrados = await carregar(alvo, completa); }
    catch (erro) {
      precisaCompleta = true;
      if (!online()) return;
      for (const id of semMudanca()) publicar(id, 'pendente', { motivo: `não foi possível conferir a privacidade: ${erro.message}` });
      agendar(REPETIR_MS);
      return;
    }
    if (!online()) return;
    const recuperando = quedaAvisada;
    const { me } = obterServidor().members;
    for (const id of semMudanca()) {
      const canal = encontrados.get(id);
      const problema = canal ? avaliarCanalLog(canal, me)
        : { motivo: 'o canal foi excluído, não é de texto, está em outro servidor ou o bot não tem acesso', invalido: true };
      publicar(id, problema ? 'inseguro' : 'seguro', problema ?? {});
      entrada(id).validadoEm = Date.now();
    }
    if (recuperando && destinos().every(id => entrada(id).estado !== 'pendente')) {
      const seguros = destinos().filter(id => entrada(id).estado === 'seguro').length;
      informar(`Conexão restabelecida e canais revalidados: ${seguros} liberados; ${destinos().length - seguros} bloqueados.`);
      quedaAvisada = false;
    }
  }

  // Uma rodada por vez; as pedidas durante outra esperam a vez.
  function rodar(completa) {
    rodando++;
    fila = fila.then(() => rodada(completa)).catch(erro => registrarErro('Falha ao conferir a privacidade dos logs', erro))
      .finally(() => { rodando--; });
    return fila;
  }

  function cair() {
    invalidar(undefined, { completa: true });
    clearTimeout(espera);
    espera = null;
    if (!quedaAvisada && destinos().length) informar('Conexão com o servidor perdida: logs suspensos até uma nova conferência.');
    quedaAvisada = true;
  }

  function ouvir(evento, funcao) {
    ouvintes.push([evento, funcao]);
    cliente.on(evento, funcao);
  }

  function ligarEventos() {
    const doServidor = servidor => servidor?.id === configuracao.idServidor;
    const aoMudarCanal = canal => invalidar(destinos().filter(id =>
      id === canal.id || cliente.channels.cache.get(id)?.parentId === canal.id));
    const aoMudarMembro = membro => {
      if (!doServidor(membro.guild)) return;
      invalidar(destinos().filter(id => membro.id === cliente.user.id
        || cliente.channels.cache.get(id)?.permissionOverwrites?.cache.has(membro.id)));
    };
    const aoMudarCargo = cargo => { if (doServidor(cargo.guild)) invalidar(); };
    const aoVoltar = () => { conectado = true; invalidar(undefined, { completa: true }); };

    ouvir(Events.ChannelUpdate, (_, canal) => aoMudarCanal(canal));
    ouvir(Events.ChannelDelete, aoMudarCanal);
    ouvir(Events.GuildRoleCreate, aoMudarCargo);
    ouvir(Events.GuildRoleDelete, aoMudarCargo);
    ouvir(Events.GuildRoleUpdate, (antigo, novo) => { if (!antigo.permissions.equals(novo.permissions)) aoMudarCargo(novo); });
    ouvir(Events.GuildMemberUpdate, (_, membro) => aoMudarMembro(membro));
    // O discord.js usa este evento, no lugar do anterior, quando o membro ainda não estava no cache.
    ouvir(Events.GuildMemberAvailable, aoMudarMembro);
    ouvir(Events.GuildMemberAdd, aoMudarMembro);
    ouvir(Events.GuildMemberRemove, aoMudarMembro);
    ouvir(Events.GuildUpdate, (antigo, novo) => { if (doServidor(novo) && antigo.ownerId !== novo.ownerId) invalidar(); });
    ouvir(Events.ShardDisconnect, (evento, id) => {
      informar(`Gateway desconectado: shard=${id ?? 'desconhecido'}; código=${evento?.code ?? 'desconhecido'}; encerramento normal=${evento?.wasClean ?? 'desconhecido'}.`);
      conectado = false; cair();
    });
    ouvir(Events.ShardReconnecting, id => {
      informar(`Gateway reconectando: shard=${id ?? 'desconhecido'}.`);
      conectado = false; cair();
    });
    for (const evento of [Events.ShardResume, Events.ShardReady]) ouvir(evento, aoVoltar);
    for (const evento of [Events.GuildUnavailable, Events.GuildDelete]) ouvir(evento, servidor => { if (doServidor(servidor)) cair(); });
    for (const evento of [Events.GuildAvailable, Events.GuildCreate]) {
      ouvir(evento, servidor => { if (doServidor(servidor)) invalidar(undefined, { completa: true }); });
    }
  }

  return {
    iniciar() {
      if (conferencia || encerrado) return;
      ligarEventos();
      conferencia = setInterval(() => {
        if (!rodando) { rodar(true); return; }
        precisaCompleta = true;
        agendar(AGRUPAR_MS);
      }, CONFERIR_MS);
    },
    // Só memória: chamada antes de cada log, nunca consulta o Discord.
    podeEnviar(id) {
      const atual = canais.get(id);
      if (!online() || atual?.estado !== 'seguro') return false;
      if (Date.now() - atual.validadoEm < VALIDADE_MS) return true;
      publicar(id, 'pendente', { motivo: 'a última conferência de privacidade venceu' });
      return false;
    },
    situacao: id => ({ ...entrada(id) }),
    validarTudo: () => rodar(true),
    validarPendentes: () => rodar(false),
    // A aprovação estava errada ou velha; espera mais para um erro que se repete não virar uma consulta por log.
    aoFalharEnvio: id => invalidar([id], { completa: true, esperar: REPETIR_MS }),
    encerrar() {
      encerrado = true;
      clearTimeout(espera);
      clearInterval(conferencia);
      for (const [evento, funcao] of ouvintes.splice(0)) cliente.off(evento, funcao);
    },
  };
}
