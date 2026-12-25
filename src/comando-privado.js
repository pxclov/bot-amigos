import { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';

const UM_MINUTO = 60 * 1000;
const SEM_MENCOES = { allowedMentions: { parse: [] } };
// Mensagem ou canal que já não existem: não há mais botões para retirar.
const JA_APAGADO = [10003, 10008];

// Confirmação por botões para ações sem volta. Só quem enviou o comando decide, uma única vez.
export function criarConfirmacoes({ registrarErro, prazo = UM_MINUTO }) {
  const pedidos = new Map();
  const semBotoes = content => ({ content, components: [], ...SEM_MENCOES });

  async function trocarAviso(pedido, content) {
    try { await pedido.aviso?.edit(semBotoes(content)); }
    catch (erro) { if (!JA_APAGADO.includes(erro.code)) registrarErro('Falha ao encerrar a confirmação', erro); }
  }

  return {
    async abrir({ interacao, conteudo, rotulo, cancelado, expirado, aoConfirmar }) {
      const { id } = interacao;
      const pedido = { idAutor: interacao.user.id, cancelado, aoConfirmar };
      pedidos.set(id, pedido);
      try {
        pedido.aviso = await interacao.reply({ content: conteudo, ...SEM_MENCOES, components: [new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`cmd:confirmar:${id}`).setStyle(ButtonStyle.Danger).setLabel(rotulo),
          new ButtonBuilder().setCustomId(`cmd:cancelar:${id}`).setStyle(ButtonStyle.Secondary).setLabel('Cancelar'))] });
      } catch (erro) { pedidos.delete(id); throw erro; }
      if (pedidos.get(id) !== pedido) return; // O clique chegou antes da resposta do envio.
      pedido.relogio = setTimeout(() => {
        pedidos.delete(id);
        trocarAviso(pedido, expirado);
      }, prazo);
      pedido.relogio.unref?.();
    },

    // Devolve true quando a interação pertence a um destes botões.
    async aoInteragir(interacao) {
      if (!interacao.customId?.startsWith('cmd:')) return false;
      const [, acao, id] = interacao.customId.split(':');
      const avisar = content => interacao.reply({ content, flags: MessageFlags.Ephemeral, ...SEM_MENCOES });
      const pedido = pedidos.get(id);
      if (!pedido) { await avisar('Esta confirmação não está mais ativa. Envie o comando de novo.'); return true; }
      if (pedido.idAutor !== interacao.user.id) { await avisar('Só quem enviou o comando pode usar estes botões.'); return true; }
      // Sai da lista antes de qualquer espera: dois cliques não executam duas vezes.
      clearTimeout(pedido.relogio);
      pedidos.delete(id);
      const confirmou = acao === 'confirmar';
      try { await interacao.update(semBotoes(confirmou ? 'Processando…' : pedido.cancelado)); }
      catch (erro) {
        registrarErro('Falha ao receber o clique da confirmação', erro);
        await trocarAviso(pedido, 'Não consegui registrar o clique. Nada foi feito. Envie o comando de novo.');
        return true;
      }
      if (confirmou) await pedido.aoConfirmar(interacao);
      return true;
    },
  };
}
