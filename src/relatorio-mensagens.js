import { createHash } from 'node:crypto';

const FUSO = 'America/Sao_Paulo';
const formatador = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset' });
const partesDaData = instante => Object.fromEntries(formatador.formatToParts(instante).map(({ type, value }) => [type, value]));

export function dataHora(instante) {
  const { day, month, year, hour, minute, second, timeZoneName } = partesDaData(instante);
  return `${day}/${month}/${year} ${hour}:${minute}:${second} (${timeZoneName.replace('GMT', 'UTC')}, ${FUSO})`;
}
export function dataParaArquivo(instante) {
  const { day, month, year, hour, minute, second } = partesDaData(instante);
  return `${year}${month}${day}-${hour}${minute}${second}`;
}

const copiarAnexos = anexos => [...(anexos?.values() ?? [])].map(({ id, name, contentType, size, url }) =>
  ({ id, nome: name, tipo: contentType ?? null, tamanho: size ?? null, url: url ?? null }));

// O que o TXT não reproduz, mas não pode sumir sem aviso.
function outrosConteudos(mensagem) {
  const outros = [...(mensagem.stickers?.values() ?? [])].map(({ id, name }) => `Figurinha: ${name} (${id})`);
  for (const encaminhada of mensagem.messageSnapshots?.values() ?? []) {
    outros.push(`Mensagem encaminhada: ${encaminhada.content || '(sem texto)'}`,
      ...copiarAnexos(encaminhada.attachments).map(({ nome, tipo, url }) => `Anexo encaminhado: ${nome} | ${tipo ?? 'tipo não informado'} | ${url}`));
  }
  if (mensagem.poll) outros.push(`Enquete: ${mensagem.poll.question?.text ?? ''}`, ...[...(mensagem.poll.answers?.values() ?? [])].map(({ text }) => `Opção: ${text ?? ''}`));
  if (mensagem.embeds?.length) outros.push(`Embeds não copiados: ${mensagem.embeds.length}`);
  return outros;
}

// Cópia simples do que se sabe agora: a mensagem do discord.js muda sozinha quando chega uma edição.
// texto e anexos ficam null quando o Discord só informou o ID.
export function copiarMensagem(mensagem) {
  const conhecida = typeof mensagem.content === 'string';
  return {
    id: mensagem.id,
    idAutor: mensagem.author?.id ?? null,
    autor: mensagem.author?.tag ?? null,
    criadaEm: mensagem.createdTimestamp ?? null,
    editadaEm: mensagem.editedTimestamp ?? null,
    texto: conhecida ? mensagem.content : null,
    anexos: conhecida ? copiarAnexos(mensagem.attachments) : null,
    outros: conhecida ? outrosConteudos(mensagem) : [],
  };
}

// Só texto e anexos contam como edição. A URL fica de fora porque o Discord a renova sozinho.
export const assinatura = ({ texto, anexos }) => createHash('sha256')
  .update(JSON.stringify([texto, anexos?.map(({ id }) => id) ?? null])).digest('base64');

export const porId = (a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1);
// O recuo separa o que a pessoa escreveu dos dados do relatório.
const recuar = (texto, espacos) => texto.split('\n').map(linha => ' '.repeat(espacos) + linha).join('\n');

export function descreverTexto(texto) {
  if (texto === null) return '    (conteúdo não disponível)';
  return texto ? recuar(texto, 4) : '    (sem texto)';
}

export function formatarMensagem(copia) {
  const { id, idAutor, autor, criadaEm, editadaEm, texto, anexos, outros } = copia;
  const linhas = [`Mensagem ${id}`,
    `  Autor: ${idAutor ? `${autor ?? 'nome não disponível'} (${idAutor})` : 'não disponível'}`,
    `  Data: ${criadaEm ? dataHora(criadaEm) : 'não disponível'}`,
    ...(editadaEm ? [`  Editada em: ${dataHora(editadaEm)}`] : []),
    '  Texto:', descreverTexto(texto)];
  if (anexos === null) linhas.push('  Anexos: não disponíveis');
  else if (anexos.length) {
    linhas.push(`  Anexos (${anexos.length}):`);
    for (const { nome, tipo, tamanho, url } of anexos) {
      linhas.push(`    - Nome: ${nome}`, `      Tipo: ${tipo ?? 'não informado'}`,
        ...(tamanho === null ? [] : [`      Tamanho: ${tamanho} bytes`]), `      URL: ${url ?? 'não disponível'}`);
    }
  } else linhas.push('  Anexos: nenhum');
  if (outros.length) linhas.push('  Outros conteúdos:', ...outros.map(item => recuar(item, 4)));
  return `${linhas.join('\n')}\n\n`;
}
