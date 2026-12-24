import { ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { criarPainelInstagram } from './instagram-visual.js';

const CINCO_MINUTOS = 5 * 60 * 1000;
const TEXTO_LEGENDA = 'Qual vai ser a legenda? Escolha no menu abaixo.';
const TEXTO_MIDIA = 'Agora mande aqui no chat a foto, o GIF ou o vídeo. Pode mandar até 10 na mesma mensagem.';

// Conduz o r!ig: painel, legenda e depois a mídia enviada no mesmo canal.
export function criarRascunhosInstagram({ configuracao, registrarErro, temCargo, avisoCargo, publicar, obterIcones, prazo = CINCO_MINUTOS }) {
  const rascunhos = new Map(); // Um por pessoa.

  const montar = (rascunho, texto, etapa = null) => criarPainelInstagram({ id: rascunho.id, versao: rascunho.versao, etapa, texto,
    legenda: etapa === 'midia' ? rascunho.legenda : '' }, obterIcones());

  async function editar(rascunho, texto, etapa) {
    try { await rascunho.painel.edit(montar(rascunho, texto, etapa)); }
    catch (erro) { registrarErro('Falha ao atualizar o painel do Instagram', erro); }
  }

  function encerrar(rascunho) {
    clearTimeout(rascunho.relogio);
    if (rascunhos.get(rascunho.idAutor) === rascunho) rascunhos.delete(rascunho.idAutor);
  }

  function renovarPrazo(rascunho) {
    clearTimeout(rascunho.relogio);
    rascunho.relogio = setTimeout(() => {
      encerrar(rascunho);
      editar(rascunho, 'O tempo acabou. Envie `r!ig` para começar de novo.');
    }, prazo);
    rascunho.relogio.unref?.();
  }

  async function esperarMidia(interacao, rascunho, legenda) {
    rascunho.legenda = legenda;
    rascunho.etapa = 'midia';
    renovarPrazo(rascunho);
    await interacao.update(montar(rascunho, TEXTO_MIDIA, 'midia'));
  }

  async function cancelar(interacao, rascunho) {
    encerrar(rascunho);
    await interacao.update(montar(rascunho, 'Postagem cancelada.'));
  }

  return {
    async abrir(interacao) {
      const idAutor = interacao.user.id;
      if (!await temCargo(interacao.guild, idAutor)) {
        await interacao.channel.send({ content: avisoCargo(), allowedMentions: { parse: [] } });
        return;
      }
      const anterior = rascunhos.get(idAutor);
      if (anterior?.etapa === 'publicando') {
        await interacao.channel.send({ content: 'Espere sua postagem anterior terminar.', allowedMentions: { parse: [] } });
        return;
      }
      const rascunho = { id: interacao.id, idAutor, idCanal: interacao.channel.id, versao: 0, etapa: 'legenda',
        legenda: interacao.options.getString('legenda') ?? '' };
      if (anterior) {
        encerrar(anterior);
        await editar(anterior, 'Você abriu outro painel. Este foi cancelado.');
      }
      rascunho.painel = await interacao.channel.send(montar(rascunho, `Oi, <@${idAutor}>! ${TEXTO_LEGENDA}`, 'legenda'));
      rascunhos.set(idAutor, rascunho);
      renovarPrazo(rascunho);
    },

    // Devolve true quando a interação pertence ao painel.
    async aoInteragir(interacao) {
      const [, acao, id] = interacao.customId.split(':');
      if (!['painel', 'rascunho', 'desistir'].includes(acao)) return false;
      const avisar = content => interacao.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      try {
        const rascunho = [...rascunhos.values()].find(item => item.id === id);
        if (!rascunho) { await avisar('Este painel não está mais ativo. Envie `r!ig` para abrir outro.'); return true; }
        if (rascunho.idAutor !== interacao.user.id) { await avisar('Só quem abriu este painel pode usar. Envie `r!ig` para abrir o seu.'); return true; }
        if (acao === 'desistir') {
          if (rascunho.etapa === 'publicando') await avisar('A postagem já está sendo publicada.');
          else await cancelar(interacao, rascunho);
          return true;
        }
        if (rascunho.etapa !== 'legenda') { await avisar('A legenda já foi escolhida. Agora mande a foto ou o vídeo no chat.'); return true; }
        if (acao === 'rascunho') { await esperarMidia(interacao, rascunho, interacao.fields.getTextInputValue('legenda').trim()); return true; }
        const [escolha] = interacao.values;
        if (escolha === 'cancelar') { await cancelar(interacao, rascunho); return true; }
        if (escolha === 'sem') { await esperarMidia(interacao, rascunho, ''); return true; }
        const entrada = new TextInputBuilder().setCustomId('legenda').setLabel('Legenda (pode deixar em branco)')
          .setStyle(TextInputStyle.Paragraph).setMaxLength(2000).setRequired(false);
        if (rascunho.legenda) entrada.setValue(rascunho.legenda.slice(0, 2000));
        await interacao.showModal(new ModalBuilder().setCustomId(`ig:rascunho:${id}`).setTitle('Legenda da postagem')
          .addComponents(new ActionRowBuilder().addComponents(entrada)));
        renovarPrazo(rascunho);
        // Quem fechar a caixa sem enviar precisa conseguir escolher a mesma opção outra vez.
        rascunho.versao++;
        if (rascunho.etapa === 'legenda') await editar(rascunho, TEXTO_LEGENDA, 'legenda');
      } catch (erro) {
        registrarErro('Falha no painel do Instagram', erro);
        try { if (!interacao.replied && !interacao.deferred) await avisar('Não consegui continuar. Envie `r!ig` para tentar de novo.'); }
        catch (falha) { registrarErro('Falha ao responder no painel do Instagram', falha); }
      }
      return true;
    },

    async aoReceberMensagem(mensagem) {
      if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
      const rascunho = rascunhos.get(mensagem.author.id);
      if (rascunho?.etapa !== 'midia' || rascunho.idCanal !== mensagem.channelId) return;
      if (!mensagem.attachments.size || /^r!/i.test(mensagem.content.trim())) return;
      rascunho.etapa = 'publicando';
      clearTimeout(rascunho.relogio);
      await editar(rascunho, 'Publicando…');
      try {
        if (!await temCargo(mensagem.guild, rascunho.idAutor)) {
          encerrar(rascunho);
          await editar(rascunho, avisoCargo());
          return;
        }
        const postagem = await publicar({ idOrigem: mensagem.id, servidor: mensagem.guild, idAutor: rascunho.idAutor,
          anexos: [...mensagem.attachments.values()], legenda: rascunho.legenda });
        encerrar(rascunho);
        await editar(rascunho, `Postado! https://discord.com/channels/${postagem.idServidor}/${postagem.idCanal}/${postagem.idMensagem}`);
      } catch (erro) {
        registrarErro('Falha ao publicar pelo painel do Instagram', erro);
        // A legenda continua guardada: basta mandar a mídia de novo.
        rascunho.etapa = 'midia';
        renovarPrazo(rascunho);
        await editar(rascunho, `${erro.aviso ?? 'Não consegui publicar agora.'} Mande a mídia de novo aqui no chat.`, 'midia');
      }
    },
  };
}
