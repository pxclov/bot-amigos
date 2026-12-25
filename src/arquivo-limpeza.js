import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copiarMensagem, dataHora, formatarMensagem, porId } from './relatorio-mensagens.js';

// Bem abaixo do limite de upload do Discord, para o envio também caber no tempo máximo de uma requisição.
export const LIMITE_PARTE = 4 * 1024 * 1024;
const RESERVA_RODAPE = 200;

export async function criarPastaTemporaria(base) {
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, 'limpeza-'));
}

// Sobras de uma limpeza interrompida por queda. Só vale antes de o bot começar a atender comandos.
export const removerTemporariosAntigos = base => rm(base, { recursive: true, force: true });

// Percorre o histórico anterior ao comando e grava em disco, página por página, as mensagens do autor.
export async function selecionarMensagens({ canal, comando, pasta, verificarAcesso }) {
  const paginas = [];
  let total = 1; // A própria mensagem do comando.
  let cursor = comando.id;
  while (true) {
    verificarAcesso();
    const pagina = await canal.messages.fetch({ limit: 100, before: cursor, cache: false });
    if (!pagina.size) break;
    const mensagens = [...pagina.values()];
    const proximo = mensagens.reduce((menor, { id }) => BigInt(id) < BigInt(menor) ? id : menor, cursor);
    if (proximo === cursor) throw new Error('O histórico do canal não avançou durante a limpeza.');
    // Avisos do sistema e a abertura da thread não são mensagens comuns de chat.
    const proprias = mensagens.filter(mensagem => mensagem.author.id === comando.idAutor && !mensagem.system
      && !(canal.isThread?.() && mensagem.id === canal.id)).map(copiarMensagem);
    if (proprias.length) {
      const arquivo = join(pasta, `${paginas.length}.json`);
      await writeFile(arquivo, JSON.stringify(proprias), { encoding: 'utf8', mode: 0o600 });
      paginas.push({ arquivo, antesDe: cursor });
      total += proprias.length;
    }
    cursor = proximo;
  }
  return { comando, paginas, total };
}

export const lerPagina = async ({ arquivo }) => JSON.parse(await readFile(arquivo, 'utf8'));

// Da mais antiga para a mais recente, com uma página por vez na memória.
async function* emOrdemCronologica({ paginas, comando }) {
  for (const pagina of paginas.toReversed()) yield* (await lerPagina(pagina)).sort(porId);
  yield comando;
}

function cabecalho({ servidor, canal, comando, nomeComando, total, geradoEm, numero }) {
  return [
    'Mensagens selecionadas para limpeza',
    `Parte: ${numero}`,
    `Servidor: ${servidor.name} (${servidor.id})`,
    `Canal: ${canal.name} (${canal.id})`,
    `Autor da limpeza: ${comando.autor ?? 'nome não disponível'} (${comando.idAutor})`,
    `Comando: ${nomeComando}`,
    `Gerado em: ${dataHora(geradoEm)}`,
    `Mensagens selecionadas: ${total}`,
    '',
    'Esta é a seleção feita antes da exclusão, não a prova de que tudo foi apagado. O resultado vem em outra mensagem neste canal.',
    'Os anexos não foram baixados: os links podem expirar ou parar de funcionar depois da exclusão.',
    '='.repeat(60), '', '',
  ].join('\n');
}

export async function* gerarPartes({ selecao, limite = LIMITE_PARTE, ...dados }) {
  const abrir = numero => cabecalho({ ...dados, comando: selecao.comando, total: selecao.total, numero });
  const fechar = (texto, rodape) => Buffer.from(`${texto}${rodape}\n`, 'utf8');
  let numero = 1;
  let blocos = [abrir(numero)];
  let tamanho = Buffer.byteLength(blocos[0]);
  for await (const mensagem of emOrdemCronologica(selecao)) {
    const bloco = formatarMensagem(mensagem);
    const bytes = Buffer.byteLength(bloco);
    if (tamanho + bytes + RESERVA_RODAPE > limite && blocos.length > 1) {
      yield { numero, conteudo: fechar(blocos.join(''), `Continua na parte ${numero + 1}.`) };
      blocos = [abrir(++numero)];
      tamanho = Buffer.byteLength(blocos[0]);
    }
    if (tamanho + bytes + RESERVA_RODAPE > limite) throw new Error(`A mensagem ${mensagem.id} não cabe em um arquivo.`);
    blocos.push(bloco);
    tamanho += bytes;
  }
  yield { numero, conteudo: fechar(blocos.join(''), `Fim. Total de partes: ${numero}. Mensagens selecionadas: ${selecao.total}.`) };
}
