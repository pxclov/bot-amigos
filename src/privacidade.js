import { OverwriteType, PermissionFlagsBits } from 'discord.js';

const MAXIMO_LISTADO = 3;
const { Administrator, ViewChannel } = PermissionFlagsBits;

// Membros com permissão individual para ver o canal, sem contar o bot.
export const membrosComAcesso = (canal, idBot) => [...canal.permissionOverwrites.cache.values()]
  .filter(({ type, id, allow }) => type === OverwriteType.Member && id !== idBot && allow.has(ViewChannel)).map(({ id }) => id);

// Cargos e membros, além do próprio bot e de administradores, que conseguem ver o canal, segundo o cache do discord.js.
// Quem chama garante que o cache está atualizado (src/estado-logs.js).
// As permissões herdadas da categoria já chegam do Discord copiadas nas do canal.
export function quemMaisVe(canal, membroBot) {
  const { guild: servidor } = canal;
  // Basta avaliar um cargo por vez: ter outro cargo junto nunca libera um canal que nenhum deles libera sozinho.
  const cargos = [...servidor.roles.cache.values()].filter(cargo => {
    const everyone = cargo.id === servidor.id;
    if (!everyone && (cargo.permissions.has(Administrator) || cargo.tags?.botId === membroBot.id)) return false;
    return canal.permissionsFor(cargo).has(ViewChannel);
  }).map(({ id, name }) => ({ tipo: id === servidor.id ? 'everyone' : 'cargo', id, nome: name }));
  // Quem não puder ser confirmado como administrador, inclusive por ter saído do servidor, conta como membro comum.
  const membros = membrosComAcesso(canal, membroBot.id).map(id => [id, servidor.members.cache.get(id)])
    .filter(([, membro]) => !membro?.permissions.has(Administrator))
    .map(([id, membro]) => ({ tipo: 'membro', id, nome: membro?.user.username ?? 'não confirmado' }));
  return [...cargos.filter(({ tipo }) => tipo === 'everyone'), ...cargos.filter(({ tipo }) => tipo === 'cargo'), ...membros];
}

function listar(quem, formatar) {
  const resto = quem.length - MAXIMO_LISTADO;
  return quem.slice(0, MAXIMO_LISTADO).map(formatar).join(', ') + (resto > 0 ? ` e mais ${resto}` : '');
}

export const listarNoTerminal = quem => listar(quem, ({ tipo, id, nome }) => tipo === 'everyone' ? '@everyone' : `${tipo} ${nome} (${id})`);
export const listarNoDiscord = quem => listar(quem, ({ tipo, id }) => ({ everyone: '@everyone', cargo: `<@&${id}>`, membro: `<@${id}>` })[tipo]);
export const COMO_RESOLVER = 'Nas permissões do canal, negue Ver Canal para @everyone e retire Ver Canal dos cargos e membros que não são administradores. Os logs voltam sozinhos em seguida.';
