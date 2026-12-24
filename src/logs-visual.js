import { iconeEmTexto, logComIcone } from './icones.js';

const LIMITE_DESCRICAO = 4096;
const LIMITE_VALOR = 1000;

// Uma quebra de linha dentro do valor encerraria o item da lista.
const emUmaLinha = valor => String(valor).replace(/\s*\n\s*/g, ' ').slice(0, LIMITE_VALOR);
export const codigo = valor => `\`${String(valor).replaceAll('`', "'")}\``;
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

export function montarLog({ usuario, responsavel, convite, fields = [], ...dados }, categoria, servidor) {
  const linhas = [
    ...(usuario ? secao('usuario', 'Usuário', [pessoa(usuario)]) : []),
    ...(convite ? secao('convite', 'Convite', [codigo(convite)]) : []),
    ...(fields.length ? secao('detalhes', 'Detalhes',
      fields.map(({ name, value }) => `**${name}**: ${emUmaLinha(value)}`)) : []),
    ...(responsavel ? secao('moderacao', 'Responsável', [pessoa(responsavel)]) : []),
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
