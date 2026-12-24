import { randomBytes, randomInt } from 'node:crypto';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, MessageFlags } from 'discord.js';
import { contaOvocoins } from './ovocoins-dados.js';
import { nomeCoin } from './ovocoins-nome.js';

const MINUTO = 60_000;

export function criarMensagemBau(bau, encerrado = false) {
  const fechado = encerrado || Boolean(bau.idGanhador);
  return {
    embeds: [new EmbedBuilder().setColor(0xffcc4d).setTitle(`🥚 Baú de ${nomeCoin()}`)
      .setDescription(bau.idGanhador
        ? `<@${bau.idGanhador}> abriu o baú e ganhou **${bau.premio} ${nomeCoin()}**!`
        : fechado ? 'Este baú expirou. Fique de olho no próximo!'
          : `O primeiro a abrir ganha entre **5 e 20 ${nomeCoin()}**!\nDisponível até <t:${Math.floor(bau.expiraEm / 1000)}:t>.`)],
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`ovo:bau:${bau.id}`)
      .setLabel(fechado ? 'Baú encerrado' : 'Abrir baú').setEmoji('🥚').setStyle(ButtonStyle.Primary).setDisabled(fechado))],
    allowedMentions: { parse: [] },
  };
}

export function criarBausOvocoins({ dados, configuracao, registrarErro, agora = Date.now, sortear = randomInt }) {
  let executando = false;
  const proximoHorario = () => agora() + sortear(30 * MINUTO, 60 * MINUTO + 1);

  async function atualizarMensagem(cliente, bau, encerrado) {
    if (!bau?.idMensagem) return;
    try {
      const canal = await cliente.channels.fetch(bau.idCanal);
      if (canal?.guildId !== configuracao.idServidor || canal.type !== ChannelType.GuildText) return;
      await canal.messages.edit(bau.idMensagem, criarMensagemBau(bau, encerrado));
    } catch (erro) { if (![10003, 10008].includes(erro.code)) registrarErro('Falha ao atualizar baú', erro); }
  }

  return {
    async iniciar(cliente) {
      const estado = dados.ler();
      if (!estado.proximoBauEm || estado.proximoBauEm <= agora()) {
        dados.alterar(atual => { atual.proximoBauEm = proximoHorario(); atual.bau = null; });
        await atualizarMensagem(cliente, estado.bau, true);
      } else if (estado.bau && !estado.bau.idMensagem) {
        // Um envio interrompido não é repetido: um possível card órfão não pode pagar moedas.
        dados.alterar(atual => { atual.bau = null; });
      } else if (estado.bau?.idGanhador) await atualizarMensagem(cliente, estado.bau, true);
    },
    async verificar(cliente) {
      if (executando || dados.ler().proximoBauEm > agora()) return;
      executando = true;
      try {
        const canal = await cliente.channels.fetch(configuracao.idCanalBaus);
        if (!canal || canal.guildId !== configuracao.idServidor || canal.type !== ChannelType.GuildText) throw new Error('Canal de baús inválido');
        const anterior = dados.ler().bau;
        const bau = { id: randomBytes(12).toString('hex'), premio: sortear(5, 21), idCanal: canal.id,
          idMensagem: null, idGanhador: null, expiraEm: proximoHorario() };
        // O próximo prazo é salvo antes do envio, impedindo uma enxurrada após erros/reinícios.
        dados.alterar(estado => { estado.bau = bau; estado.proximoBauEm = bau.expiraEm; });
        await atualizarMensagem(cliente, anterior, true);
        let mensagem;
        try {
          mensagem = await canal.send({ ...criarMensagemBau(bau), nonce: bau.id, enforceNonce: true });
          dados.alterar(estado => { estado.bau.idMensagem = mensagem.id; });
        } catch (erro) {
          if (mensagem) {
            try { await mensagem.delete(); } catch (falha) { registrarErro('Falha ao remover baú incompleto', falha); }
          }
          throw erro;
        }
      } finally { executando = false; }
    },
    async aoAbrir(interacao) {
      if (!interacao.isButton() || !interacao.customId.startsWith('ovo:bau:')) return;
      if (interacao.guildId !== configuracao.idServidor || interacao.channelId !== configuracao.idCanalBaus || interacao.user.bot) return;
      await interacao.deferReply({ flags: MessageFlags.Ephemeral });
      const id = interacao.customId.slice('ovo:bau:'.length);
      const resultado = dados.alterar(estado => {
        const bau = estado.bau;
        if (!bau || bau.id !== id || bau.idMensagem !== interacao.message.id || bau.idCanal !== interacao.channelId
          || bau.expiraEm <= agora()) return { erro: 'Esse baú não está mais disponível.' };
        if (bau.idGanhador) return { erro: 'Outra pessoa já abriu esse baú.' };
        // Vencedor e saldo são persistidos juntos, sem await entre a checagem e o crédito.
        bau.idGanhador = interacao.user.id;
        contaOvocoins(estado, interacao.user.id).saldo += bau.premio;
        return { bau };
      });
      if (resultado.erro) { await interacao.editReply({ content: resultado.erro }); return; }
      await atualizarMensagem(interacao.client, resultado.bau, true);
      await interacao.editReply({ content: `Você ganhou **${resultado.bau.premio} ${nomeCoin()}**! Use /saldo para consultar.`, allowedMentions: { parse: [] } });
    },
  };
}
