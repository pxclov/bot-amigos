import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { mensagemComIcone } from './icones.js';

const SEM_MENCOES = { allowedMentions: { parse: [] } };

export function criarManipuladorNuke({ configuracao, registrarErro, enviarLog = async () => {} }) {
  const emAndamento = new Set();

  // Consulta tudo no Discord a cada vez: permissões antigas do cache não autorizam um nuke.
  async function conferir(servidor, idAutor, idCanal) {
    await servidor.roles.fetch();
    const autor = await servidor.members.fetch({ user: idAutor, force: true });
    if (!autor.permissions.has(PermissionFlagsBits.Administrator)) return { recusa: 'Somente administradores podem usar r!nuke.' };
    const canal = await servidor.channels.fetch(idCanal, { force: true });
    if (canal?.type !== ChannelType.GuildText) return { recusa: 'Use r!nuke em um canal de texto comum.' };
    const bot = await servidor.members.fetchMe({ force: true });
    if (!bot.permissions.has(PermissionFlagsBits.ManageChannels)
      || !canal.permissionsFor(bot)?.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
      return { recusa: 'O bot precisa de Gerenciar Canais, Ver Canal e Enviar Mensagens.' };
    }
    return { canal };
  }

  return async function aoNuke(interacao) {
    if (interacao.guildId !== configuracao.idServidor || !interacao.guild) return;
    const idCanal = interacao.channelId;
    // Só recusas e falhas respondem ao comando; o sucesso aparece apenas no canal novo.
    const responder = content => interacao.reply({ content: mensagemComIcone(content, 'aviso'), ...SEM_MENCOES });
    if (emAndamento.has(idCanal)) { await responder('Já existe um nuke em andamento neste canal.'); return; }
    emAndamento.add(idCanal);
    let novo;
    let etapa = 'clonar';
    try {
      const { canal, recusa } = await conferir(interacao.guild, interacao.user.id, idCanal);
      if (recusa) { await responder(recusa); return; }
      const motivo = `r!nuke solicitado por ${interacao.user.id}`;
      // clone preserva nome, categoria, permissões e configurações. Só apaga após sucesso.
      novo = await canal.clone({ reason: motivo });
      etapa = 'posicionar';
      await novo.setPosition(canal.rawPosition);
      etapa = 'excluir';
      await canal.delete(motivo);
      etapa = 'avisar';
      try { await enviarLog({ title: 'Nuke concluído', color: 0xed4245,
        responsavel: { id: interacao.user.id, user: interacao.user },
        fields: [{ name: 'Canal antigo', value: idCanal }, { name: 'Canal novo', value: novo.id }] }, 'nuke'); }
      catch (erroLog) { registrarErro('Falha no log de nuke', erroLog); }
      // O comando sumiu com o canal antigo; o resultado só cabe no novo.
      await novo.send({ content: mensagemComIcone(`Canal recriado por <@${interacao.user.id}>.`, 'limpeza'), ...SEM_MENCOES });
    } catch (erro) {
      registrarErro(etapa === 'avisar' ? `r!nuke recriou o canal como ${novo.id}, mas não conseguiu avisar nele` : 'Falha em r!nuke', erro);
      if (etapa === 'avisar') return;
      const content = {
        clonar: 'Não consegui recriar o canal. Nada foi apagado. Confira as permissões do bot.',
        posicionar: `Criei a cópia <#${novo?.id}>, mas não consegui colocá-la no lugar certo. O canal original não foi apagado. Confira os dois antes de tentar de novo.`,
        excluir: `Criei a cópia <#${novo?.id}>, mas não consegui confirmar se o canal antigo foi apagado. Confira os dois antes de tentar de novo.`,
      }[etapa];
      try { await responder(content); }
      catch (falha) {
        // Sem o canal antigo, a cópia é o único lugar que resta para contar o que houve.
        try { if (!novo) throw falha; await novo.send({ content: mensagemComIcone(content, 'aviso'), ...SEM_MENCOES }); }
        catch (ultima) { registrarErro('Falha ao responder ao nuke', ultima); }
      }
    } finally { emAndamento.delete(idCanal); }
  };
}
