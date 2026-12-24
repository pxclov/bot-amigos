import { PermissionFlagsBits } from 'discord.js';
import { mensagemComIcone } from './icones.js';
import { criarControleBloqueios } from './bloqueios.js';

const COMANDOS_LIMPEZA = new Set(['cl', 'tomalerda', 'eliefi']);
const USUARIOS_ELIEFI = new Set(['1390601734132596837', '530971580780511244']);
const QUATORZE_DIAS = 14 * 24 * 60 * 60 * 1000;

async function apagarMensagem(mensagem) {
  try {
    await mensagem.delete();
    return 1;
  } catch (erro) {
    // Outro moderador ou outra limpeza pode já ter removido a mensagem.
    if (erro.code === 10008) return 0;
    throw erro;
  }
}

export async function limparMensagensDoAutor(canal, idAutor, antesDe, agora = Date.now, verificarAcesso = () => {}) {
  let totalApagadas = 0;
  let cursor = antesDe;
  while (true) {
    verificarAcesso();
    const pagina = await canal.messages.fetch({ limit: 100, before: cursor, cache: false });
    verificarAcesso();
    if (!pagina.size) break;
    const mensagens = [...pagina.values()];
    const proximoCursor = mensagens.reduce((menor, mensagem) =>
      BigInt(mensagem.id) < BigInt(menor) ? mensagem.id : menor, cursor);
    if (proximoCursor === cursor) throw new Error('O histórico do canal não avançou durante a limpeza.');

    // Avisos do sistema e a abertura da thread não são mensagens comuns de chat.
    const proprias = mensagens.filter(mensagem => mensagem.author.id === idAutor && !mensagem.system
      && !(canal.isThread?.() && mensagem.id === canal.id));
    // Margem de um minuto para mensagens próximas do limite de exclusão em lote.
    const limiteRecente = agora() - QUATORZE_DIAS + 60_000;
    const recentes = proprias.filter(mensagem => mensagem.createdTimestamp > limiteRecente);
    let idsApagadosEmLote = new Set();
    if (recentes.length >= 2 && typeof canal.bulkDelete === 'function') {
      verificarAcesso();
      try {
        const apagadas = await canal.bulkDelete(recentes, true);
        idsApagadosEmLote = new Set(apagadas.keys());
        totalApagadas += idsApagadosEmLote.size;
      } catch (erro) {
        // Se a fila de rate limit envelheceu o lote, usa exclusões individuais.
        if (erro.code !== 50034) throw erro;
      }
    }
    for (const mensagem of proprias) {
      verificarAcesso();
      if (!idsApagadosEmLote.has(mensagem.id)) totalApagadas += await apagarMensagem(mensagem);
    }
    cursor = proximoCursor;
  }
  return totalApagadas;
}

export function criarManipuladorComandos({ configuracao, enviarLog, registrarErro,
  agora = Date.now, bloqueios = criarControleBloqueios({ agora }) }) {
  const limpezasEmAndamento = new Set();

  async function avisar(canal, conteudo) {
    try {
      await canal.send({ content: mensagemComIcone(conteudo, 'aviso'), allowedMentions: { parse: [] } });
    } catch (erro) {
      registrarErro('Não foi possível enviar o aviso de limpeza', erro);
    }
  }

  return async function aoReceberMensagem(mensagem) {
    if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
    const comando = mensagem.content.trim().toLowerCase().replace(/^r!/, '');
    if (!COMANDOS_LIMPEZA.has(comando)) return;

    const canal = mensagem.channel;
    const autorizado = USUARIOS_ELIEFI.has(mensagem.author.id);
    if (comando === 'eliefi' && !autorizado) {
      await avisar(canal, 'Você não tem autorização para usar eliefi.');
      return;
    }
    if (canal.isThread?.() && mensagem.id === canal.id) {
      await avisar(canal, 'Envie o comando de limpeza como uma resposta neste tópico.');
      return;
    }
    // cl e tomalerda somem na hora, mesmo que a limpeza demore, seja recusada ou já esteja em andamento.
    let comandoApagado = false;
    let totalApagadas = 0;
    if (comando !== 'eliefi') {
      try {
        totalApagadas += await apagarMensagem(mensagem);
        comandoApagado = true;
      } catch (erro) {
        registrarErro('Não foi possível apagar a mensagem do comando de limpeza', erro);
      }
    }
    const chave = `${canal.id}:${mensagem.author.id}`;
    if (limpezasEmAndamento.has(chave)) return;
    limpezasEmAndamento.add(chave);
    let fimBloqueio;
    function verificarAcesso() {
      const fim = bloqueios.obter(mensagem.guildId, canal.id);
      if (fim && !autorizado) {
        throw Object.assign(new Error('Limpeza temporariamente bloqueada'), { code: 'LIMPEZA_BLOQUEADA', fim });
      }
    }
    try {
      verificarAcesso();
      const membroBot = mensagem.guild.members.me ?? await mensagem.guild.members.fetchMe();
      const permissoes = canal.permissionsFor(membroBot);
      if (!permissoes?.has([PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages])) {
        await avisar(canal, 'Para limpar suas mensagens, preciso de Ver Canal, Ler Histórico de Mensagens e Gerenciar Mensagens neste canal.');
        return;
      }

      verificarAcesso();
      if (comando === 'eliefi') fimBloqueio = bloqueios.ativar(mensagem.guildId, canal.id);
      // O comando define o limite: mensagens enviadas depois dele ficam para a próxima limpeza.
      totalApagadas += await limparMensagensDoAutor(canal, mensagem.author.id, mensagem.id, agora, verificarAcesso);
      verificarAcesso();
      if (!comandoApagado) totalApagadas += await apagarMensagem(mensagem);
    } catch (erro) {
      if (erro.code === 'LIMPEZA_BLOQUEADA') {
        await avisar(canal, `A limpeza está bloqueada neste canal para os demais usuários até <t:${Math.ceil(erro.fim / 1000)}:R>, ou até o canal ser apagado e recriado. Novas exclusões foram interrompidas.`);
        return;
      }
      registrarErro(`Falha na limpeza do canal ${canal.id}`, erro);
      await avisar(canal, 'A limpeza foi interrompida e pode ter apagado parte das mensagens. Confira as permissões do bot e tente o comando novamente.'
        + (fimBloqueio ? ' O bloqueio de 10 minutos do eliefi continua ativo.' : ''));
      return;
    } finally {
      limpezasEmAndamento.delete(chave);
    }

    // A confirmação fica nos logs, mantendo o chat limpo.
    try {
      await enviarLog({
        title: 'Limpeza de mensagens', color: 0x5865f2,
        usuario: { id: mensagem.author.id, user: mensagem.author },
        fields: [
          { name: 'Canal', value: `<#${canal.id}>` },
          { name: 'Mensagens apagadas', value: String(totalApagadas) },
          { name: 'Comando', value: comando },
          ...(fimBloqueio ? [{ name: 'Bloqueio de limpeza',
            value: `cl e tomalerda bloqueados para os demais usuários até <t:${Math.ceil(fimBloqueio / 1000)}:F> ou até o canal ser apagado e recriado.` }] : []),
        ],
      }, 'limpeza');
    } catch (erro) {
      registrarErro('Mensagens apagadas, mas não foi possível registrar a limpeza', erro);
    }
  };
}
