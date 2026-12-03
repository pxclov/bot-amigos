import { PermissionFlagsBits } from 'discord.js';

const COMANDOS_LIMPEZA = new Set(['cl', 'tomalerda']);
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

export async function limparMensagensDoAutor(canal, idAutor, antesDe, agora = Date.now) {
  let totalApagadas = 0;
  let cursor = antesDe;
  while (true) {
    const pagina = await canal.messages.fetch({ limit: 100, before: cursor, cache: false });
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
      if (!idsApagadosEmLote.has(mensagem.id)) totalApagadas += await apagarMensagem(mensagem);
    }
    cursor = proximoCursor;
  }
  return totalApagadas;
}

export function criarManipuladorComandos({ configuracao, enviarLog, registrarErro }) {
  const limpezasEmAndamento = new Set();

  async function avisar(canal, conteudo) {
    try {
      await canal.send({ content: conteudo, allowedMentions: { parse: [] } });
    } catch (erro) {
      registrarErro('Não foi possível enviar o aviso de limpeza', erro);
    }
  }

  return async function aoReceberMensagem(mensagem) {
    if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
    if (!COMANDOS_LIMPEZA.has(mensagem.content.trim().toLowerCase())) return;

    const canal = mensagem.channel;
    if (canal.isThread?.() && mensagem.id === canal.id) {
      await avisar(canal, 'Envie cl ou tomalerda como uma resposta neste tópico para limpar suas mensagens.');
      return;
    }
    const chave = `${canal.id}:${mensagem.author.id}`;
    if (limpezasEmAndamento.has(chave)) return;
    limpezasEmAndamento.add(chave);
    let totalApagadas;
    try {
      const membroBot = mensagem.guild.members.me ?? await mensagem.guild.members.fetchMe();
      const permissoes = canal.permissionsFor(membroBot);
      if (!permissoes?.has([PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages])) {
        await avisar(canal, 'Para limpar suas mensagens, preciso de Ver Canal, Ler Histórico de Mensagens e Gerenciar Mensagens neste canal.');
        return;
      }

      // O comando define o limite: mensagens enviadas depois dele ficam para a próxima limpeza.
      totalApagadas = await limparMensagensDoAutor(canal, mensagem.author.id, mensagem.id);
      totalApagadas += await apagarMensagem(mensagem);
    } catch (erro) {
      registrarErro(`Falha na limpeza do canal ${canal.id}`, erro);
      await avisar(canal, 'A limpeza foi interrompida e pode ter apagado parte das mensagens. Confira as permissões do bot e tente o comando novamente.');
      return;
    } finally {
      limpezasEmAndamento.delete(chave);
    }

    // A confirmação fica nos logs, mantendo o chat limpo.
    try {
      await enviarLog({
        title: 'Limpeza de mensagens', color: 0x5865f2,
        fields: [
          { name: 'Membro', value: `<@${mensagem.author.id}>\nID: ${mensagem.author.id}` },
          { name: 'Canal', value: `<#${canal.id}>` },
          { name: 'Mensagens apagadas', value: String(totalApagadas) },
          { name: 'Comando', value: mensagem.content.trim().toLowerCase() },
        ],
      }, 'limpeza');
    } catch (erro) {
      registrarErro('Mensagens apagadas, mas não foi possível registrar a limpeza', erro);
    }
  };
}
