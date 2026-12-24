import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder,
  MediaGalleryItemBuilder, MessageFlags, SeparatorBuilder, StringSelectMenuBuilder, TextDisplayBuilder } from 'discord.js';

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

// Mensagem pública curta: o Discord só permite resposta privada a partir de um clique.
export function criarConviteInstagram(id, idAutor, icones = {}) {
  return { content: `<@${idAutor}>, clique para postar. Só você vai ver o painel.`, allowedMentions: { parse: [] },
    components: [new ActionRowBuilder().addComponents(
      criarBotaoInstagram('abrir', id, 'Abrir painel', ButtonStyle.Primary, iconeInstagram(icones, 'instagram')))] };
}

// O número da versão muda o ID do menu: o Discord só limpa a opção escolhida quando o ID é outro.
export function criarPainelInstagram({ id, versao = 0, etapa, texto, legenda }, icones = {}) {
  const logo = icones.instagram ? `<:${icones.instagram.name}:${icones.instagram.id}>` : ICONES_PADRAO.instagram;
  const painel = new ContainerBuilder().setAccentColor(COR_INSTAGRAM)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### ${logo} Nova postagem\n${texto}`));
  if (legenda) {
    painel.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**Legenda:**\n${legenda}`));
  }
  if (etapa === 'legenda') {
    painel.addActionRowComponents(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder().setCustomId(`ig:painel:${id}:${versao}`).setPlaceholder('Selecione uma opção').addOptions(
        { label: 'Escrever legenda', value: 'legenda', emoji: '✏️', description: 'Abre uma caixa de texto. Pode deixar em branco.' },
        { label: 'Postar sem legenda', value: 'sem', emoji: '📷', description: 'Vai direto para a foto ou o vídeo.' },
        { label: 'Cancelar', value: 'cancelar', emoji: '❌', description: 'Desiste da postagem.' },
      )));
  } else if (etapa === 'midia') {
    painel.addActionRowComponents(new ActionRowBuilder().addComponents(criarBotaoInstagram('desistir', id, 'Cancelar')));
  }
  return { components: [painel], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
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
