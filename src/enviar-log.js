import { EmbedBuilder } from 'discord.js';
import { montarLog } from './logs-visual.js';

// Canal removido, sem acesso ou sem permissão.
const PERDEU_ACESSO = [10003, 50001, 50013];

// Único caminho de envio de logs. Nunca lança erro: um log perdido não pode atrapalhar a ação que o gerou.
export function criarEnviadorLogs({ cliente, configuracao, estadoLogs, registrarErro }) {
  const filas = new Map();
  const ultimosAvisos = new Map();

  async function enviar(dados, categoria, idCanal) {
    if (!estadoLogs.podeEnviar(idCanal)) return; // Descartado; quem avisa sobre o motivo é estado-logs.js.
    try {
      const canal = cliente.channels.cache.get(idCanal);
      await canal.send({
        embeds: [new EmbedBuilder(montarLog(dados, categoria, canal.guild)).setTimestamp()],
        allowedMentions: { parse: [] },
      });
      ultimosAvisos.delete(categoria);
    } catch (erro) {
      if (PERDEU_ACESSO.includes(erro.code)) estadoLogs.aoFalharEnvio(idCanal);
      // O mesmo motivo só volta ao terminal depois que a categoria voltar a funcionar.
      const aviso = `${idCanal}: ${erro.message}`;
      if (ultimosAvisos.get(categoria) === aviso) return;
      ultimosAvisos.set(categoria, aviso);
      registrarErro(`Falha ao enviar log de ${categoria} ao canal ${idCanal}`, erro);
    }
  }

  return function enviarLog(dados, categoria = 'moderacao') {
    const idCanal = configuracao.idsCanaisLogs[categoria];
    if (!idCanal || !estadoLogs.podeEnviar(idCanal)) return Promise.resolve();
    // Um por vez em cada canal: se o limite do Discord segurar um envio, os seguintes só são conferidos depois dele.
    const envio = (filas.get(idCanal) ?? Promise.resolve()).then(() => enviar(dados, categoria, idCanal));
    filas.set(idCanal, envio);
    return envio.finally(() => { if (filas.get(idCanal) === envio) filas.delete(idCanal); });
  };
}
