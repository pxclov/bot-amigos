import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { VARIAVEIS_CANAIS_LOGS, VARIAVEIS_SO_POR_ID } from './config.js';
import { COMO_RESOLVER, listarNoTerminal, quemMaisVe } from './privacidade.js';

export async function obterCanalTexto(cliente, idServidor, idCanal, variavel) {
  let canal;
  try { canal = await cliente.channels.fetch(idCanal); }
  catch (erro) {
    const detalhe = erro.code === 10003 ? 'canal excluído ou inexistente'
      : [50001, 50013].includes(erro.code) ? 'o bot não tem acesso ao canal' : erro.message;
    throw new Error(`${variavel}=${idCanal}: ${detalhe}. Confira o ID e as permissões na hospedagem.`, { cause: erro });
  }
  if (!canal || canal.guildId !== idServidor || canal.type !== ChannelType.GuildText) {
    throw new Error(`${variavel}=${idCanal}: deve ser um canal de texto existente no servidor configurado.`);
  }
  return canal;
}

// Devolve o problema que impede o canal de receber logs, ou null. Usa só o cache do discord.js.
export function avaliarCanalLog(canal, membroBot) {
  const ausente = ['ViewChannel', 'SendMessages', 'EmbedLinks']
    .find(permissao => !canal.permissionsFor(membroBot)?.has(PermissionFlagsBits[permissao]));
  if (ausente) return { motivo: `permissão ausente ${ausente} para o bot` };
  const quem = quemMaisVe(canal, membroBot);
  return quem.length ? { quem, motivo: `o canal ${canal.name} é visível para ${listarNoTerminal(quem)}. ${COMO_RESOLVER}` } : null;
}

export async function validarCanais({ cliente, servidor, membroBot, configuracao, estadoLogs, registrarErro }) {
  await estadoLogs.validarTudo();
  for (const [categoria, idCanal] of Object.entries(configuracao.idsCanaisLogs)) {
    // Só um canal que não existe mais perde o destino; os outros voltam sozinhos quando forem corrigidos.
    if (idCanal && estadoLogs.situacao(idCanal).invalido) {
      registrarErro(`Log de ${categoria} sem destino`, new Error(`${VARIAVEIS_CANAIS_LOGS[categoria] ?? VARIAVEIS_SO_POR_ID[categoria]}=${idCanal}: confira o ID na hospedagem.`));
      configuracao.idsCanaisLogs[categoria] = null;
    }
  }
  if (!configuracao.idCanalInstagram) return;
  try {
    const canal = await obterCanalTexto(cliente, configuracao.idServidor, configuracao.idCanalInstagram, 'ID_CANAL_INSTAGRAM');
    if (!await servidor.roles.fetch(configuracao.idCargoInstagram)) throw new Error(`ID_CARGO_INSTAGRAM=${configuracao.idCargoInstagram}: cargo não encontrado.`);
    for (const permissao of ['ViewChannel', 'SendMessages', 'AttachFiles', 'EmbedLinks', 'ReadMessageHistory']) {
      if (!canal.permissionsFor(membroBot)?.has(PermissionFlagsBits[permissao])) throw new Error(`ID_CANAL_INSTAGRAM=${canal.id}: permissão ausente ${permissao}.`);
    }
  } catch (erro) {
    registrarErro('Instagram desativado nesta execução', erro);
    configuracao.idCanalInstagram = null;
    configuracao.idCargoInstagram = null;
  }
}
