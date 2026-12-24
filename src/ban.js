import { MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { mensagemComIcone } from './icones.js';

export function criarComandoBan() {
  return new SlashCommandBuilder().setName('ban').setDescription('Banir um membro do servidor')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption(opcao => opcao.setName('usuario').setDescription('Membro que será banido').setRequired(true))
    .addStringOption(opcao => opcao.setName('motivo').setDescription('Motivo do banimento').setMaxLength(400));
}

export async function registrarComandoBan(cliente, configuracao) {
  if (configuracao.usarPrefixo) return;
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  await servidor.commands.create(criarComandoBan().toJSON());
}

export function criarManipuladorBan({ configuracao, registrarErro }) {
  const banimentosPendentes = new Set();
  return async function aoBanir(interacao) {
    if (!interacao.isChatInputCommand() || interacao.commandName !== 'ban') return;
    const responder = (conteudo, tipo = 'aviso') => interacao.deferred
      ? interacao.editReply({ content: mensagemComIcone(conteudo, tipo), allowedMentions: { parse: [] } })
      : interacao.reply({ content: mensagemComIcone(conteudo, tipo), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    let chave;
    let banido = false;
    try {
      if (!interacao.guild || interacao.guildId !== configuracao.idServidor) {
        await responder('Use r!ban no servidor configurado.');
        return;
      }
      await interacao.deferReply({ flags: MessageFlags.Ephemeral });
      const servidor = interacao.guild;
      const usuario = interacao.options.getUser('usuario', true);
      const motivo = interacao.options.getString('motivo')?.trim() || 'Não informado';
      if (motivo.length > 400) { await responder('O motivo pode ter até 400 caracteres.'); return; }
      // Reconsulta cargos e membros: permissões antigas da interação não autorizam um ban.
      await servidor.roles.fetch();
      const autor = await servidor.members.fetch({ user: interacao.user.id, force: true });
      if (!autor.permissions.has(PermissionFlagsBits.BanMembers)) {
        await responder('Você precisa da permissão Banir Membros para usar r!ban.');
        return;
      }
      if ([autor.id, servidor.ownerId, interacao.client.user.id].includes(usuario.id)) {
        await responder('Não é possível banir você mesmo, o dono do servidor ou este bot.');
        return;
      }
      const membroBot = await servidor.members.fetchMe({ force: true });
      if (!membroBot.permissions.has(PermissionFlagsBits.BanMembers)) {
        await responder('O bot precisa da permissão Banir Membros.');
        return;
      }
      let alvo;
      try { alvo = await servidor.members.fetch({ user: usuario.id, force: true }); }
      catch (erro) {
        if (erro.code !== 10007) throw erro;
        await responder('Esse usuário não é mais membro do servidor.');
        return;
      }
      if (autor.id !== servidor.ownerId && autor.roles.highest.comparePositionTo(alvo.roles.highest) <= 0) {
        await responder('Você só pode banir membros com cargo abaixo do seu.');
        return;
      }
      if (membroBot.roles.highest.comparePositionTo(alvo.roles.highest) <= 0) {
        await responder('O cargo do bot precisa estar acima do cargo do membro que será banido.');
        return;
      }
      const chaveAlvo = `${servidor.id}:${usuario.id}`;
      if (banimentosPendentes.has(chaveAlvo)) {
        await responder('Já existe um banimento em andamento para esse membro.');
        return;
      }
      chave = chaveAlvo;
      banimentosPendentes.add(chave);
      // O evento de auditoria existente registra o ban no canal de moderação.
      await servidor.members.ban(usuario.id, {
        reason: `r!ban solicitado por ${autor.id} | Motivo: ${motivo}`,
        deleteMessageSeconds: 0,
      });
      banido = true;
      await responder(`<@${usuario.id}> foi banido do servidor.`, 'moderacao');
    } catch (erro) {
      registrarErro('Falha no comando r!ban', erro);
      try {
        await responder(banido ? 'O banimento foi concluído, mas houve uma falha ao enviar a confirmação.'
          : 'Não consegui concluir o banimento. Confira as permissões, a hierarquia dos cargos e se o membro ainda está no servidor.');
      } catch (falha) { registrarErro('Falha ao responder ao comando r!ban', falha); }
    } finally {
      if (chave) banimentosPendentes.delete(chave);
    }
  };
}
