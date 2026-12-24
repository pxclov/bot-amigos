import { MessageFlags } from 'discord.js';
import { criarComandoBan } from './ban.js';
import { criarComandoFalar } from './falar.js';
import { criarComandoMatch } from './match.js';
import { criarComandosBackup } from './backup.js';
import { criarComandoInstagram } from './instagram-comando.js';
import { criarComandosPrivados } from './comando-privado.js';

export const PREFIXO = 'r!';
// O resultado do match é para todos; o r!ig tem painel próprio. Os demais respondem só a quem clicou.
const SEM_BOTAO = new Set(['match', 'ig']);
const COMANDOS = [criarComandoBan(), criarComandoFalar(), criarComandoMatch(),
  ...criarComandosBackup(), criarComandoInstagram()].map(comando => comando.toJSON());
const NOMES = new Set([...COMANDOS.map(comando => comando.name), 'saldo', 'cargo', 'nuke', 'canais']);
const AJUDA = '**reffgirls — comandos**\n'
  + '`r!ban @pessoa motivo` · `r!match @pessoa` · `r!nuke` · `r!canais` (administradores)\n'
  + '`r!backup #canal true` · `r!backup #canal false` · `r!backup pagina:2`\n'
  + '`r!backupgeral ID_DA_CATEGORIA` · `r!recuperar` · `r!recuperar ID_DO_BACKUP`\n'
  + '`r!ig` abre o painel para postar no insta (quando configurado)\n'
  + '`r!falar #canal texto` (contas autorizadas) · `r!cl` · `r!tomalerda` · `r!eliefi`\n'
  + '`r!ban`, `r!falar` e `r!backupgeral` sozinhos abrem um painel para preencher.\n'
  + 'Clique no botão que aparece: só você vê a resposta.';

const USOS = {
  ban: '`r!ban @pessoa motivo`', match: '`r!match @pessoa`', nuke: '`r!nuke`', canais: '`r!canais`',
  ig: '`r!ig`',
  falar: '`r!falar #canal texto`', backup: '`r!backup #canal true`', backupgeral: '`r!backupgeral ID_DA_CATEGORIA`',
  recuperar: '`r!recuperar ID_DO_BACKUP`', cargo: '`r!cargo nome:Seu nome cor:#E1306C`', saldo: '`r!saldo`',
};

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
      if (opcao.required) throw new ErroArgumento(`Falta informar ${opcao.name}.`);
      valores.delete(opcao.name);
      continue;
    }
    if ([6, 7].includes(opcao.type)) {
      const id = /^(?:<@!?(\d{17,20})>|<#(\d{17,20})>|(\d{17,20}))$/.exec(valor);
      if (!id || (opcao.type === 6 && id[2]) || (opcao.type === 7 && id[1])) throw new ErroArgumento(`Informe uma menção ou ID válido para ${opcao.name}.`);
      const identificador = id[1] ?? id[2] ?? id[3];
      valor = opcao.type === 6 ? await buscarOuAvisar(() => mensagem.client.users.fetch(identificador), [10013], 'Não encontrei essa pessoa no Discord.')
        : await buscarOuAvisar(() => mensagem.guild.channels.fetch(identificador), [10003, 50001], 'Não encontrei esse canal, ou o bot não tem acesso a ele.');
      if (!valor || (opcao.channel_types && !opcao.channel_types.includes(valor.type))) throw new ErroArgumento(`Canal inválido para ${opcao.name}.`);
    } else if (opcao.type === 5) {
      if (!['true', 'false', 'sim', 'nao', 'não'].includes(valor.toLowerCase())) throw new ErroArgumento(`${opcao.name}: use true ou false.`);
      valor = ['true', 'sim'].includes(valor.toLowerCase());
    } else if (opcao.type === 4) {
      if (!/^\d+$/.test(valor) || !Number.isSafeInteger(Number(valor))) throw new ErroArgumento(`${opcao.name} deve ser um inteiro.`);
      valor = Number(valor);
      if (valor < (opcao.min_value ?? -Infinity) || valor > (opcao.max_value ?? Infinity)) throw new ErroArgumento(`${opcao.name} fora do intervalo permitido.`);
    } else if (opcao.type === 3 && (valor.length < (opcao.min_length ?? 0) || valor.length > (opcao.max_length ?? 6000))) {
      throw new ErroArgumento(`Tamanho inválido para ${opcao.name}.`);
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

export function criarRespostaMensagem(mensagem, comando, opcoes) {
  let resposta;
  let privada = false;
  const limpar = dados => {
    const { flags, ...resto } = typeof dados === 'string' ? { content: dados } : dados;
    return { ...resto, allowedMentions: { parse: [] } };
  };
  let avisoDmEnviado = false;
  const enviar = async dados => {
    if (!privada) return mensagem.channel.send(limpar(dados));
    try { return await mensagem.author.send(limpar(dados)); }
    catch (erro) {
      // A postagem do r!ig já é pública; sem DM, a confirmação pode aparecer no chat.
      if (erro.code === 50007 && comando === 'ig') {
        privada = false;
        return mensagem.channel.send(limpar(dados));
      }
      if (erro.code === 50007) erro.avisado = true;
      if (erro.code === 50007 && !avisoDmEnviado) {
        avisoDmEnviado = true;
        await mensagem.channel.send({ content: 'Habilite mensagens diretas deste servidor para receber a resposta privada e tente novamente.', allowedMentions: { parse: [] } });
      }
      throw erro;
    }
  };
  return {
    id: mensagem.id, client: mensagem.client, guild: mensagem.guild, guildId: mensagem.guildId,
    channel: mensagem.channel, channelId: mensagem.channelId, user: mensagem.author, member: mensagem.member,
    mensagemComando: mensagem, commandName: comando, options: opcoes, deferred: false, replied: false,
    isChatInputCommand: () => true, isButton: () => false,
    async deferReply(dados = {}) {
      privada = Boolean(Number(dados.flags ?? 0) & MessageFlags.Ephemeral);
      resposta = await enviar({ content: 'Processando…' });
      this.deferred = true;
    },
    async reply(dados) {
      privada = Boolean(Number(dados.flags ?? 0) & MessageFlags.Ephemeral);
      resposta = await enviar(dados);
      this.replied = true;
      return resposta;
    },
    async editReply(dados) {
      if (!resposta) throw new Error('Não foi possível abrir a resposta. Habilite mensagens diretas do servidor.');
      await resposta.edit(limpar(dados));
      this.replied = true;
      return resposta;
    },
    async followUp(dados) { return enviar(dados); },
  };
}

export function criarManipuladorPrefixo({ configuracao, executar, registrarErro, comandosExtras = [],
  privados = criarComandosPrivados({ registrarErro }) }) {
  const esquemas = new Map([...COMANDOS, ...comandosExtras, { name: 'nuke' }, { name: 'canais' }].map(item => [item.name, item]));
  return async mensagem => {
    if (mensagem.guildId !== configuracao.idServidor || mensagem.author.bot || mensagem.webhookId) return;
    const correspondencia = /^r!([^\s]+)(?:\s+([\s\S]*))?$/i.exec(mensagem.content.trim());
    if (!correspondencia) return;
    const nome = correspondencia[1].toLowerCase();
    if (['cl', 'tomalerda', 'eliefi'].includes(nome)) return; // O manipulador de limpeza já atende esses comandos.
    try {
      if (['ajuda', 'help'].includes(nome)) {
        await privados.abrir({ mensagem, nome: 'ajuda', opcoes: {}, executar: interacao => interacao.reply({ content: AJUDA }) });
        return;
      }
      const esquema = esquemas.get(nome);
      if (!esquema) { await mensagem.channel.send({ content: 'Comando desconhecido. Use r!ajuda.', allowedMentions: { parse: [] } }); return; }
      const texto = correspondencia[2] ?? '';
      const privado = !SEM_BOTAO.has(nome);
      const preencher = privado && !texto && esquema.options?.some(opcao => opcao.required);
      const opcoes = preencher ? null : await interpretarArgumentos(esquema, texto, mensagem);
      if (privado) { await privados.abrir({ mensagem, nome, esquema, opcoes, executar }); return; }
      await executar(criarRespostaMensagem(mensagem, nome, opcoes));
    } catch (erro) {
      registrarErro(`Falha em r!${nome}`, erro);
      if (erro.avisado) return;
      const content = erro instanceof ErroArgumento
        ? `${erro.message}${USOS[nome] ? `\nUse assim: ${USOS[nome]}.` : ' Use r!ajuda.'}`
        : `Deu um erro inesperado em r!${nome}. O motivo está nos logs da hospedagem.`;
      await mensagem.channel.send({ content, allowedMentions: { parse: [] } });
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
