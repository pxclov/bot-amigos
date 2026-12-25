import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { mensagemComIcone } from './icones.js';
import { COMO_RESOLVER, listarNoDiscord } from './privacidade.js';

// Mute e limpeza ficam de fora: só funcionam com um canal informado no ambiente.
const CANAIS_LOGS = {
  entrada: '・entrada', saida: '・saida', entradaCall: '・entrada-call', saidaCall: '・saida-call',
  moderacao: '・bans', convite: '・convite',
};
const NOME_INSTAGRAM = 'insta';
const NOMES_SO_POR_ID = { voz: 'mute', limpeza: 'limpeza', status: 'status', nuke: 'nuke', backup: 'backup', mensagens: 'mensagens' };
const PERMISSOES_LOG = ['ViewChannel', 'SendMessages', 'EmbedLinks'];
const PERMISSOES_MENSAGENS = [...PERMISSOES_LOG, 'AttachFiles'];
const PERMISSOES_INSTAGRAM = [...PERMISSOES_LOG, 'AttachFiles', 'ReadMessageHistory'];
const TODAS_CATEGORIAS = [...Object.keys(CANAIS_LOGS), 'instagram'];

// O tópico reconhece o canal criado pelo bot mesmo depois de renomeado ou após reiniciar.
const topicoDe = categoria => `Canal do bot [${categoria}]. Não apague este texto: o bot usa para encontrar o canal.`;

export function criarGestorCanais({ configuracao, estadoLogs, registrarErro, ligarInstagram = async () => {} }) {
  // A validação da inicialização limpa os IDs com problema; os originais evitam criar duplicatas.
  const originais = { ...configuracao.idsCanaisLogs, instagram: configuracao.idCanalInstagram };
  const { idCargoInstagram, logsAtivos, instagramAtivo } = configuracao;
  let emAndamento = false;

  const ativa = categoria => categoria === 'instagram' ? instagramAtivo && Boolean(idCargoInstagram) : logsAtivos;
  const nomeDe = categoria => CANAIS_LOGS[categoria] ?? NOMES_SO_POR_ID[categoria] ?? NOME_INSTAGRAM;
  const idAtual = categoria => categoria === 'instagram' ? configuracao.idCanalInstagram : configuracao.idsCanaisLogs[categoria];

  function usar(categoria, canal) {
    if (categoria !== 'instagram') { configuracao.idsCanaisLogs[categoria] = canal.id; return; }
    configuracao.idCanalInstagram = canal.id;
    configuracao.idCargoInstagram = idCargoInstagram;
  }

  async function listarCanais(servidor) {
    const canais = await servidor.channels.fetch();
    return [...canais.values()].filter(canal => canal?.type === ChannelType.GuildText);
  }

  function localizar(canais, categoria) {
    return canais.find(canal => canal.id === idAtual(categoria))
      ?? canais.find(canal => canal.id === originais[categoria])
      ?? canais.find(canal => canal.topic?.startsWith(`Canal do bot [${categoria}]`))
      ?? canais.find(canal => canal.name === nomeDe(categoria));
  }

  function temPermissoes(canal, membroBot, categoria) {
    const nomes = { instagram: PERMISSOES_INSTAGRAM, mensagens: PERMISSOES_MENSAGENS }[categoria] ?? PERMISSOES_LOG;
    return Boolean(canal.permissionsFor(membroBot)?.has(nomes.map(nome => PermissionFlagsBits[nome])));
  }

  function criar(servidor, membroBot, categoria, idCategoriaPai) {
    const log = categoria !== 'instagram';
    return servidor.channels.create({
      name: nomeDe(categoria), type: ChannelType.GuildText, topic: topicoDe(categoria),
      reason: 'r!canais: canal usado pelo bot',
      ...(log ? {
        parent: idCategoriaPai,
        // Logs nascem privados: além do bot, só administradores veem.
        permissionOverwrites: [
          { id: servidor.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: membroBot.id, allow: PERMISSOES_LOG.map(nome => PermissionFlagsBits[nome]) },
        ],
      } : {}),
    });
  }

  return {
    // Na inicialização apenas encontra canais existentes; criar depende de r!canais.
    async reaproveitar(servidor, membroBot) {
      const pendentes = TODAS_CATEGORIAS.filter(categoria => ativa(categoria) && !idAtual(categoria));
      if (!pendentes.length) return [];
      const canais = await listarCanais(servidor);
      const cargoExiste = !pendentes.includes('instagram') || Boolean(await servidor.roles.fetch(idCargoInstagram));
      const semCanal = [];
      for (const categoria of pendentes) {
        const canal = localizar(canais, categoria);
        if (!canal || !temPermissoes(canal, membroBot, categoria) || (categoria === 'instagram' && !cargoExiste)) {
          semCanal.push(nomeDe(categoria)); continue;
        }
        usar(categoria, canal);
      }
      // Os destinos novos usam os dados que a inicialização acabou de carregar.
      await estadoLogs.validarPendentes();
      return semCanal;
    },

    async aoExecutar(interacao) {
      if (interacao.guildId !== configuracao.idServidor || !interacao.guild) return;
      const responder = conteudo => interacao.editReply({ content: mensagemComIcone(conteudo, 'aviso') });
      let adquirido = false;
      try {
        await interacao.deferReply();
        const servidor = interacao.guild;
        await servidor.roles.fetch();
        const autor = await servidor.members.fetch({ user: interacao.user.id, force: true });
        if (!autor.permissions.has(PermissionFlagsBits.Administrator)) {
          await responder('Somente administradores podem usar r!canais.'); return;
        }
        if (emAndamento) { await responder('Já existe uma criação de canais em andamento.'); return; }
        emAndamento = true;
        adquirido = true;
        const categorias = TODAS_CATEGORIAS.filter(ativa);
        if (!categorias.length) {
          await responder('Logs e Instagram estão desligados. Use ATIVAR_LOGS=true ou ATIVAR_INSTAGRAM=true e reinicie o bot.'); return;
        }
        const membroBot = await servidor.members.fetchMe({ force: true });
        const canais = await listarCanais(servidor);
        const idCategoriaPai = Object.keys(CANAIS_LOGS).map(categoria => localizar(canais, categoria)?.parentId).find(Boolean) ?? null;
        const resultado = { criados: [], existentes: [], semPermissao: [], expostos: [], falhas: [] };
        const paraConferir = [];
        // Mute, limpeza, mensagens e status só existem por ID: são conferidos aqui, nunca procurados pelo nome nem criados.
        const soPorId = Object.keys(NOMES_SO_POR_ID).filter(categoria => canais.some(canal => canal.id === originais[categoria]));
        for (const categoria of [...categorias, ...soPorId]) {
          try {
            if (categoria === 'instagram' && !await servidor.roles.fetch(idCargoInstagram)) {
              throw new Error(`ID_CARGO_INSTAGRAM=${idCargoInstagram}: cargo não encontrado.`);
            }
            const existente = soPorId.includes(categoria) ? canais.find(canal => canal.id === originais[categoria]) : localizar(canais, categoria);
            if (existente && !temPermissoes(existente, membroBot, categoria)) {
              resultado.semPermissao.push(`<#${existente.id}>`); continue;
            }
            if (!existente && !membroBot.permissions.has(PermissionFlagsBits.ManageChannels)) {
              throw new Error('o bot precisa de Gerenciar Canais.');
            }
            const canal = existente ?? await criar(servidor, membroBot, categoria, idCategoriaPai);
            if (!existente) resultado.criados.push(`<#${canal.id}>`); // Antes de ligar: uma falha posterior não esconde o canal criado.
            else if (categoria === 'instagram') resultado.existentes.push(`<#${canal.id}>`);
            if (categoria !== 'instagram') paraConferir.push({ categoria, canal, existente });
            const mudou = idAtual(categoria) !== canal.id;
            usar(categoria, canal);
            if (mudou && categoria === 'instagram') await ligarInstagram();
          } catch (erro) {
            registrarErro(`Falha ao preparar o canal ${nomeDe(categoria)}`, erro);
            resultado.falhas.push(nomeDe(categoria));
          }
        }
        // Uma única conferência para todos os destinos; nada sai para um canal que não passar.
        if (paraConferir.length) await estadoLogs.validarTudo();
        for (const { categoria, canal, existente } of paraConferir) {
          const { estado, quem } = estadoLogs.situacao(canal.id);
          if (quem?.length) resultado.expostos.push(`<#${canal.id}> (${nomeDe(categoria)}), visível para ${listarNoDiscord(quem)}`);
          else if (estado !== 'seguro') resultado.falhas.push(nomeDe(categoria));
          else if (existente) resultado.existentes.push(`<#${canal.id}>`);
        }
        await responder([
          resultado.criados.length ? `Canais criados: ${resultado.criados.join(', ')}.` : 'Nenhum canal novo foi criado.',
          resultado.existentes.length ? `Já existiam e estão em uso: ${resultado.existentes.join(', ')}.` : '',
          resultado.semPermissao.length ? `Existem, mas faltam permissões para o bot: ${resultado.semPermissao.join(', ')}.` : '',
          resultado.expostos.length ? `Bloqueados, porque pessoas comuns conseguem ver. Nenhum log vai para eles:\n${resultado.expostos.map(item => `- ${item}`).join('\n')}\n${COMO_RESOLVER}` : '',
          resultado.falhas.length ? `Não consegui preparar: ${resultado.falhas.join(', ')}. O motivo está nos logs da hospedagem.` : '',
        ].filter(Boolean).join('\n'));
      } catch (erro) {
        registrarErro('Falha em r!canais', erro);
        try { await responder('Não consegui concluir. Confira as permissões do bot e tente novamente.'); }
        catch (falha) { registrarErro('Falha ao responder a r!canais', falha); }
      } finally { if (adquirido) emAndamento = false; }
    },
  };
}
