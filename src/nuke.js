import { ChannelType, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { mensagemComIcone } from './icones.js';

export function criarManipuladorNuke({ configuracao, registrarErro }) {
  const pendentes = new Set();
  return async interacao => {
    if (interacao.guildId !== configuracao.idServidor || !interacao.guild) return;
    const chave = interacao.channelId;
    let adquirido = false;
    let novo;
    let excluido = false;
    const responder = content => interacao.editReply({ content: mensagemComIcone(content, 'limpeza') });
    try {
      await interacao.deferReply({ flags: MessageFlags.Ephemeral });
      const servidor = interacao.guild;
      await servidor.roles.fetch();
      const autor = await servidor.members.fetch({ user: interacao.user.id, force: true });
      if (!autor.permissions.has(PermissionFlagsBits.Administrator)) {
        await responder('Somente administradores podem usar r!nuke.'); return;
      }
      if (pendentes.has(chave)) { await responder('Já existe um nuke em andamento neste canal.'); return; }
      pendentes.add(chave);
      adquirido = true;
      const canal = await servidor.channels.fetch(chave);
      if (canal?.type !== ChannelType.GuildText) { await responder('Use r!nuke em um canal de texto comum.'); return; }
      const bot = await servidor.members.fetchMe({ force: true });
      if (!bot.permissions.has(PermissionFlagsBits.ManageChannels)
        || !canal.permissionsFor(bot)?.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        await responder('O bot precisa de Gerenciar Canais, Ver Canal e Enviar Mensagens.'); return;
      }
      const motivo = `r!nuke solicitado por ${interacao.user.id}`;
      // clone preserva nome, categoria, permissões e configurações. Só apaga após sucesso.
      novo = await canal.clone({ reason: motivo });
      await novo.setPosition(canal.rawPosition);
      await canal.delete(motivo);
      excluido = true;
      await novo.send({ content: mensagemComIcone('Canal recriado. O histórico anterior foi apagado.', 'limpeza'), allowedMentions: { parse: [] } });
      await responder(`Nuke concluído: <#${novo.id}>. O canal tem um novo ID; atualize as configurações de logs ou Instagram que apontavam para o antigo.`);
    } catch (erro) {
      registrarErro('Falha em r!nuke', erro);
      try {
        await responder(excluido ? `Canal recriado: <#${novo.id}>. Houve uma falha na confirmação.`
          : novo ? `Foi criada uma cópia <#${novo.id}>, mas não consegui confirmar a exclusão do canal antigo. Confira ambos antes de repetir.`
            : 'Não consegui criar o novo canal; não solicitei a exclusão do original. Confira as permissões do bot.');
      } catch (falha) { registrarErro('Falha ao responder ao nuke', falha); }
    } finally { if (adquirido) pendentes.delete(chave); }
  };
}
