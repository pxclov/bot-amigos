import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType, LabelBuilder, MessageFlags,
  ModalBuilder, TextInputBuilder, TextInputStyle, UserSelectMenuBuilder } from 'discord.js';

const CINCO_MINUTOS = 5 * 60 * 1000;
const SEM_MENCOES = { allowedMentions: { parse: [] } };
// Resposta privada vencida (15 minutos) ou perdida junto com o canal apagado pelo r!nuke.
const RESPOSTA_PERDIDA = [10003, 10008, 10015, 50027];

function criarConvite(id, idAutor, nome, comFormulario) {
  const nuke = nome === 'nuke';
  const texto = nuke ? 'clique para recriar este canal e apagar todo o histórico dele.'
    : comFormulario ? `clique para preencher o \`r!${nome}\`. Só você vai ver o painel.`
      : `clique para continuar com \`r!${nome}\`. Só você vai ver a resposta.`;
  return { content: `<@${idAutor}>, ${texto}`, ...SEM_MENCOES, components: [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`cmd:abrir:${id}`).setStyle(nuke ? ButtonStyle.Danger : ButtonStyle.Primary)
      .setLabel(nuke ? 'Apagar histórico' : comFormulario ? 'Abrir painel' : 'Continuar'))] };
}

const ehCategoria = opcao => opcao.name === 'categoria_id';

// O formulário nasce do mesmo esquema que valida os argumentos digitados no chat.
export function criarFormulario(id, esquema) {
  const campos = esquema.options.map(opcao => {
    const obrigatorio = Boolean(opcao.required);
    const rotulo = new LabelBuilder().setLabel((ehCategoria(opcao) ? 'Categoria do servidor' : opcao.description).slice(0, 45));
    if (opcao.type === 6) {
      return rotulo.setUserSelectMenuComponent(new UserSelectMenuBuilder().setCustomId(opcao.name).setRequired(obrigatorio));
    }
    if (opcao.type === 7 || ehCategoria(opcao)) {
      const menu = new ChannelSelectMenuBuilder().setCustomId(opcao.name).setRequired(obrigatorio);
      const tipos = ehCategoria(opcao) ? [ChannelType.GuildCategory] : opcao.channel_types;
      if (tipos) menu.setChannelTypes(...tipos);
      return rotulo.setChannelSelectMenuComponent(menu);
    }
    return rotulo.setTextInputComponent(new TextInputBuilder().setCustomId(opcao.name).setStyle(TextInputStyle.Paragraph)
      .setMaxLength(opcao.max_length ?? 4000).setRequired(obrigatorio));
  });
  return new ModalBuilder().setCustomId(`cmd:form:${id}`).setTitle(`r!${esquema.name}`).addLabelComponents(...campos);
}

function lerFormulario(esquema, campos) {
  const valores = new Map(esquema.options.map(opcao => {
    if (opcao.type === 6) return [opcao.name, campos.getSelectedUsers(opcao.name)?.first()];
    if (ehCategoria(opcao)) return [opcao.name, campos.getSelectedChannels(opcao.name)?.first()?.id];
    if (opcao.type === 7) return [opcao.name, campos.getSelectedChannels(opcao.name)?.first()];
    return [opcao.name, campos.getTextInputValue(opcao.name) || null];
  }));
  const obter = nome => valores.get(nome) ?? null;
  return { getUser: obter, getChannel: obter, getString: obter, getBoolean: obter, getInteger: obter, getAttachment: obter };
}

// Os comandos continuam recebendo o formato que já usam, mas toda resposta sai privada.
function adaptarInteracao(interacao, pedido, opcoes) {
  const { mensagem, nome } = pedido;
  const privada = dados => ({ ...(typeof dados === 'string' ? { content: dados } : dados), ...SEM_MENCOES, flags: MessageFlags.Ephemeral });
  return {
    id: mensagem.id, client: interacao.client, guild: interacao.guild, guildId: interacao.guildId,
    channel: interacao.channel, channelId: interacao.channelId, user: interacao.user, member: interacao.member,
    attachmentSizeLimit: interacao.attachmentSizeLimit, commandName: nome, options: opcoes,
    isChatInputCommand: () => true, isButton: () => false,
    get deferred() { return interacao.deferred; },
    get replied() { return interacao.replied; },
    deferReply: () => interacao.deferReply({ flags: MessageFlags.Ephemeral }),
    reply: dados => interacao.reply(privada(dados)),
    followUp: dados => interacao.followUp(privada(dados)),
    async editReply(dados) {
      const { flags, ...conteudo } = privada(dados);
      try { return await interacao.editReply(conteudo); }
      catch (erro) {
        if (!RESPOSTA_PERDIDA.includes(erro.code)) throw erro;
        // A ação já aconteceu; a DM é o único lugar privado que resta para confirmar.
        try { return await interacao.user.send(conteudo); }
        catch { throw erro; }
      }
    },
  };
}

// O Discord só mostra mensagens privadas em resposta a um clique; por isso o botão antes de cada comando.
export function criarComandosPrivados({ registrarErro, prazo = CINCO_MINUTOS }) {
  const pedidos = new Map();

  async function apagar(mensagem) {
    try { await mensagem?.delete(); }
    catch (erro) { if (![10003, 10008].includes(erro.code)) registrarErro('Falha ao apagar mensagem de comando', erro); }
  }

  function encerrar(pedido) {
    clearTimeout(pedido.relogio);
    pedidos.delete(pedido.mensagem.id);
    return apagar(pedido.convite);
  }

  function renovarPrazo(pedido) {
    clearTimeout(pedido.relogio);
    pedido.relogio = setTimeout(() => encerrar(pedido), prazo);
    pedido.relogio.unref?.();
  }

  return {
    // Sem opções, o clique abre um formulário montado a partir do esquema.
    async abrir({ mensagem, nome, esquema, opcoes, executar }) {
      const pedido = { mensagem, nome, esquema, opcoes, executar };
      pedido.convite = await mensagem.channel.send(criarConvite(mensagem.id, mensagem.author.id, nome, !opcoes));
      pedidos.set(mensagem.id, pedido);
      renovarPrazo(pedido);
      // O texto digitado sai do chat já; o botão some depois do clique.
      await apagar(mensagem);
    },

    // Devolve true quando a interação pertence a um destes botões ou formulários.
    async aoInteragir(interacao) {
      if (!interacao.customId?.startsWith('cmd:')) return false;
      const [, acao, id] = interacao.customId.split(':');
      const avisar = content => interacao.reply({ content, flags: MessageFlags.Ephemeral, ...SEM_MENCOES });
      const pedido = pedidos.get(id);
      try {
        if (!pedido) { await avisar('Este botão não está mais ativo. Envie o comando de novo.'); return true; }
        if (pedido.mensagem.author.id !== interacao.user.id) { await avisar('Só quem enviou o comando pode usar este botão.'); return true; }
        if (acao === 'abrir' && !pedido.opcoes) {
          await interacao.showModal(criarFormulario(id, pedido.esquema));
          renovarPrazo(pedido);
          return true;
        }
        const opcoes = pedido.opcoes ?? lerFormulario(pedido.esquema, interacao.fields);
        // Sai da lista antes de qualquer espera: dois cliques não executam duas vezes.
        const limpeza = encerrar(pedido);
        await Promise.all([pedido.executar(adaptarInteracao(interacao, pedido, opcoes)), limpeza]);
      } catch (erro) {
        registrarErro(`Falha em r!${pedido?.nome ?? 'comando'}`, erro);
        const content = 'Deu um erro inesperado. O motivo está nos logs da hospedagem.';
        try {
          if (interacao.deferred) await interacao.editReply({ content });
          else if (!interacao.replied) await avisar(content);
        } catch (falha) { registrarErro('Falha ao responder em privado', falha); }
      }
      return true;
    },
  };
}
