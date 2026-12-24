import { resolve } from 'node:path';
import { Events } from 'discord.js';
import { criarDadosOvocoins } from './ovocoins-dados.js';
import { criarOvocoins } from './ovocoins.js';

const COMANDOS = ['saldo', 'cargo'];

// Único ponto de contato das ovocoins com o bot. Sem ATIVAR_OVOCOINS=true, não lê saldos nem escuta eventos.
export function ligarOvocoins({ cliente, configuracao, observarEvento, registrarErro,
  criarDados = () => criarDadosOvocoins({ caminho: resolve(`dados/ovocoins-${configuracao.idServidor}.json`) }) }) {
  let ovocoins = null;
  const doServidor = servidor => servidor.id === configuracao.idServidor;

  function parar() {
    ovocoins?.parar();
    ovocoins = null;
  }

  async function removerComandos() {
    const servidor = await cliente.guilds.fetch(configuracao.idServidor);
    const comandos = await servidor.commands.fetch();
    for (const comando of comandos.values()) if (COMANDOS.includes(comando.name)) await comando.delete();
  }

  function observar() {
    observarEvento(Events.VoiceStateUpdate, (anterior, atual) => ovocoins?.aoAtualizarVoz(anterior, atual));
    observarEvento(Events.GuildMemberRemove, membro => ovocoins?.aoAtualizarVoz(null,
      { id: membro.id, guild: membro.guild, member: membro, channelId: null }));
    observarEvento(Events.ShardDisconnect, (_, id) => ovocoins?.pausar(id));
    observarEvento(Events.ShardReconnecting, id => ovocoins?.pausar(id));
    observarEvento(Events.ShardResume, id => ovocoins?.retomar(id));
    observarEvento(Events.ShardReady, id => ovocoins?.retomar(id));
    observarEvento(Events.GuildUnavailable, servidor => { if (doServidor(servidor)) ovocoins?.pausar(); });
    observarEvento(Events.GuildAvailable, servidor => { if (doServidor(servidor)) ovocoins?.retomar(); });
  }

  return {
    async preparar() {
      if (!configuracao.ovocoinsAtivas) { await removerComandos(); return; }
      try {
        ovocoins = criarOvocoins({ dados: criarDados(), configuracao, registrarErro });
        await ovocoins.iniciar(cliente);
        observar();
      } catch (erro) {
        parar();
        registrarErro('Ovocoins indisponíveis nesta execução', erro);
      }
    },
    async aoInteragir(interacao) { return ovocoins ? ovocoins.aoInteragir(interacao) : false; },
    parar,
  };
}
