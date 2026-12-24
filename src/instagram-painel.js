import { ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { criarConviteInstagram, criarPainelInstagram } from './instagram-visual.js';

const CINCO_MINUTOS = 5 * 60 * 1000;
// O Discord aceita editar uma resposta privada por 15 minutos; a margem garante o aviso final.
const VALIDADE_INTERACAO = 14 * 60 * 1000;
const TEXTO_LEGENDA = 'Qual vai ser a legenda? Escolha no menu abaixo.';
const TEXTO_MIDIA = 'Agora mande aqui no chat a foto, o GIF ou o vídeo. Pode mandar até 10 na mesma mensagem.';

// Conduz o r!ig: botão público, painel privado, legenda e depois a mídia enviada no mesmo canal.
export function criarRascunhosInstagram({ configuracao, registrarErro, temCargo, avisoCargo, publicar, obterIcones, prazo = CINCO_MINUTOS }) {
  const rascunhos = new Map(); // Um por pessoa.

  const montar = (rascunho, texto, etapa = null) => criarPainelInstagram({ id: rascunho.id, versao: rascunho.versao, etapa, texto,
    legenda: etapa === 'midia' ? rascunho.legenda : '' }, obterIcones());

  async function apagar(mensagem, descricao) {
    try { await mensagem?.delete(); return true; }
    catch (erro) {
      if (erro.code === 10008) return true; // Já apagada por outra pessoa ou limpeza.
      registrarErro(`Falha ao apagar ${descricao}`, erro);
      return false;
    }
  }

  // Tira do chat o r!ig e o botão; repetir não tem efeito.
  async function limparConvite(rascunho) {
    const { comando, convite } = rascunho;
    rascunho.comando = rascunho.convite = null;
    await Promise.all([apagar(comando, 'a mensagem do r!ig'), apagar(convite, 'o botão do r!ig')]);
  }

  // A interação mais recente é a que consegue editar o painel privado.
  function adotar(rascunho, interacao) {
    rascunho.interacao = interacao;
    rascunho.limite = Date.now() + VALIDADE_INTERACAO;
  }

  async function editar(rascunho, texto, etapa) {
    if (!rascunho.interacao) return;
    try { await rascunho.interacao.editReply(montar(rascunho, texto, etapa)); }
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
      limparConvite(rascunho);
      editar(rascunho, 'O tempo acabou. Envie `r!ig` para começar de novo.');
    }, Math.max(0, Math.min(prazo, (rascunho.limite ?? Infinity) - Date.now())));
    rascunho.relogio.unref?.();
  }

  async function esperarMidia(interacao, rascunho, legenda) {
    rascunho.legenda = legenda;
    rascunho.etapa = 'midia';
    await interacao.update(montar(rascunho, TEXTO_MIDIA, 'midia'));
    adotar(rascunho, interacao);
    renovarPrazo(rascunho);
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
      const rascunho = { id: interacao.id, idAutor, idCanal: interacao.channel.id, versao: 0, etapa: 'convite',
        legenda: interacao.options.getString('legenda') ?? '' };
      if (anterior) {
        encerrar(anterior);
        await limparConvite(anterior);
        await editar(anterior, 'Você abriu outro painel. Este foi cancelado.');
      }
      rascunho.convite = await interacao.channel.send(criarConviteInstagram(rascunho.id, idAutor, obterIcones()));
      rascunho.comando = interacao.mensagemComando ?? null;
      rascunhos.set(idAutor, rascunho);
      renovarPrazo(rascunho);
    },

    // Devolve true quando a interação pertence ao painel.
    async aoInteragir(interacao) {
      const [, acao, id] = interacao.customId.split(':');
      if (!['abrir', 'painel', 'rascunho', 'desistir'].includes(acao)) return false;
      const avisar = content => interacao.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      try {
        const rascunho = [...rascunhos.values()].find(item => item.id === id);
        if (!rascunho) { await avisar('Este painel não está mais ativo. Envie `r!ig` para abrir outro.'); return true; }
        if (rascunho.idAutor !== interacao.user.id) { await avisar('Só quem abriu este painel pode usar. Envie `r!ig` para abrir o seu.'); return true; }
        if (acao === 'abrir') {
          if (rascunho.etapa !== 'convite') { await avisar('Seu painel já está aberto.'); return true; }
          rascunho.etapa = 'legenda';
          const painel = montar(rascunho, `Oi, <@${rascunho.idAutor}>! ${TEXTO_LEGENDA}`, 'legenda');
          try { await interacao.reply({ ...painel, flags: painel.flags | MessageFlags.Ephemeral }); }
          catch (erro) { rascunho.etapa = 'convite'; throw erro; }
          adotar(rascunho, interacao);
          renovarPrazo(rascunho);
          await limparConvite(rascunho);
          return true;
        }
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
        // Só depois de publicada e salva a mídia sai do canal de origem.
        const apagada = await apagar(mensagem, 'a mídia já publicada');
        await editar(rascunho, `${apagada ? '' : 'Não consegui apagar sua mensagem daqui; apague você. '}Postado! https://discord.com/channels/${postagem.idServidor}/${postagem.idCanal}/${postagem.idMensagem}`);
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
