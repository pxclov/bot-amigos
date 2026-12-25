import { iconeEmTexto, logComIcone } from './icones.js';

const LIMITE_DESCRICAO = 4096;
const LIMITE_VALOR = 1000;

// Uma quebra de linha dentro do valor encerraria o item da lista.
const emUmaLinha = valor => String(valor).replace(/\s*\n\s*/g, ' ').slice(0, LIMITE_VALOR);
export const codigo = valor => `\`${String(valor).replaceAll('`', "'")}\``;
// Mantém quebras de linha e mostra o texto como foi escrito, sem deixar o conteúdo fechar o bloco.
export const blocoDeTexto = texto => `\`\`\`\n${texto.replaceAll('```', '``\u200b`')}\n\`\`\``;
export const dataComTempoRelativo = instante => {
  const segundos = Math.floor(instante / 1000);
  return `<t:${segundos}:F> (<t:${segundos}:R>)`;
};

function pessoa({ id, user }) {
  if (!id) return 'Não informado pelo Discord';
  return `<@${id}> ${codigo(user?.tag ? `${user.tag} (${id})` : id)}`;
}

function secao(icone, nome, itens) {
  return [`- ${iconeEmTexto(icone)} **${nome}**:`, ...itens.map(item => `  - ${item}`)];
}

export function montarLog({ usuario, responsavel, convite, fields = [], textos = [], ...dados }, categoria, servidor) {
  const linhas = [
    ...(usuario ? secao('usuario', 'Usuário', [pessoa(usuario)]) : []),
    ...(convite ? secao('convite', 'Convite', [codigo(convite)]) : []),
    ...(fields.length ? secao('detalhes', 'Detalhes',
      fields.map(({ name, value }) => `**${name}**: ${emUmaLinha(value)}`)) : []),
    ...(responsavel ? secao('moderacao', 'Responsável', [pessoa(responsavel)]) : []),
    ...textos.flatMap(({ nome, texto }) => [`**${nome}**:`, blocoDeTexto(texto)]),
  ];
  const avatar = (usuario ?? responsavel)?.user?.displayAvatarURL?.({ size: 256 });
  const iconeServidor = servidor.iconURL({ size: 64 });
  return logComIcone({
    ...dados,
    ...(linhas.length ? { description: linhas.join('\n').slice(0, LIMITE_DESCRICAO) } : {}),
    ...(avatar ? { thumbnail: { url: avatar } } : {}),
    footer: { text: servidor.name, ...(iconeServidor ? { icon_url: iconeServidor } : {}) },
  }, categoria);
}
