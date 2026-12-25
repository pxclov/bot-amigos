import { AttachmentBuilder, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { montarLog } from './logs-visual.js';

// Canal removido, sem acesso ou sem permissão.
const PERDEU_ACESSO = [10003, 50001, 50013];

const falha = motivo => ({ ok: false, motivo });
const chegaram = (enviada, arquivos) => enviada.attachments.size === arquivos.length
  && arquivos.every(({ conteudo }) => enviada.attachments.some(({ size }) => size === conteudo.length));

// Único caminho de envio de logs. Nunca lança erro: um log perdido não pode atrapalhar a ação que o gerou.
// Devolve { ok, motivo } para quem depende do envio, como a limpeza, que só apaga depois de ok === true.
export function criarEnviadorLogs({ cliente, configuracao, estadoLogs, registrarErro }) {
  const filas = new Map();
  const ultimosAvisos = new Map();

  function podeAnexar(idCanal) {
    const canal = cliente.channels.cache.get(idCanal);
    return Boolean(canal?.permissionsFor(canal.guild.members.me)?.has(PermissionFlagsBits.AttachFiles));
  }

  async function enviar({ arquivos = [], arquivoObrigatorio = false, ...dados }, categoria, idCanal) {
    // Descartado; quem avisa sobre o motivo é estado-logs.js.
    if (!estadoLogs.podeEnviar(idCanal)) return falha('o canal de destino não está liberado para logs');
    try {
      const canal = cliente.channels.cache.get(idCanal);
      if (arquivos.length && !podeAnexar(idCanal)) {
        if (arquivoObrigatorio) return falha('falta a permissão Anexar Arquivos no canal de destino');
        arquivos = [];
        dados.fields = [{ name: 'Arquivo', value: 'não enviado, falta a permissão Anexar Arquivos' }, ...(dados.fields ?? [])];
      }
      const enviada = await canal.send({
        embeds: [new EmbedBuilder(montarLog(dados, categoria, canal.guild)).setTimestamp()],
        ...(arquivos.length ? { files: arquivos.map(({ nome, conteudo }) => new AttachmentBuilder(conteudo, { name: nome })) } : {}),
        allowedMentions: { parse: [] },
      });
      if (arquivos.length && !chegaram(enviada, arquivos)) throw new Error('o Discord não confirmou o arquivo completo');
      ultimosAvisos.delete(categoria);
      return { ok: true };
    } catch (erro) {
      if (PERDEU_ACESSO.includes(erro.code)) estadoLogs.aoFalharEnvio(idCanal);
      // O mesmo motivo só volta ao terminal depois que a categoria voltar a funcionar.
      const aviso = `${idCanal}: ${erro.message}`;
      if (ultimosAvisos.get(categoria) !== aviso) {
        ultimosAvisos.set(categoria, aviso);
        registrarErro(`Falha ao enviar log de ${categoria} ao canal ${idCanal}`, erro);
      }
      return falha(erro.message);
    }
  }

  function enviarLog(dados, categoria = 'moderacao') {
    const idCanal = configuracao.idsCanaisLogs[categoria];
    if (!idCanal) return Promise.resolve(falha('o canal de destino não está configurado'));
    if (!estadoLogs.podeEnviar(idCanal)) return Promise.resolve(falha('o canal de destino não está liberado para logs'));
    // Um por vez em cada canal: se o limite do Discord segurar um envio, os seguintes só são conferidos depois dele.
    const envio = (filas.get(idCanal) ?? Promise.resolve()).then(() => enviar(dados, categoria, idCanal));
    filas.set(idCanal, envio);
    return envio.finally(() => { if (filas.get(idCanal) === envio) filas.delete(idCanal); });
  }

  return Object.assign(enviarLog, {
    // Só memória: diz por que um arquivo não poderia sair agora, ou null.
    motivoBloqueio(categoria) {
      const idCanal = configuracao.idsCanaisLogs[categoria];
      if (!idCanal) return 'o canal de destino não está configurado';
      if (!estadoLogs.podeEnviar(idCanal)) return 'o canal de destino não está liberado para logs';
      return podeAnexar(idCanal) ? null : 'falta a permissão Anexar Arquivos no canal de destino';
    },
  });
}
