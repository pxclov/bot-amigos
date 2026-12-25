import { fileURLToPath } from 'node:url';

const PADROES = { entrada: '📥', saida: '📤', entrada_call: '🎙️', saida_call: '🔇',
  moderacao: '⚔️', limpeza: '🗑️', backup: '☁️', recuperar: '🔄', online: '✅', offline: '❌', aviso: '⚠️',
  usuario: '👤', detalhes: '📋', convite: '🔗' };
const icones = new Map();

export async function prepararIconesBot(cliente, registrarErro) {
  icones.clear();
  let existentes;
  try { existentes = await cliente.application.emojis.fetch(); }
  catch (erro) { registrarErro('Ícones indisponíveis; usando emojis padrão', erro); return; }
  for (const tipo of Object.keys(PADROES)) {
    const nome = `amigos_${tipo}_v1`;
    try {
      const emoji = existentes.find(item => item.name === nome) ?? await cliente.application.emojis.create({
        name: nome, attachment: fileURLToPath(new URL(`../assets/bot/${tipo}.png`, import.meta.url)),
      });
      icones.set(tipo, { id: emoji.id, name: emoji.name });
    } catch (erro) { registrarErro(`Falha ao preparar ícone ${tipo}`, erro); }
  }
}

export function iconeEmTexto(tipo) {
  const emoji = icones.get(tipo);
  return emoji ? `<:${emoji.name}:${emoji.id}>` : PADROES[tipo] ?? PADROES.aviso;
}

export function mensagemComIcone(texto, tipo = 'aviso') {
  const mensagem = `${iconeEmTexto(tipo)} ${texto}`;
  // Mensagens próximas do limite mantêm todo o conteúdo original.
  return mensagem.length <= 2000 ? mensagem : texto;
}

export function logComIcone(dados, categoria) {
  const tipos = { entrada: 'entrada', saida: 'saida', entradaCall: 'entrada_call',
    saidaCall: 'saida_call', voz: 'saida_call', moderacao: 'moderacao', limpeza: 'limpeza', convite: 'convite', mensagens: 'detalhes' };
  const tipo = dados.title?.startsWith('Falha') ? 'aviso'
    : categoria === 'status' ? (dados.title === 'Bot online' ? 'online' : 'offline')
      : tipos[categoria] ?? 'aviso';
  const emoji = icones.get(tipo);
  if (!emoji) return { ...dados, title: `${PADROES[tipo]} ${dados.title}`.slice(0, 256) };
  const { title, ...restante } = dados;
  return { ...restante, author: { name: title, icon_url: `https://cdn.discordapp.com/emojis/${emoji.id}.png` } };
}
