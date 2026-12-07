import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { VARIAVEIS_CANAIS_LOGS } from './config.js';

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

export async function validarCanais({ cliente, servidor, membroBot, configuracao, registrarErro }) {
  for (const [categoria, idCanal] of Object.entries(configuracao.idsCanaisLogs)) {
    if (!idCanal) continue;
    try {
      const canal = await obterCanalTexto(cliente, configuracao.idServidor, idCanal, VARIAVEIS_CANAIS_LOGS[categoria]);
      for (const permissao of ['ViewChannel', 'SendMessages', 'EmbedLinks']) {
        if (!canal.permissionsFor(membroBot)?.has(PermissionFlagsBits[permissao])) {
          throw new Error(`${VARIAVEIS_CANAIS_LOGS[categoria]}=${idCanal}: permissão ausente ${permissao}.`);
        }
      }
    } catch (erro) {
      registrarErro(`Log de ${categoria} desativado nesta execução`, erro);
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
