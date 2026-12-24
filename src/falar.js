import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';

export const ID_CRIADOR = '1338565354267607182';
const IDS_AUTORIZADOS = new Set([ID_CRIADOR, '682723079079854124']);

export function criarComandoFalar() {
  return new SlashCommandBuilder().setName('falar').setDescription('Enviar uma mensagem pelo bot (somente contas autorizadas)')
    .addChannelOption(opcao => opcao.setName('canal').setDescription('Canal de destino').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(opcao => opcao.setName('mensagem').setDescription('Texto que o bot vai publicar').setMinLength(1).setMaxLength(2000).setRequired(true));
}

export async function registrarComandoFalar(cliente, configuracao) {
  if (configuracao.usarPrefixo) return;
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  await servidor.commands.create(criarComandoFalar().toJSON());
}

export function criarManipuladorFalar({ configuracao, registrarErro }) {
  return async function aoFalar(interacao) {
    if (!interacao.isChatInputCommand() || interacao.commandName !== 'falar') return;
    let enviada;
    try {
      if (!IDS_AUTORIZADOS.has(interacao.user.id)) {
        await interacao.reply({ content: 'Você não tem autorização para usar este comando.', flags: MessageFlags.Ephemeral });
        return;
      }
      if (!interacao.guild || interacao.guildId !== configuracao.idServidor) {
        await interacao.reply({ content: 'Use este comando no servidor configurado.', flags: MessageFlags.Ephemeral });
        return;
      }
      await interacao.deferReply({ flags: MessageFlags.Ephemeral });
      const texto = interacao.options.getString('mensagem', true);
      if (!texto.trim() || texto.length > 2000) {
        await interacao.editReply({ content: 'Escreva uma mensagem de 1 a 2.000 caracteres.' }); return;
      }
      const escolhido = interacao.options.getChannel('canal', true);
      const canal = await interacao.guild.channels.fetch(escolhido.id);
      if (!canal || canal.guildId !== configuracao.idServidor || canal.type !== ChannelType.GuildText) {
        await interacao.editReply({ content: 'Escolha um canal de texto deste servidor.' }); return;
      }
      const bot = await interacao.guild.members.fetchMe();
      const permissoes = canal.permissionsFor(bot);
      if (!permissoes?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        await interacao.editReply({ content: 'O bot precisa de Ver Canal e Enviar Mensagens nesse canal.' }); return;
      }
      enviada = await canal.send({ content: texto, allowedMentions: { parse: [] }, nonce: interacao.id, enforceNonce: true });
      await interacao.editReply({ content: `Mensagem enviada: https://discord.com/channels/${interacao.guildId}/${canal.id}/${enviada.id}`, allowedMentions: { parse: [] } });
    } catch (erro) {
      registrarErro('Falha no comando r!falar', erro);
      const content = enviada ? 'A mensagem foi enviada, mas não consegui confirmar. Confira o canal antes de repetir.'
        : 'Não consegui confirmar o envio. Confira o canal e as permissões do bot antes de tentar novamente.';
      try {
        if (interacao.deferred) await interacao.editReply({ content });
        else if (!interacao.replied) await interacao.reply({ content, flags: MessageFlags.Ephemeral });
      } catch (falha) { registrarErro('Falha ao responder em r!falar', falha); }
    }
  };
}
