import { PermissionFlagsBits } from 'discord.js';
import { mensagemComIcone } from './icones.js';
import { criarControleBloqueios } from './bloqueios.js';
import { criarControleExclusoes } from './controle-exclusoes.js';
import { criarLimpeza, montarResumo } from './limpeza.js';

const COMANDOS_LIMPEZA = new Set(['cl', 'tomalerda', 'eliefi']);
const USUARIOS_ELIEFI = new Set(['1390601734132596837', '530971580780511244']);

const plural = (total, texto) => `${total} ${total === 1 ? texto : texto.replace('mensagem', 'mensagens')}`;

export function criarManipuladorComandos({ configuracao, enviarLog, registrarErro, pastaTemporaria, limiteParte,
  agora = Date.now, bloqueios = criarControleBloqueios({ agora }), controle = criarControleExclusoes({ agora }) }) {
  const limpezasEmAndamento = new Map();
  const limpar = criarLimpeza({ enviarLog, registrarErro, controle, pastaTemporaria, agora, limiteParte });
  let encerrando = false;

  async function avisar(canal, conteudo) {
    try {
      await canal.send({ content: mensagemComIcone(conteudo, 'aviso'), allowedMentions: { parse: [] } });
    } catch (erro) {
      registrarErro('Não foi possível enviar o aviso de limpeza', erro);
    }
  }

  // Os avisos vão para o canal de origem, então nunca citam o que foi arquivado.
  async function avisarResultado(canal, { erro, arquivada, falhas, editadas }, fimBloqueio) {
    const bloqueioAtivo = fimBloqueio ? ' O bloqueio de 10 minutos do eliefi continua ativo.' : '';
    if (erro?.code === 'LIMPEZA_BLOQUEADA') {
      await avisar(canal, `A limpeza está bloqueada neste canal para os demais usuários até <t:${Math.ceil(erro.fim / 1000)}:R>, ou até o canal ser apagado e recriado. ${arquivada ? 'Novas exclusões foram interrompidas.' : 'Nada foi apagado.'}`);
    } else if (erro?.code === 'ARQUIVO_NAO_ENVIADO') {
      await avisar(canal, `Nada foi apagado: não consegui guardar o arquivo das mensagens no canal de registros. Tente de novo mais tarde ou avise um administrador.${bloqueioAtivo}`);
    } else if (erro && !arquivada) {
      await avisar(canal, `A limpeza foi interrompida antes de apagar qualquer mensagem. Confira as permissões do bot e tente o comando novamente.${bloqueioAtivo}`);
    } else if (erro) {
      await avisar(canal, `A limpeza foi interrompida e pode ter apagado parte das mensagens. Confira as permissões do bot e tente o comando novamente.${bloqueioAtivo}`);
    } else if (falhas || editadas) {
      await avisar(canal, ['A limpeza terminou, mas',
        [falhas ? `não consegui apagar ${plural(falhas, 'mensagem')}` : '',
          editadas ? `mantive ${plural(editadas, 'mensagem')} por edição durante a limpeza` : ''].filter(Boolean).join(' e ')].join(' ') + '. Use o comando de novo para tentar o restante.');
    }
  }

  async function executarLimpeza(mensagem, comando) {
    const canal = mensagem.channel;
    const autorizado = USUARIOS_ELIEFI.has(mensagem.author.id);
    function verificarAcesso() {
      if (encerrando) throw new Error('o bot está sendo encerrado');
      const fim = bloqueios.obter(mensagem.guildId, canal.id);
      if (fim && !autorizado) {
        throw Object.assign(new Error('limpeza bloqueada por um eliefi neste canal'), { code: 'LIMPEZA_BLOQUEADA', fim });
      }
    }
    let fimBloqueio;
    try {
      verificarAcesso();
      const membroBot = mensagem.guild.members.me ?? await mensagem.guild.members.fetchMe();
      if (!canal.permissionsFor(membroBot)?.has([PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages])) {
        await avisar(canal, 'Para limpar suas mensagens, preciso de Ver Canal, Ler Histórico de Mensagens e Gerenciar Mensagens neste canal.');
        return;
      }
      // Sem ter onde guardar o arquivo, nem vale a pena ler o histórico ou ativar o bloqueio.
      const motivo = enviarLog.motivoBloqueio('mensagens');
      if (motivo) throw Object.assign(new Error(motivo), { code: 'ARQUIVO_NAO_ENVIADO' });
      verificarAcesso();
      if (comando === 'eliefi') fimBloqueio = bloqueios.ativar(mensagem.guildId, canal.id);
    } catch (erro) {
      if (erro.code !== 'LIMPEZA_BLOQUEADA') registrarErro(`Limpeza não iniciada no canal ${canal.id}`, erro);
      await avisarResultado(canal, { erro, arquivada: false }, fimBloqueio);
      return;
    }

    // O comando define o limite: mensagens enviadas depois dele ficam para a próxima limpeza.
    const nomeComando = mensagem.content.trim().toLowerCase();
    const resultado = await limpar({ mensagem, nomeComando, comandoPorUltimo: comando === 'eliefi', verificarAcesso });
    if (resultado.erro && resultado.erro.code !== 'LIMPEZA_BLOQUEADA') registrarErro(`Falha na limpeza do canal ${canal.id}`, resultado.erro);
    // Sem nenhum arquivo no canal de registros, não há o que explicar lá.
    if (resultado.partes) {
      const envio = await enviarLog(montarResumo({ mensagem, nomeComando, resultado }), 'mensagens');
      if (envio?.ok !== true) registrarErro(`Resumo da limpeza do canal ${canal.id} não enviado`, new Error(envio?.motivo ?? 'envio sem confirmação'));
    }
    await avisarResultado(canal, resultado, fimBloqueio);
    if (resultado.erro) return;

    try {
      await enviarLog({
        title: 'Limpeza de mensagens', color: 0x5865f2,
        usuario: { id: mensagem.author.id, user: mensagem.author },
        fields: [
          { name: 'Canal', value: `<#${canal.id}>` },
          { name: 'Mensagens apagadas', value: String(resultado.apagadas) },
          { name: 'Comando', value: comando },
          ...(fimBloqueio ? [{ name: 'Bloqueio de limpeza',
            value: `cl e tomalerda bloqueados para os demais usuários até <t:${Math.ceil(fimBloqueio / 1000)}:F> ou até o canal ser apagado e recriado.` }] : []),
        ],
      }, 'limpeza');
    } catch (erro) {
      registrarErro('Mensagens apagadas, mas não foi possível registrar a limpeza', erro);
    }
  }

  async function aoReceberMensagem(mensagem) {
    if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
    const comando = mensagem.content.trim().toLowerCase().replace(/^r!/, '');
    if (!COMANDOS_LIMPEZA.has(comando)) return;

    const canal = mensagem.channel;
    if (comando === 'eliefi' && !USUARIOS_ELIEFI.has(mensagem.author.id)) {
      await avisar(canal, 'Você não tem autorização para usar eliefi.');
      return;
    }
    if (canal.isThread?.() && mensagem.id === canal.id) {
      await avisar(canal, 'Envie o comando de limpeza como uma resposta neste tópico.');
      return;
    }
    const chave = `${canal.id}:${mensagem.author.id}`;
    if (limpezasEmAndamento.has(chave)) {
      await avisar(canal, 'Já existe uma limpeza sua em andamento neste canal. Espere ela terminar.');
      return;
    }
    const limpeza = executarLimpeza(mensagem, comando);
    limpezasEmAndamento.set(chave, limpeza);
    try { await limpeza; }
    finally { limpezasEmAndamento.delete(chave); }
  }

  return Object.assign(aoReceberMensagem, {
    // Para de apagar e espera o registro de limpeza parcial sair.
    async encerrar() {
      encerrando = true;
      await Promise.allSettled(limpezasEmAndamento.values());
    },
  });
}
