import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { criarConfirmacoes } from './comando-privado.js';
import { mensagemComIcone } from './icones.js';

const SEM_MENCOES = { allowedMentions: { parse: [] } };

export function criarManipuladorNuke({ configuracao, registrarErro, prazo, enviarLog = async () => {} }) {
  const emAndamento = new Set();
  const confirmacoes = criarConfirmacoes({ registrarErro, prazo });

  // Consulta tudo no Discord a cada vez: o que valia ao enviar o comando pode não valer no clique.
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

  async function executar(interacao, idCanal) {
    const responder = content => interacao.editReply({ content: mensagemComIcone(content, 'limpeza'), ...SEM_MENCOES });
    if (emAndamento.has(idCanal)) { await responder('Já existe um nuke em andamento neste canal.'); return; }
    emAndamento.add(idCanal);
    let novo;
    let etapa = 'clonar';
    try {
      const { canal, recusa } = await conferir(interacao.guild, interacao.user.id, idCanal);
      if (recusa) { await responder(`${recusa} Nada foi apagado.`); return; }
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
      // O comando e o aviso sumiram com o canal antigo; a confirmação só cabe no novo.
      await novo.send({ content: mensagemComIcone('Canal recriado. O histórico anterior foi apagado. O canal tem um novo ID; atualize as configurações de logs ou Instagram que apontavam para o antigo.', 'limpeza'), ...SEM_MENCOES });
    } catch (erro) {
      registrarErro(etapa === 'avisar' ? `r!nuke recriou o canal como ${novo.id}, mas não conseguiu avisar nele` : 'Falha em r!nuke', erro);
      if (etapa === 'avisar') return;
      const content = {
        clonar: 'Não consegui criar o novo canal; não solicitei a exclusão do original. Confira as permissões do bot.',
        posicionar: `Foi criada uma cópia <#${novo?.id}>, mas não consegui colocá-la na posição certa. O canal original não foi apagado. Confira ambos antes de repetir.`,
        excluir: `Foi criada uma cópia <#${novo?.id}>, mas não consegui confirmar a exclusão do canal antigo. Confira ambos antes de repetir.`,
      }[etapa];
      try { await responder(content); }
      catch (falha) {
        // Sem o canal antigo, a cópia é o único lugar que resta para contar o que houve.
        try { if (!novo) throw falha; await novo.send({ content: mensagemComIcone(content, 'limpeza'), ...SEM_MENCOES }); }
        catch (ultima) { registrarErro('Falha ao responder ao nuke', ultima); }
      }
    } finally { emAndamento.delete(idCanal); }
  }

  return {
    async aoExecutar(interacao) {
      if (interacao.guildId !== configuracao.idServidor || !interacao.guild) return;
      const { channelId } = interacao;
      const { recusa } = await conferir(interacao.guild, interacao.user.id, channelId);
      if (recusa) { await interacao.reply({ content: mensagemComIcone(recusa, 'aviso') }); return; }
      await confirmacoes.abrir({ interacao, rotulo: 'Apagar histórico',
        conteudo: mensagemComIcone('**Isto vai apagar todo o histórico deste canal e recriá-lo do zero. Não dá para desfazer.** Só quem enviou o comando pode confirmar, em até 1 minuto.', 'aviso'),
        cancelado: 'Nuke cancelado. Nada foi apagado.',
        expirado: 'O prazo para confirmar acabou. Nada foi apagado. Envie `r!nuke` para tentar de novo.',
        aoConfirmar: clique => executar(clique, channelId) });
    },
    aoInteragir: confirmacoes.aoInteragir,
  };
}
