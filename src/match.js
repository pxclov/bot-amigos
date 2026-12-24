import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opentype from 'opentype.js';

const exigir = createRequire(import.meta.url);
const arquivoFonte = readFileSync(exigir.resolve('@fontsource/noto-sans/files/noto-sans-latin-700-normal.woff'));
const fonte = opentype.parse(arquivoFonte.buffer.slice(arquivoFonte.byteOffset, arquivoFonte.byteOffset + arquivoFonte.byteLength));

export function textoMatch(texto, x, y, tamanho, cor = '#fff', larguraMaxima = 700) {
  const largura = fonte.getAdvanceWidth(texto, tamanho);
  const ajustado = largura > larguraMaxima ? tamanho * larguraMaxima / largura : tamanho;
  const caminho = fonte.getPath(texto, x - fonte.getAdvanceWidth(texto, ajustado) / 2, y, ajustado);
  caminho.fill = cor;
  return caminho.toSVG(2);
}
import { AttachmentBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';

export function criarComandoMatch() {
  return new SlashCommandBuilder().setName('match').setDescription('Veja o match entre você e outra pessoa, só por diversão!')
    .addUserOption(opcao => opcao.setName('usuario').setDescription('Pessoa para combinar com você').setRequired(true));
}

export async function registrarComandoMatch(cliente, configuracao) {
  if (configuracao.usarPrefixo) return;
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  await servidor.commands.create(criarComandoMatch().toJSON());
}

export function calcularMatch(idServidor, primeiro, segundo, data = new Date()) {
  if ([primeiro, segundo].sort().join(':') === '1338565354267607182:530971580780511244') return 1000;
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(data);
  return createHash('sha256').update([idServidor, ...[primeiro, segundo].sort(), dia].join(':')).digest().readUInt32BE(0) % 101;
}

export function fraseMatch(porcentagem) {
  if (porcentagem >= 90) return 'Pode chamar o cupido: esse casal promete!';
  if (porcentagem >= 70) return 'Tem química no ar! Quem vai dar o primeiro passo?';
  if (porcentagem >= 40) return 'Uma conversa boa e esse match pode subir!';
  if (porcentagem >= 15) return 'O cupido ainda está tentando acertar a flecha...';
  return 'Hoje o cupido resolveu tirar uma folga!';
}

export async function criarImagemMatch({ nomePrimeiro, nomeSegundo, avatarPrimeiro, avatarSegundo, porcentagem }) {
  if (!Number.isInteger(porcentagem) || porcentagem < 0 || (porcentagem > 100 && porcentagem !== 1000)) throw new Error('Porcentagem inválida');
  const preenchimento = Math.min(porcentagem, 100);
  const circulo = Buffer.from('<svg width="190" height="190"><circle cx="95" cy="95" r="95" fill="white"/></svg>');
  const avatar = async arquivo => {
    const imagem = arquivo ? sharp(arquivo, { limitInputPixels: 4_000_000 }).resize(190, 190, { fit: 'cover' })
      : sharp({ create: { width: 190, height: 190, channels: 4, background: '#a78bfa' } });
    return imagem.composite([{ input: circulo, blend: 'dest-in' }]).png().timeout({ seconds: 5 }).toBuffer();
  };
  const [primeiro, segundo] = await Promise.all([avatar(avatarPrimeiro), avatar(avatarSegundo)]);
  const fundo = Buffer.from(`<svg width="800" height="440" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="fundo" x2="1" y2="1"><stop stop-color="#23133f"/><stop offset="1" stop-color="#672f84"/></linearGradient>
    <linearGradient id="rosa"><stop stop-color="#ff4d9d"/><stop offset="1" stop-color="#ff94c8"/></linearGradient></defs>
    <rect width="800" height="440" rx="30" fill="url(#fundo)"/>
    <circle cx="750" cy="10" r="160" fill="#aa61c4" opacity=".12"/><circle cx="0" cy="410" r="160" fill="#ff72b6" opacity=".1"/>
    ${textoMatch('SERÁ QUE DÁ MATCH?', 400, 48, 26)}
    <circle cx="200" cy="173" r="101" fill="#f8d9ff"/><circle cx="600" cy="173" r="101" fill="#f8d9ff"/>
    <path d="M400 216 C376 196 347 177 347 152 C347 120 383 112 400 140 C417 112 453 120 453 152 C453 177 424 196 400 216Z" fill="url(#rosa)"/>
    ${textoMatch(String(nomePrimeiro), 200, 301, 21, '#fff', 300)}
    ${textoMatch(String(nomeSegundo), 600, 301, 21, '#fff', 300)}
    <rect x="90" y="325" width="620" height="51" rx="25" fill="#241130" stroke="#e6c4ff" stroke-width="2"/>
    ${porcentagem ? `<rect x="94" y="329" width="${612 * preenchimento / 100}" height="43" rx="${Math.min(21, 306 * preenchimento / 100)}" fill="url(#rosa)"/>` : ''}
    ${textoMatch(`${porcentagem}%`, 400, 361, 29, '#fff')}
    ${textoMatch(porcentagem === 1000 ? 'Só por diversão • Esse match é sempre 1000%!' : 'Só por diversão • O resultado muda a cada dia', 400, 412, 15, '#ddc4ed')}
  </svg>`);
  return sharp(fundo).composite([{ input: primeiro, left: 105, top: 78 }, { input: segundo, left: 505, top: 78 }]).png().timeout({ seconds: 5 }).toBuffer();
}

const cacheAvatares = new Map();

async function baixarAvatar(usuario) {
  try {
    const url = usuario.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
    const salvo = cacheAvatares.get(url);
    if (salvo && salvo.expira > Date.now()) return salvo.arquivo;
    const resposta = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!resposta.ok) return null;
    const arquivo = Buffer.from(await resposta.arrayBuffer());
    if (arquivo.length > 2_000_000) return null;
    if (cacheAvatares.size >= 100) cacheAvatares.delete(cacheAvatares.keys().next().value);
    cacheAvatares.set(url, { arquivo, expira: Date.now() + 600_000 });
    return arquivo;
  } catch { return null; }
}

export function criarManipuladorMatch({ configuracao, registrarErro, obterAvatar = baixarAvatar, gerarImagem = criarImagemMatch, prazoImagem = 8000 }) {
  const emAndamento = new Set();
  return async function aoMatch(interacao) {
    if (!interacao.isChatInputCommand() || interacao.commandName !== 'match') return;
    if (!interacao.guild || interacao.guildId !== configuracao.idServidor) {
      await interacao.reply({ content: 'Use r!match no servidor configurado.', flags: MessageFlags.Ephemeral }); return;
    }
    const primeiro = interacao.user;
    const segundo = interacao.options.getUser('usuario', true);
    if (primeiro.id === segundo.id || segundo.bot) {
      await interacao.reply({ content: 'Escolha outra pessoa para fazer o match, sem marcar um bot.', flags: MessageFlags.Ephemeral }); return;
    }
    if (emAndamento.has(primeiro.id)) {
      await interacao.reply({ content: 'Aguarde seu match anterior terminar.', flags: MessageFlags.Ephemeral }); return;
    }
    emAndamento.add(primeiro.id);
    let resultado;
    let temporizador;
    try {
      await interacao.deferReply();
      const porcentagem = calcularMatch(interacao.guildId, primeiro.id, segundo.id);
      resultado = `💘 <@${primeiro.id}> + <@${segundo.id}> — **${porcentagem}%**\n${fraseMatch(porcentagem)}`;
      await interacao.editReply({ content: `${resultado}\nPreparando a imagem…`, allowedMentions: { parse: [] } });
      const prepararImagem = async () => {
        const [avatarPrimeiro, avatarSegundo] = await Promise.all([obterAvatar(primeiro), obterAvatar(segundo)]);
        return gerarImagem({ nomePrimeiro: primeiro.username, nomeSegundo: segundo.username, avatarPrimeiro, avatarSegundo, porcentagem });
      };
      const imagem = await Promise.race([prepararImagem(), new Promise((_, rejeitar) => {
        temporizador = setTimeout(() => rejeitar(new Error('Imagem do match excedeu o prazo de geração')), prazoImagem);
      })]);
      clearTimeout(temporizador);
      await interacao.editReply({ content: `💘 <@${primeiro.id}> + <@${segundo.id}> — **${porcentagem}%**\n${fraseMatch(porcentagem)}`,
        files: [new AttachmentBuilder(imagem, { name: 'match.png', description: `Medidor de match: ${porcentagem}% — só por diversão.` })], allowedMentions: { parse: [] } });
    } catch (erro) {
      registrarErro('Falha no comando r!match', erro);
      try {
        if (interacao.deferred) await interacao.editReply({ content: resultado ? `${resultado}\nA imagem não ficou disponível a tempo, mas esse é o resultado do match.` : 'Não consegui gerar o match. Tente novamente em instantes.', allowedMentions: { parse: [] } });
        else await interacao.reply({ content: 'Não consegui gerar o match.', flags: MessageFlags.Ephemeral });
      } catch (falha) { registrarErro('Falha ao responder ao match', falha); }
    } finally { clearTimeout(temporizador); emAndamento.delete(primeiro.id); }
  };
}
