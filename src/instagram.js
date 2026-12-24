import { ActionRowBuilder, ButtonStyle, ChannelType, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { criarBotaoInstagram, criarCardInstagram, iconeInstagram } from './instagram-visual.js';
import { criarRascunhosInstagram } from './instagram-painel.js';
import { prepararIconesInstagram } from './instagram-icones.js';
import { registrarComandoInstagram } from './instagram-comando.js';

const EXTENSOES = /\.(png|jpe?g|webp|gif|mp4|webm|mov)$/i;

// O aviso pode ser mostrado a quem está postando; as demais falhas só vão para o terminal.
function erroComAviso(aviso) {
  return Object.assign(new Error(aviso), { aviso });
}

export function criarInstagram({ configuracao, dados, registrarErro, prazoPainel }) {
  let icones = {};
  const publicando = new Set();
  const filas = new Map();

  function enfileirar(id, tarefa) {
    const anterior = filas.get(id) ?? Promise.resolve();
    const atual = anterior.catch(() => {}).then(tarefa);
    filas.set(id, atual);
    return atual.finally(() => { if (filas.get(id) === atual) filas.delete(id); });
  }

  async function responder(interacao, content, components = []) {
    const resposta = { content, components, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } };
    if (interacao.deferred || interacao.replied) return interacao.followUp(resposta);
    return interacao.reply(resposta);
  }

  function obterPostagem(interacao, id) {
    const postagem = dados.obter(id);
    return postagem?.idServidor === interacao.guildId && postagem.idCanal === interacao.channelId ? postagem : null;
  }

  function alternar(lista, id) {
    return lista.includes(id) ? lista.filter(item => item !== id) : [...lista, id];
  }

  async function atualizarPostagem(interacao, postagem, anterior) {
    const mensagem = await interacao.channel.messages.fetch(postagem.idMensagem);
    dados.salvar(postagem);
    try {
      await mensagem.edit(criarCardInstagram(postagem, icones));
    } catch (erro) {
      if (erro.code === 10008) dados.remover(postagem.idMensagem);
      else dados.salvar(anterior);
      throw erro;
    }
  }

  async function temCargo(servidor, idUsuario) {
    const membro = await servidor.members.fetch({ user: idUsuario, force: true });
    return Boolean(configuracao.idCargoInstagram) && membro.roles.cache.has(configuracao.idCargoInstagram);
  }

  const avisoCargo = () => `Somente membros com o cargo <@&${configuracao.idCargoInstagram}> podem usar r!ig.`;

  async function publicar({ idOrigem, servidor, idAutor, anexos, legenda }) {
    const canal = await servidor.channels.fetch(configuracao.idCanalInstagram);
    if (!canal || canal.guildId !== configuracao.idServidor || canal.type !== ChannelType.GuildText) {
      throw new Error('O destino do Instagram precisa ser um canal de texto deste servidor.');
    }
    if (anexos.length > 10 || anexos.some(anexo => !EXTENSOES.test(anexo.name)
      || (anexo.contentType && !/^(image|video)\//.test(anexo.contentType)))) {
      throw erroComAviso('Envie até 10 fotos, GIFs ou vídeos (PNG, JPG, WebP, GIF, MP4, WebM ou MOV).');
    }
    if (legenda.length > 2000) throw erroComAviso('A legenda pode ter até 2.000 caracteres.');
    const limite = 10 * 1024 * 1024;
    if (anexos.some(anexo => anexo.size > limite) || anexos.reduce((soma, anexo) => soma + anexo.size, 0) > 100 * 1024 * 1024) {
      throw erroComAviso('Cada arquivo pode ter até 10 MB. Envie um arquivo menor.');
    }
    const postagem = {
      idMensagem: idOrigem, idOrigem, idAutor,
      idServidor: configuracao.idServidor, idCanal: canal.id,
      legenda, curtidas: [], favoritos: [],
      midias: anexos.map((anexo, indice) => ({
        nome: `ig-${idOrigem}-${indice}.${anexo.name.match(EXTENSOES)[1].toLowerCase()}`,
        descricao: `Mídia ${indice + 1} da postagem`, spoiler: Boolean(anexo.spoiler),
      })),
    };
    // Reenvia os anexos para a postagem no canal de destino.
    const enviada = await canal.send({ ...criarCardInstagram(postagem, icones),
      files: anexos.map((anexo, indice) => ({ attachment: anexo.url, name: postagem.midias[indice].nome })),
    });
    try {
      postagem.idMensagem = enviada.id;
      await enviada.edit(criarCardInstagram(postagem, icones));
      dados.salvar(postagem);
    } catch (erro) {
      try { await enviada.delete(); } catch (falha) { registrarErro('Falha ao remover publicação incompleta', falha); }
      throw erro;
    }
    return postagem;
  }

  const rascunhos = criarRascunhosInstagram({ configuracao, registrarErro, temCargo, avisoCargo, publicar,
    obterIcones: () => icones, prazo: prazoPainel });

  async function mostrarFavoritos(interacao, paginaSolicitada) {
    const favoritos = dados.listar().filter(postagem => postagem.idServidor === interacao.guildId
      && postagem.idCanal === configuracao.idCanalInstagram && postagem.favoritos.includes(interacao.user.id)).reverse();
    const paginas = Math.max(1, Math.ceil(favoritos.length / 10));
    const pagina = Math.min(Math.max(0, Number(paginaSolicitada) || 0), paginas - 1);
    const linhas = favoritos.slice(pagina * 10, pagina * 10 + 10).map((postagem, indice) =>
      `${pagina * 10 + indice + 1}. [Postagem de <@${postagem.idAutor}>](https://discord.com/channels/${postagem.idServidor}/${postagem.idCanal}/${postagem.idMensagem})`);
    const components = paginas > 1 ? [new ActionRowBuilder().addComponents(
      criarBotaoInstagram('favoritos', String(pagina - 1), 'Anterior').setDisabled(pagina === 0),
      criarBotaoInstagram('favoritos', String(pagina + 1), 'Próxima').setDisabled(pagina === paginas - 1),
    )] : [];
    await interacao.update({ content: linhas.length
      ? `**Seus favoritos — ${pagina + 1}/${paginas}**\n${linhas.join('\n')}`
      : 'Você ainda não tem postagens favoritas.', components, allowedMentions: { parse: [] } });
  }

  return {
    async preparar(cliente) {
      await registrarComandoInstagram(cliente, configuracao);
      if (!configuracao.idCanalInstagram) return;
      try { icones = await prepararIconesInstagram(cliente); }
      catch (erro) { registrarErro('Não foi possível preparar os ícones do Instagram; usando emojis padrão', erro); }
    },

    async aoPublicar(interacao) {
      if (!interacao.isChatInputCommand?.() || interacao.commandName !== 'ig') return;
      if (!configuracao.idCanalInstagram) { await responder(interacao, 'O Instagram está desativado neste servidor.'); return; }
      if (!configuracao.idCanalInstagram || interacao.guildId !== configuracao.idServidor || !interacao.guild) {
        await responder(interacao, 'O r!ig só está disponível no servidor configurado.');
        return;
      }
      const primeiroAnexo = interacao.options.getAttachment('midia');
      if (!primeiroAnexo) { await rascunhos.abrir(interacao); return true; }
      if (publicando.has(interacao.id)) return;
      publicando.add(interacao.id);
      let registrada = false;
      try {
        await interacao.deferReply({ flags: MessageFlags.Ephemeral });
        if (!await temCargo(interacao.guild, interacao.user.id)) {
          await interacao.editReply({ content: avisoCargo(), allowedMentions: { parse: [] } });
          return;
        }
        const existente = dados.listar().find(postagem => postagem.idOrigem === interacao.id);
        if (existente) {
          await interacao.editReply({ content: `Postagem já publicada: https://discord.com/channels/${existente.idServidor}/${existente.idCanal}/${existente.idMensagem}` });
          return;
        }
        const anexos = [primeiroAnexo];
        for (let indice = 2; indice <= 10; indice++) {
          const anexo = interacao.options.getAttachment(`midia${indice}`);
          if (anexo) anexos.push(anexo);
        }
        const postagem = await publicar({ idOrigem: interacao.id, servidor: interacao.guild, idAutor: interacao.user.id,
          anexos, legenda: interacao.options.getString('legenda') ?? '' });
        registrada = true;
        // Só depois de publicada e salva a mídia sai do canal de origem.
        try { await interacao.mensagemComando?.delete(); }
        catch (erro) { if (erro.code !== 10008) registrarErro('Falha ao apagar a mídia já publicada', erro); }
        await interacao.editReply({ content: `Postagem publicada: https://discord.com/channels/${postagem.idServidor}/${postagem.idCanal}/${postagem.idMensagem}` });
      } catch (erro) {
        registrarErro('Falha ao publicar no Instagram', erro);
        try {
          const content = registrada
            ? 'A postagem foi publicada, mas houve uma falha na confirmação. Confira o canal de IG antes de tentar novamente.'
            : 'Não consegui publicar. Confira seu cargo, as permissões do bot, o formato e o tamanho das mídias (até 10 MiB por arquivo) e a legenda (até 2.000 caracteres).';
          if (interacao.deferred) await interacao.editReply({ content, allowedMentions: { parse: [] } });
          else await responder(interacao, content);
        } catch (falha) { registrarErro('Falha ao responder ao comando r!ig', falha); }
      } finally { publicando.delete(interacao.id); }
      return true;
    },

    async aoInteragir(interacao) {
      if (interacao.guildId !== configuracao.idServidor || !interacao.customId?.startsWith('ig:')) return;
      if (await rascunhos.aoInteragir(interacao)) return;
      if (!interacao.isButton() && !interacao.isModalSubmit()) return;
      if (!configuracao.idCanalInstagram) { await responder(interacao, 'O Instagram está desativado neste servidor.'); return; }
      const [, acao, id] = interacao.customId.split(':');
      try {
        if (acao === 'favoritos' && interacao.isButton()) {
          await mostrarFavoritos(interacao, id);
          return;
        }
        const postagem = obterPostagem(interacao, id);
        if (!postagem) { await responder(interacao, 'Esta postagem não está mais disponível.'); return; }
        if (['curtir', 'favoritar', 'configurar'].includes(acao) && interacao.message?.id !== id) return;
        const acoesAutor = ['configurar', 'editar', 'legenda', 'excluir', 'confirmar', 'cancelar'];
        if (acoesAutor.includes(acao) && postagem.idAutor !== interacao.user.id) {
          await responder(interacao, 'Somente o autor pode configurar esta postagem.');
          return;
        }
        if (acao === 'configurar' && interacao.isButton()) {
          await responder(interacao, '**Configurar sua postagem**', [new ActionRowBuilder().addComponents(
            criarBotaoInstagram('editar', id, 'Editar legenda'),
            criarBotaoInstagram('excluir', id, 'Excluir postagem', ButtonStyle.Danger),
          )]);
        } else if (acao === 'editar' && interacao.isButton()) {
          const entrada = new TextInputBuilder().setCustomId('legenda').setLabel('Legenda')
            .setStyle(TextInputStyle.Paragraph).setMaxLength(2000).setRequired(false);
          if (postagem.legenda) entrada.setValue(postagem.legenda);
          await interacao.showModal(new ModalBuilder().setCustomId(`ig:legenda:${id}`).setTitle('Editar legenda')
            .addComponents(new ActionRowBuilder().addComponents(entrada)));
        } else if (acao === 'excluir' && interacao.isButton()) {
          await interacao.update({ content: 'Excluir esta postagem e suas mídias?', components: [new ActionRowBuilder().addComponents(
            criarBotaoInstagram('confirmar', id, 'Excluir', ButtonStyle.Danger),
            criarBotaoInstagram('cancelar', id, 'Cancelar'),
          )] });
        } else if (acao === 'cancelar' && interacao.isButton()) {
          await interacao.update({ content: 'Exclusão cancelada.', components: [] });
        } else if (acao === 'confirmar' && interacao.isButton()) {
          await interacao.deferUpdate();
          await enfileirar(id, async () => {
            const atual = obterPostagem(interacao, id);
            if (!atual || atual.idAutor !== interacao.user.id) throw new Error('Postagem indisponível');
            try { await interacao.channel.messages.delete(id); }
            catch (erro) { if (erro.code !== 10008) throw erro; }
            dados.remover(id);
            await interacao.editReply({ content: 'Postagem excluída.', components: [] });
          });
        } else if (acao === 'legenda' && interacao.isModalSubmit()) {
          const legenda = interacao.fields.getTextInputValue('legenda');
          if (legenda.length > 2000) { await responder(interacao, 'A legenda pode ter até 2.000 caracteres.'); return; }
          await interacao.deferReply({ flags: MessageFlags.Ephemeral });
          await enfileirar(id, async () => {
            const anterior = obterPostagem(interacao, id);
            if (!anterior || anterior.idAutor !== interacao.user.id) throw new Error('Postagem indisponível');
            await atualizarPostagem(interacao, { ...anterior, legenda }, anterior);
            await interacao.editReply({ content: 'Legenda atualizada.', allowedMentions: { parse: [] } });
          });
        } else if (acao === 'curtir' && interacao.isButton()) {
          await interacao.deferUpdate();
          await enfileirar(id, async () => {
            const anterior = obterPostagem(interacao, id);
            if (!anterior) throw new Error('Postagem indisponível');
            await atualizarPostagem(interacao, { ...anterior, curtidas: alternar(anterior.curtidas, interacao.user.id) }, anterior);
          });
        } else if (acao === 'favoritar' && interacao.isButton()) {
          await interacao.deferReply({ flags: MessageFlags.Ephemeral });
          await enfileirar(id, async () => {
            const atual = obterPostagem(interacao, id);
            if (!atual) throw new Error('Postagem indisponível');
            atual.favoritos = alternar(atual.favoritos, interacao.user.id);
            dados.salvar(atual);
            await interacao.editReply({ content: atual.favoritos.includes(interacao.user.id)
              ? 'Postagem salva nos seus favoritos.' : 'Postagem removida dos seus favoritos.',
            components: [new ActionRowBuilder().addComponents(
              criarBotaoInstagram('estadoFavorito', id, atual.favoritos.includes(interacao.user.id) ? 'Favoritado' : 'Não favoritado', ButtonStyle.Secondary,
                iconeInstagram(icones, atual.favoritos.includes(interacao.user.id) ? 'favoritado' : 'favoritar')).setDisabled(true),
              criarBotaoInstagram('favoritos', '0', 'Meus favoritos'),
            )] });
          });
        }
      } catch (erro) {
        registrarErro('Falha na interação do Instagram', erro);
        try { await responder(interacao, 'Não consegui concluir a ação. A postagem pode ter sido removida; tente novamente.'); }
        catch (falha) { registrarErro('Falha ao responder à interação', falha); }
      }
    },

    aoReceberMensagem: rascunhos.aoReceberMensagem,

    aoExcluirMensagem(mensagem) {
      return enfileirar(mensagem.id, async () => dados.remover(mensagem.id));
    },
    async aoExcluirCanal(canal) {
      await Promise.all(dados.listar().filter(postagem => postagem.idCanal === canal.id)
        .map(postagem => enfileirar(postagem.idMensagem, async () => dados.remover(postagem.idMensagem))));
    },
  };
}
