import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, MessageFlags, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';

export const COR_INSTAGRAM = 0xe1306c;
const ICONES_PADRAO = { instagram: '📷', curtir: '🤍', curtido: '❤️', favoritar: '⭐', favoritado: '⭐', configurar: '🔨' };

export function iconeInstagram(icones, tipo) {
  return icones[tipo] ?? ICONES_PADRAO[tipo];
}

export function criarBotaoInstagram(acao, idPostagem, rotulo, estilo = ButtonStyle.Secondary, icone) {
  const botao = new ButtonBuilder().setCustomId(`ig:${acao}:${idPostagem}`).setLabel(rotulo).setStyle(estilo);
  if (icone) botao.setEmoji(icone);
  return botao;
}

export function criarCardInstagram(postagem, icones = {}) {
  const logo = icones.instagram ? `<:${icones.instagram.name}:${icones.instagram.id}>` : ICONES_PADRAO.instagram;
  const card = new ContainerBuilder().setAccentColor(COR_INSTAGRAM)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${logo} **Post by <@${postagem.idAutor}>**`));
  if (postagem.legenda) card.addTextDisplayComponents(new TextDisplayBuilder().setContent(postagem.legenda));
  card.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(postagem.midias.map(midia =>
    new MediaGalleryItemBuilder().setURL(`attachment://${midia.nome}`)
      .setDescription(midia.descricao).setSpoiler(Boolean(midia.spoiler)))));
  card.addSeparatorComponents(new SeparatorBuilder().setDivider(true));
  card.addActionRowComponents(new ActionRowBuilder().addComponents(
    criarBotaoInstagram('curtir', postagem.idMensagem, `Curtir · ${postagem.curtidas.length}`, ButtonStyle.Secondary,
      iconeInstagram(icones, postagem.curtidas.length ? 'curtido' : 'curtir')),
    criarBotaoInstagram('favoritar', postagem.idMensagem, 'Favoritar', ButtonStyle.Secondary,
      icones.favoritar ?? ICONES_PADRAO.favoritar),
    criarBotaoInstagram('configurar', postagem.idMensagem, 'Configurar', ButtonStyle.Secondary,
      icones.configurar ?? ICONES_PADRAO.configurar),
  ));
  return { components: [card], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}
