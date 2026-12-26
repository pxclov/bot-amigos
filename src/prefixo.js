import { MessageFlags } from 'discord.js';
import { criarComandoBan } from './ban.js';
import { criarComandoFalar } from './falar.js';
import { criarComandoMatch } from './match.js';
import { criarComandosBackup } from './backup.js';
import { criarComandoInstagram } from './instagram-comando.js';

export const PREFIXO = 'r!';
const MEGA = 1024 * 1024;
// Limite de anexo do bot conforme o nível de impulso do servidor.
const LIMITES_UPLOAD = { 2: 50 * MEGA, 3: 100 * MEGA };
const COMANDOS = [criarComandoBan(), criarComandoFalar(), criarComandoMatch(),
  ...criarComandosBackup(), criarComandoInstagram()].map(comando => comando.toJSON());
// Comandos com barra removidos do Discord ao iniciar; saldo e cargo são de um recurso que não existe mais.
const NOMES = new Set([...COMANDOS.map(comando => comando.name), 'nuke', 'canais', 'saldo', 'cargo']);
const AJUDA = '**reffgirls — comandos**\n'
  + '`r!ban @pessoa motivo` · `r!match @pessoa` · `r!nuke` (apaga o histórico na hora) · `r!canais` (administradores)\n'
  + '`r!backup #canal true` · `r!backup #canal false` · `r!backup pagina:2`\n'
  + '`r!backupgeral ID_DA_CATEGORIA` · `r!recuperar` · `r!recuperar ID_DO_BACKUP`\n'
  + '`r!ig` abre o painel para postar no insta (quando configurado)\n'
  + '`r!falar #canal texto` (contas autorizadas) · `r!cl` · `r!tomalerda` · `r!eliefi`';

const USOS = {
  ban: '`r!ban @pessoa motivo`', match: '`r!match @pessoa`', nuke: '`r!nuke`', canais: '`r!canais`',
  ig: '`r!ig`',
  falar: '`r!falar #canal texto`', backup: '`r!backup #canal true`', backupgeral: '`r!backupgeral ID_DA_CATEGORIA`',
  recuperar: '`r!recuperar ID_DO_BACKUP`',
};

// Como cada opção aparece para quem errou o comando; as demais usam o próprio nome.
const ROTULOS = { usuario: 'a pessoa', canal: 'o canal', mensagem: 'o texto', categoria_id: 'o ID da categoria' };
const rotulo = ({ name }) => ROTULOS[name] ?? name;

// Erros de quem digitou o comando: a mensagem pode ser mostrada no chat.
class ErroArgumento extends Error {}

async function buscarOuAvisar(busca, codigos, aviso) {
  try { return await busca(); }
  catch (erro) {
    if (codigos.includes(erro.code)) throw new ErroArgumento(aviso);
    throw erro;
  }
}

// Os esquemas existentes continuam validando os argumentos; não são publicados como slash commands.
export async function interpretarArgumentos(esquema, texto, mensagem) {
  const opcoes = esquema.options ?? [];
  const textuais = opcoes.filter(opcao => opcao.type !== 11);
  const partes = [...texto.matchAll(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g)];
  const valores = new Map();
  const desaspas = valor => valor.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b);
  let proxima = 0;
  for (let indice = 0; indice < partes.length; indice++) {
    const parte = desaspas(partes[indice][0]);
    const nomeado = /^([a-z_][a-z_0-9]*)[:=](.*)$/i.exec(parte);
    let opcao;
    let valor;
    if (nomeado && textuais.some(item => item.name === nomeado[1])) {
      opcao = textuais.find(item => item.name === nomeado[1]);
      valor = nomeado[2];
    } else {
      while (valores.has(textuais[proxima]?.name)) proxima++;
      opcao = textuais[proxima++];
      if (!opcao) throw new ErroArgumento(textuais.length ? 'Há argumentos demais.' : 'Este comando não leva nada depois do nome.');
      valor = parte;
    }
    if (valores.has(opcao.name)) throw new ErroArgumento(`Opção repetida: ${opcao.name}.`);
    if (opcao.type === 3 && opcao === textuais.at(-1)) {
      // Legendas, motivos e mensagens mantêm espaços e quebras de linha.
      const resto = texto.slice(partes[indice].index + partes[indice][0].length);
      valor += resto;
      indice = partes.length;
    }
    valores.set(opcao.name, valor);
  }
  let anexo = 0;
  const anexos = [...(mensagem.attachments?.values() ?? [])];
  if (esquema.name === 'ig' && anexos.length > 10) throw new ErroArgumento('Envie até 10 anexos.');
  for (const opcao of opcoes) {
    let valor = opcao.type === 11 ? anexos[anexo++] : valores.get(opcao.name);
    if (valor == null || valor === '') {
      if (opcao.required) throw new ErroArgumento(`Falta informar ${rotulo(opcao)}.`);
      valores.delete(opcao.name);
      continue;
    }
    if ([6, 7].includes(opcao.type)) {
      const id = /^(?:<@!?(\d{17,20})>|<#(\d{17,20})>|(\d{17,20}))$/.exec(valor);
      if (!id || (opcao.type === 6 && id[2]) || (opcao.type === 7 && id[1])) throw new ErroArgumento(`Não reconheci ${rotulo(opcao)}. Use uma menção ou um ID.`);
      const identificador = id[1] ?? id[2] ?? id[3];
      valor = opcao.type === 6 ? await buscarOuAvisar(() => mensagem.client.users.fetch(identificador), [10013], 'Não encontrei essa pessoa no Discord.')
        : await buscarOuAvisar(() => mensagem.guild.channels.fetch(identificador), [10003, 50001], 'Não encontrei esse canal, ou o bot não tem acesso a ele.');
      if (!valor || (opcao.channel_types && !opcao.channel_types.includes(valor.type))) throw new ErroArgumento('Esse tipo de canal não serve para este comando.');
    } else if (opcao.type === 5) {
      if (!['true', 'false', 'sim', 'nao', 'não'].includes(valor.toLowerCase())) throw new ErroArgumento(`${opcao.name}: use true ou false.`);
      valor = ['true', 'sim'].includes(valor.toLowerCase());
    } else if (opcao.type === 4) {
      if (!/^\d+$/.test(valor) || !Number.isSafeInteger(Number(valor))) throw new ErroArgumento(`${opcao.name} deve ser um inteiro.`);
      valor = Number(valor);
      if (valor < (opcao.min_value ?? -Infinity) || valor > (opcao.max_value ?? Infinity)) throw new ErroArgumento(`${opcao.name} fora do intervalo permitido.`);
    } else if (opcao.type === 3 && (valor.length < (opcao.min_length ?? 0) || valor.length > (opcao.max_length ?? 6000))) {
      throw new ErroArgumento(`O tamanho não serve para ${rotulo(opcao)}.`);
    }
    valores.set(opcao.name, valor);
  }
  const obter = (nome, obrigatorio = false) => {
    const valor = valores.get(nome) ?? null;
    if (obrigatorio && valor === null) throw new ErroArgumento(`Falta ${nome}.`);
    return valor;
  };
  return Object.fromEntries(['getUser', 'getChannel', 'getString', 'getBoolean', 'getInteger', 'getAttachment'].map(nome => [nome, obter]));
}

const paraEditar = dados => {
  const { flags, ...resto } = typeof dados === 'string' ? { content: dados } : dados;
  return { ...resto, allowedMentions: { parse: [], repliedUser: false } };
};
// Se o comando já tiver sido apagado, a resposta sai mesmo assim, sem o vínculo.
const responderAoComando = (mensagem, dados) => mensagem.reply({ ...paraEditar(dados), failIfNotExists: false });

// r!ig com a mídia na mesma mensagem confirma por DM; com a DM fechada, no chat, pois a postagem já é pública.
async function confirmarInstagram(mensagem, dados) {
  if (!(Number(dados.flags ?? 0) & MessageFlags.Ephemeral)) return mensagem.channel.send(paraEditar(dados));
  try { return await mensagem.author.send(paraEditar(dados)); }
  catch (erro) {
    if (erro.code !== 50007) throw erro;
    return mensagem.channel.send(paraEditar(dados));
  }
}

// Dá à mensagem do comando o mesmo formato de interação que os comandos já usam.
export function criarRespostaMensagem(mensagem, comando, opcoes) {
  let resposta;
  const enviar = dados => {
    if (comando === 'ig') return confirmarInstagram(mensagem, dados);
    if (comando === 'match') return mensagem.channel.send(paraEditar(dados));
    return responderAoComando(mensagem, dados);
  };
  return {
    id: mensagem.id, client: mensagem.client, guild: mensagem.guild, guildId: mensagem.guildId,
    channel: mensagem.channel, channelId: mensagem.channelId, user: mensagem.author, member: mensagem.member,
    attachmentSizeLimit: LIMITES_UPLOAD[mensagem.guild?.premiumTier] ?? 10 * MEGA,
    mensagemComando: mensagem, commandName: comando, options: opcoes, deferred: false, replied: false,
    isChatInputCommand: () => true, isButton: () => false,
    async deferReply(dados = {}) {
      resposta = await enviar({ content: 'Processando…', flags: dados.flags });
      this.deferred = true;
    },
    async reply(dados) {
      resposta = await enviar(dados);
      this.replied = true;
      return resposta;
    },
    async editReply(dados) {
      try { await resposta.edit(paraEditar(dados)); }
      catch (erro) {
        if (erro.code !== 10008 || comando === 'ig') throw erro;
        // Alguém apagou a resposta: o resultado sai em outra, sem refazer a operação.
        resposta = await enviar(dados);
      }
      this.replied = true;
      return resposta;
    },
    followUp: enviar,
  };
}

export function criarManipuladorPrefixo({ configuracao, executar, registrarErro }) {
  const esquemas = new Map([...COMANDOS, { name: 'nuke' }, { name: 'canais' }].map(item => [item.name, item]));
  return async mensagem => {
    if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
    const correspondencia = /^r!([^\s]+)(?:\s+([\s\S]*))?$/i.exec(mensagem.content.trim());
    if (!correspondencia) return;
    const nome = correspondencia[1].toLowerCase();
    if (['cl', 'tomalerda', 'eliefi'].includes(nome)) return; // O manipulador de limpeza já atende esses comandos.
    let interacao;
    try {
      if (['ajuda', 'help'].includes(nome)) { await responderAoComando(mensagem, { content: AJUDA }); return; }
      const esquema = esquemas.get(nome);
      if (!esquema) { await responderAoComando(mensagem, { content: 'Comando desconhecido. Use r!ajuda.' }); return; }
      interacao = criarRespostaMensagem(mensagem, nome, await interpretarArgumentos(esquema, correspondencia[2] ?? '', mensagem));
      await executar(interacao);
    } catch (erro) {
      registrarErro(`Falha em r!${nome}`, erro);
      const content = erro instanceof ErroArgumento
        ? `${erro.message}${USOS[nome] ? `\nUse assim: ${USOS[nome]}.` : ' Use r!ajuda.'}`
        : `Não consegui concluir o r!${nome}. Tente de novo ou avise quem cuida do bot.`;
      if (interacao?.deferred) await interacao.editReply({ content });
      else await responderAoComando(mensagem, { content });
    }
  };
}

export async function removerComandosBarra(cliente, configuracao) {
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  // Preserva comandos de outros recursos; remove somente os nomes migrados deste bot.
  for (const gerenciador of [servidor.commands, cliente.application.commands]) {
    const comandos = await gerenciador.fetch();
    for (const comando of comandos.values()) if (comando.type === 1 && NOMES.has(comando.name)) await comando.delete();
  }
}
