import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { obterCanalTexto } from './canais.js';
import { HORA_MS, PRECO_CARGO } from './ovocoins-dados.js';
import { nomeCoin } from './ovocoins-nome.js';
import { criarTempoOvocoins } from './ovocoins-voz.js';
import { criarBausOvocoins } from './ovocoins-baus.js';
import { criarLojaCargos } from './ovocoins-cargo.js';
import { registrarComandosOvocoins } from './ovocoins-comandos.js';

export function criarOvocoins({ dados, configuracao, registrarErro }) {
  const tempo = criarTempoOvocoins({ dados, idServidor: configuracao.idServidor });
  const baus = criarBausOvocoins({ dados, configuracao, registrarErro });
  const comprarCargo = criarLojaCargos({ dados });
  let servidor;
  let temporizador;
  let iniciado = false;

  function pausar() {
    try { tempo.pausar(); } catch (erro) { registrarErro('Falha ao salvar tempo de call', erro); }
  }

  return {
    async iniciar(cliente) {
      if (!configuracao.idCanalBaus || iniciado) return;
      servidor = await cliente.guilds.fetch(configuracao.idServidor);
      const canal = await obterCanalTexto(cliente, configuracao.idServidor, configuracao.idCanalBaus, 'ID_CANAL_BAUS');
      const bot = await servidor.members.fetchMe();
      for (const permissao of ['ViewChannel', 'SendMessages', 'EmbedLinks']) {
        if (!canal.permissionsFor(bot)?.has(PermissionFlagsBits[permissao])) throw new Error(`Permissão ausente no canal de baús: ${permissao}`);
      }
      await registrarComandosOvocoins(cliente, configuracao);
      await baus.iniciar(cliente);
      tempo.iniciar(servidor.voiceStates.cache.values());
      iniciado = true;
      temporizador = setInterval(() => {
        if (!cliente.isReady() || !servidor.available) { pausar(); return; }
        try { tempo.salvar(); } catch (erro) { registrarErro('Falha ao creditar tempo de call', erro); }
        baus.verificar(cliente).catch(erro => registrarErro('Falha no drop de baú', erro));
      }, 30_000);
      temporizador.unref();
    },
    aoAtualizarVoz(anterior, atual) { if (iniciado) tempo.aoAtualizarVoz(anterior, atual); },
    pausar(idShard) { if (servidor && (idShard === undefined || servidor.shardId === idShard)) pausar(); },
    retomar(idShard) {
      if (iniciado && servidor.available && (idShard === undefined || servidor.shardId === idShard)) {
        tempo.iniciar(servidor.voiceStates.cache.values());
      }
    },
    parar() { clearInterval(temporizador); pausar(); iniciado = false; },
    async aoInteragir(interacao) {
      const comando = interacao.isChatInputCommand() && ['saldo', 'cargo'].includes(interacao.commandName);
      const bau = interacao.isButton() && interacao.customId.startsWith('ovo:bau:');
      if (!comando && !bau) return false;
      try {
        if (!iniciado || !interacao.guild || interacao.guildId !== configuracao.idServidor || interacao.user.bot) {
          await interacao.reply({ content: `O sistema de ${nomeCoin()} não está disponível aqui no momento.`, flags: MessageFlags.Ephemeral });
          return true;
        }
        if (bau) await baus.aoAbrir(interacao);
        else {
          await interacao.deferReply({ flags: MessageFlags.Ephemeral });
          tempo.salvar();
          if (interacao.commandName === 'cargo') await comprarCargo(interacao);
          else {
            const conta = dados.conta(interacao.user.id);
            const minutos = Math.floor((conta.tempoCallMs % HORA_MS) / 60_000);
            await interacao.editReply({ content: `🥚 **Seu saldo: ${conta.saldo} ${nomeCoin()}**\n`
              + `Tempo acumulado em call: **${Math.floor(conta.tempoCallMs / HORA_MS)}h ${minutos}min**.\n`
              + `Mais 10 ${nomeCoin()} em aproximadamente **${60 - minutos} minutos** de call.\n`
              + `Cargo personalizado: **${PRECO_CARGO} ${nomeCoin()}** — use /cargo nome:Seu nome cor:#E1306C.`
              + (conta.compra ? `\nReserva de **${conta.compra.preco} ${nomeCoin()}** em uma compra pendente. Use /cargo para retomar ou /cargo cancelar:true para cancelar.` : ''),
            allowedMentions: { parse: [] } });
          }
        }
      } catch (erro) {
        registrarErro('Falha na interação de ovocoins', erro);
        const pendente = dados.conta(interacao.user.id).compra;
        const content = pendente
          ? `Sua compra ficou pendente, com reserva de ${PRECO_CARGO} ${nomeCoin()}. Use /cargo para retomar sem pagar novamente ou /cargo cancelar:true para devolver as moedas.`
          : 'Não consegui concluir a resposta. Consulte /saldo para conferir seu saldo antes de tentar novamente.';
        try {
          if (interacao.deferred) await interacao.editReply({ content, allowedMentions: { parse: [] } });
          else if (!interacao.replied) await interacao.reply({ content, flags: MessageFlags.Ephemeral });
        } catch (falha) { registrarErro('Falha ao responder sobre ovocoins', falha); }
      }
      return true;
    },
  };
}
