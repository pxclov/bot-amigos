import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import { mensagemComIcone } from './icones.js';
import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, escapeMarkdown } from 'discord.js';

const TIPOS = [ChannelType.GuildText, ChannelType.GuildVoice, ChannelType.GuildCategory];

export function criarComandosBackup() {
  return [new SlashCommandBuilder().setName('backupgeral').setDescription('Guardar uma categoria e seus canais de texto e voz')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(opcao => opcao.setName('categoria_id').setDescription('ID da categoria do servidor').setRequired(true).setMinLength(17).setMaxLength(20)),
  new SlashCommandBuilder().setName('backup').setDescription('Escolher canais para guardar ou listar os backups')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(opcao => opcao.setName('canal').setDescription('Canal para guardar ou deixar de guardar').addChannelTypes(...TIPOS))
    .addBooleanOption(opcao => opcao.setName('guardar').setDescription('Sim: salvar e acompanhar. Não: apagar o backup.'))
    .addStringOption(opcao => opcao.setName('id').setDescription('ID de um canal apagado para remover seu backup'))
    .addIntegerOption(opcao => opcao.setName('pagina').setDescription('Página da lista').setMinValue(1)),
  new SlashCommandBuilder().setName('recuperar').setDescription('Listar canais apagados com backup ou recriar pelo ID')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(opcao => opcao.setName('id').setDescription('ID original mostrado na lista para recriar o canal'))
    .addIntegerOption(opcao => opcao.setName('pagina').setDescription('Página da lista').setMinValue(1))];
}

export function criarDadosBackup({ caminho } = {}) {
  let registros = {};
  if (caminho) {
    try {
      registros = JSON.parse(readFileSync(caminho, 'utf8'));
      if (!registros || typeof registros !== 'object' || Array.isArray(registros)) throw new Error('Formato inválido');
      for (const [id, registro] of Object.entries(registros)) {
        if (registro.id !== id || !registro.idServidor || !TIPOS.includes(registro.tipo)
          || typeof registro.nome !== 'string' || !Array.isArray(registro.permissoes)) throw new Error('Backup inválido');
      }
    } catch (erro) { if (erro.code !== 'ENOENT') throw new Error(`Falha ao carregar backups: ${erro.message}`); }
  }
  function gravar(proximos) {
    if (caminho) {
      mkdirSync(dirname(caminho), { recursive: true });
      writeFileSync(`${caminho}.tmp`, JSON.stringify(proximos, null, 2));
      renameSync(`${caminho}.tmp`, caminho);
    }
    registros = proximos;
  }
  return {
    listar: () => structuredClone(Object.values(registros)),
    obter: id => registros[id] ? structuredClone(registros[id]) : null,
    salvar: registro => gravar({ ...registros, [registro.id]: structuredClone(registro) }),
    salvarVarios(novos) { gravar({ ...registros, ...Object.fromEntries(novos.map(registro => [registro.id, structuredClone(registro)])) }); },
    remover(id) { const proximos = { ...registros }; delete proximos[id]; gravar(proximos); },
  };
}

export function copiarCanal(canal) {
  return { id: canal.id, idServidor: canal.guildId, nome: canal.name, tipo: canal.type,
    categoria: canal.parentId ?? null, posicao: canal.rawPosition ?? 0,
    topico: canal.topic ?? null, nsfw: canal.nsfw ?? false, intervalo: canal.rateLimitPerUser ?? 0,
    bitrate: canal.bitrate, limiteUsuarios: canal.userLimit, regiao: canal.rtcRegion,
    qualidadeVideo: canal.videoQualityMode,
    permissoes: [...canal.permissionOverwrites.cache.values()].map(regra => ({ id: regra.id, type: regra.type,
      allow: regra.allow.bitfield.toString(), deny: regra.deny.bitfield.toString() })),
    salvoEm: Date.now(), pendente: false, restauradoId: null };
}

export function criarBackup({ dados, configuracao, registrarErro, mensagens, enviarLog = async () => {} }) {
  const ocupados = new Set();
  function atualizar(canal) {
    if (canal.guildId !== configuracao.idServidor || !TIPOS.includes(canal.type)) return;
    const salvo = dados.obter(canal.id);
    if (salvo && !salvo.pendente && !salvo.restauradoId) dados.salvar(copiarCanal(canal));
  }
  return {
    atualizar,
    async preparar(cliente) {
      const servidor = await cliente.guilds.fetch(configuracao.idServidor);
      if (!configuracao.usarPrefixo) for (const comando of criarComandosBackup()) await servidor.commands.create(comando.toJSON());
      const canais = await servidor.channels.fetch();
      for (const canal of canais.values()) if (canal) {
        atualizar(canal);
        if (dados.obter(canal.id)) mensagens?.capturar(canal).catch(erro => registrarErro(`Falha no histórico do canal ${canal.id}`, erro));
      }
    },
    async aoInteragir(interacao) {
      if (!interacao.isChatInputCommand() || !['backup', 'backupgeral', 'recuperar'].includes(interacao.commandName)) return false;
      const responder = (content, tipo = 'aviso') => interacao.editReply({ content: mensagemComIcone(content, tipo), allowedMentions: { parse: [] } });
      async function registrarAcao(titulo, alvo) {
        try { await enviarLog({ title: titulo, color: 0x5865f2,
          responsavel: { id: interacao.user.id, user: interacao.user },
          fields: [{ name: 'Canal / categoria', value: String(alvo) }] }, 'backup'); }
        catch (erro) { registrarErro('Falha no log de backup', erro); }
      }
      let chave;
      try {
        if (!interacao.guild || interacao.guildId !== configuracao.idServidor) {
          await interacao.reply({ content: 'Use este comando no servidor configurado.', flags: MessageFlags.Ephemeral }); return true;
        }
        await interacao.deferReply({ flags: MessageFlags.Ephemeral });
        const servidor = interacao.guild;
        await servidor.roles.fetch();
        const autor = await servidor.members.fetch({ user: interacao.user.id, force: true });
        if (!autor.permissions.has(PermissionFlagsBits.Administrator)) { await responder('Somente administradores podem gerenciar backups.'); return true; }
        const id = interacao.options.getString('id');
        const canais = await servidor.channels.fetch();
        if (interacao.commandName === 'backupgeral') {
          const idCategoria = interacao.options.getString('categoria_id', true).trim();
          const categoria = canais.get(idCategoria);
          if (!/^\d{17,20}$/.test(idCategoria) || !categoria || categoria.guildId !== servidor.id || categoria.type !== ChannelType.GuildCategory) {
            await responder('Informe o ID de uma categoria existente neste servidor.'); return true;
          }
          if (ocupados.has(idCategoria) || mensagens?.ocupado(idCategoria) || dados.obter(idCategoria)?.pendente) {
            await responder('A categoria tem uma recuperação em andamento ou pendente. Resolva isso antes de iniciar o backup geral.'); return true;
          }
          const bot = await servidor.members.fetchMe({ force: true });
          if (!categoria.permissionsFor(bot)?.has(PermissionFlagsBits.ViewChannel)) {
            await responder('O bot precisa de Ver Canal na categoria.'); return true;
          }
          const selecionados = [], ignorados = [];
          for (const canal of canais.values()) {
            if (!canal || canal.parentId !== idCategoria || canal.guildId !== servidor.id) continue;
            let motivo;
            if (![ChannelType.GuildText, ChannelType.GuildVoice].includes(canal.type)) motivo = 'tipo não suportado';
            else if (ocupados.has(canal.id) || mensagens?.ocupado(canal.id) || dados.obter(canal.id)?.pendente) motivo = 'recuperação pendente';
            else if (!canal.permissionsFor(bot)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) motivo = 'sem acesso ao histórico';
            if (motivo) ignorados.push(`${canal.id}: ${motivo}`);
            else selecionados.push(canal);
          }
          dados.salvarVarios([copiarCanal(categoria), ...selecionados.map(copiarCanal)]);
          await registrarAcao("Backup de categoria ativado (histórico em andamento)", idCategoria);
          const detalhes = ignorados.length ? `\nNão incluídos (${ignorados.length}):\n${ignorados.slice(0, 15).join('\n')}${ignorados.length > 15 ? '\nOutros canais também não foram incluídos; confira as permissões e os tipos.' : ''}` : '';
          await responder(`Backup da categoria <#${idCategoria}> ativado, com **${selecionados.length} canais**. O histórico e os anexos serão copiados em segundo plano. Consulte r!backup para acompanhar.${detalhes}\nCanais criados ou movidos para a categoria depois precisam de uma nova execução do comando.`, 'backup');
          // Copia um canal de cada vez para não baixar dezenas de históricos simultaneamente.
          if (mensagens) void (async () => {
            for (const canal of selecionados) {
              try { await mensagens.capturar(canal); }
              catch (erro) { registrarErro(`Falha no histórico do canal ${canal.id}`, erro); }
            }
          })();
          return true;
        }
        if (interacao.commandName === 'backup') {
          const escolhido = interacao.options.getChannel('canal');
          const guardar = interacao.options.getBoolean('guardar');
          if (escolhido || id) {
            if (escolhido && id) { await responder('Informe canal ou id, não os dois.'); return true; }
            const alvo = escolhido?.id ?? id;
            if (ocupados.has(alvo) || mensagens?.ocupado(alvo)) { await responder('Esse canal está sendo recuperado. Aguarde.'); return true; }
            if (guardar === false) {
              const salvo = dados.obter(alvo);
              if (!salvo || salvo.idServidor !== servidor.id) { await responder('Esse canal não tem backup.'); return true; }
              if (salvo.pendente) { await responder('Há uma recuperação pendente. Confira o servidor e o arquivo de backup antes de remover o registro.'); return true; }
              dados.remover(alvo); await mensagens?.remover(alvo); await registrarAcao("Backup removido", alvo); await responder('Backup e arquivos removidos. Esse canal não será mais guardado.', 'limpeza'); return true;
            }
            if (dados.obter(alvo)?.pendente) { await responder('Esse backup tem recuperação pendente e precisa ser revisado.'); return true; }
            const canal = canais.get(alvo);
            if (!canal || !TIPOS.includes(canal.type)) { await responder('Escolha um canal de texto, voz ou categoria existente. Para apagar um backup antigo, use guardar:false.'); return true; }
            if (mensagens && canal.isTextBased?.()) {
              const bot = await servidor.members.fetchMe();
              if (!canal.permissionsFor(bot)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) {
                await responder('O bot precisa de Ver Canal e Ler Histórico de Mensagens para guardar este canal.'); return true;
              }
            }
            dados.salvar(copiarCanal(canal));
            await registrarAcao("Backup ativado (histórico em andamento)", canal.id);
            await responder(`Backup de <#${canal.id}> ativado. O texto e os anexos serão guardados. A cópia do histórico acessível está em andamento; consulte r!backup para ver o progresso.`, 'backup');
            mensagens?.capturar(canal).catch(erro => registrarErro(`Falha no histórico do canal ${canal.id}`, erro));
            return true;
          }
          if (guardar !== null) { await responder('Escolha o canal ou informe o ID do backup.'); return true; }
        }
        async function republicar(origem, destino) {
          if (!mensagens) return;
          await responder(`Canal disponível: <#${destino.id}>. Republicação das mensagens iniciada em segundo plano. Elas serão enviadas pelo bot com autor e data indicados.`, 'recuperar');
          mensagens.restaurar(origem, destino, interacao.attachmentSizeLimit).then(async resultado => {
            await registrarAcao("Republicação do histórico concluída", `${destino.id}: ${resultado.mensagens} mensagens; ${resultado.falhas} anexos com falha`);
            await responder(`Recuperação concluída em <#${destino.id}>: ${resultado.mensagens} mensagens arquivadas processadas; ${resultado.falhas} anexos não puderam ser reenviados. Atualize as configurações que usam o ID antigo.`, 'recuperar');
          }).catch(erro => registrarErro(`Falha ao republicar histórico ${origem}; use r!recuperar id:${origem} para retomar após conferir o erro`, erro));
        }
        const existente = id && dados.obter(id);
        if (interacao.commandName === 'recuperar' && existente?.idServidor === servidor.id && existente.restauradoId && mensagens) {
          const destino = canais.get(existente.restauradoId);
          if (!destino) { await responder('O canal recuperado também foi apagado. Use o backup do novo ID para recuperá-lo.'); return true; }
          await republicar(id, destino); return true;
        }
        const registros = dados.listar().filter(registro => registro.idServidor === servidor.id);
        const apagados = registros.filter(registro => !canais.has(registro.id) && !registro.restauradoId);
        if (interacao.commandName === 'recuperar' && id) {
          const salvo = apagados.find(registro => registro.id === id);
          if (!salvo) { await responder('Não há backup recuperável de um canal apagado com esse ID.'); return true; }
          if (ocupados.has(id) || salvo.pendente) { await responder('Recuperação já iniciada. Confira se o canal foi criado; uma tentativa interrompida exige revisão para evitar duplicatas.'); return true; }
          ocupados.add(id); chave = id;
          const bot = await servidor.members.fetchMe({ force: true });
          if (!bot.permissions.has([PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles])) {
            await responder('O bot precisa de Gerenciar Canais e Gerenciar Cargos para restaurar as permissões.'); return true;
          }
          const cargos = await servidor.roles.fetch();
          if (salvo.permissoes.some(regra => regra.type === 0 && !cargos.has(regra.id))) {
            await responder('Um cargo usado nas permissões foi excluído. A recuperação foi bloqueada para não alterar o acesso ao canal.'); return true;
          }
          let categoria;
          let idCategoria = salvo.categoria;
          const visitados = new Set();
          while (idCategoria && !visitados.has(idCategoria)) {
            visitados.add(idCategoria);
            categoria = canais.get(idCategoria);
            if (categoria) break;
            const registroCategoria = dados.obter(idCategoria);
            if (registroCategoria?.idServidor !== servidor.id || registroCategoria.tipo !== ChannelType.GuildCategory) break;
            idCategoria = registroCategoria.restauradoId;
          }
          if (salvo.categoria && (!categoria || categoria.type !== ChannelType.GuildCategory)) {
            await responder('Recupere a categoria original primeiro. Se ela não tiver backup, será necessário revisar a estrutura manualmente.'); return true;
          }
          dados.salvar({ ...salvo, pendente: true });
          let novo;
          try {
            novo = await servidor.channels.create({ name: salvo.nome, type: salvo.tipo, parent: categoria?.id ?? null,
              position: salvo.posicao, permissionOverwrites: salvo.permissoes.map(regra => ({ ...regra, allow: BigInt(regra.allow), deny: BigInt(regra.deny) })),
              ...(salvo.tipo === ChannelType.GuildText ? { topic: salvo.topico, nsfw: salvo.nsfw, rateLimitPerUser: salvo.intervalo } : {}),
              ...(salvo.tipo === ChannelType.GuildVoice ? { bitrate: salvo.bitrate, userLimit: salvo.limiteUsuarios, rtcRegion: salvo.regiao, videoQualityMode: salvo.qualidadeVideo } : {}),
              reason: `Recuperação do backup ${id} por ${autor.id}` });
          } catch (erro) {
            // Resposta 4xx confirma rejeição; timeout/5xx pode ter criado o canal e exige revisão.
            if (erro.status >= 400 && erro.status < 500) dados.salvar({ ...salvo, pendente: false });
            throw erro;
          }
          dados.salvar({ ...salvo, pendente: false, restauradoId: novo.id });
          dados.salvar(copiarCanal(novo));
          await registrarAcao("Canal recuperado do backup", `${id} → ${novo.id}`);
          if (mensagens) await republicar(id, novo);
          else await responder(`Canal recriado: <#${novo.id}>. Novo ID: ${novo.id}. Atualize referências ao ID antigo na configuração dos bots.`, 'recuperar');
          return true;
        }
        const lista = interacao.commandName === 'recuperar' ? apagados : registros;
        const paginas = Math.max(1, Math.ceil(lista.length / 10));
        const pagina = Math.min(interacao.options.getInteger('pagina') ?? 1, paginas);
        const linhas = lista.slice((pagina - 1) * 10, pagina * 10).map(registro =>
          `• ${escapeMarkdown(registro.nome).slice(0, 50)} — \`${registro.id}\` — ${registro.restauradoId ? 'já recuperado' : registro.pendente ? 'revisão pendente' : canais.has(registro.id) ? 'guardado' : 'apagado'}`);
        if (mensagens) {
          const paginaRegistros = lista.slice((pagina - 1) * 10, pagina * 10);
          for (let indice = 0; indice < paginaRegistros.length; indice++) {
            const resumo = await mensagens.resumo(paginaRegistros[indice].id);
            linhas[indice] += ` | ${resumo.mensagens} msgs, ${resumo.arquivos} arquivos, ${resumo.falhas} falhas${resumo.capturando ? ' (copiando)' : resumo.erroHistorico ? ' (histórico incompleto)' : ''}`;
          }
        }
        await responder(linhas.length ? `**Backups — página ${pagina}/${paginas}**\n${linhas.join('\n')}\n\nUse r!recuperar id:ID para recriar um canal apagado. Use pagina para ver outras páginas.`
          : 'Nenhum canal nesta lista. Ative backups antes da exclusão usando r!backup canal:#canal guardar:true.', interacao.commandName === 'recuperar' ? 'recuperar' : 'backup');
      } catch (erro) {
        registrarErro('Falha nos backups de canais', erro);
        try { await responder('Não consegui concluir a operação. Confira os logs do bot; se houve uma tentativa de recuperação, verifique se o canal já foi criado antes de repetir.'); }
        catch (falha) { registrarErro('Falha ao responder sobre backups', falha); }
      } finally { if (chave) ocupados.delete(chave); }
      return true;
    },
  };
}
