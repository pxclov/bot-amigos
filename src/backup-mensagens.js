import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { resolve, sep } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const LIMITE_ARQUIVO = 512 * 1024 * 1024;

export async function baixarArquivoBackup(url, caminho, tamanho) {
  const endereco = new URL(url);
  if (endereco.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(endereco.hostname)) throw new Error('Origem de anexo não permitida');
  if (tamanho > LIMITE_ARQUIVO) throw new Error('Anexo excede 512 MiB');
  const resposta = await fetch(endereco, { redirect: 'error', signal: AbortSignal.timeout(120_000) });
  if (!resposta.ok || !resposta.body) throw new Error(`Download do anexo falhou: HTTP ${resposta.status}`);
  let recebidos = 0;
  const limitar = new Transform({ transform(parte, _, concluir) {
    recebidos += parte.length;
    concluir(recebidos > LIMITE_ARQUIVO ? new Error('Anexo excede 512 MiB') : null, parte);
  } });
  try {
    await pipeline(Readable.fromWeb(resposta.body), limitar, createWriteStream(`${caminho}.tmp`));
    if (tamanho !== undefined && recebidos !== tamanho) throw new Error(`Download incompleto: esperado=${tamanho} bytes; recebido=${recebidos} bytes; HTTP=${resposta.status}; content-length=${resposta.headers.get('content-length') ?? 'ausente'}; content-encoding=${resposta.headers.get('content-encoding') ?? 'ausente'}; origem=${endereco.hostname}`);
    await rename(`${caminho}.tmp`, caminho);
  } finally { await rm(`${caminho}.tmp`, { force: true }); }
}

export function criarBackupMensagens({ pasta, dados, idServidor, registrarErro, baixar = baixarArquivoBackup }) {
  const raiz = resolve(pasta);
  const filas = new Map(), historicos = new Map(), restauracoes = new Map();
  const destinos = new Set(), falhasHistorico = new Set();
  const selecionado = id => dados.obter(id)?.idServidor === idServidor;
  const ativo = id => { const registro = dados.obter(id); return registro?.idServidor === idServidor && !registro.restauradoId; };
  function caminho(...ids) {
    if (ids.some(id => !/^[\w.-]+$/.test(String(id)) || String(id).includes('..'))) throw new Error('Caminho de backup inválido');
    const destino = resolve(raiz, ...ids.map(String));
    if (!destino.startsWith(raiz + sep)) throw new Error('Caminho fora do backup');
    return destino;
  }
  async function ler(arquivo, padrao) {
    try { return JSON.parse(await readFile(arquivo, 'utf8')); }
    catch (erro) { if (erro.code === 'ENOENT') return padrao; throw erro; }
  }
  async function gravar(arquivo, valor) {
    await writeFile(`${arquivo}.tmp`, JSON.stringify(valor));
    await rename(`${arquivo}.tmp`, arquivo);
  }
  function guardar(mensagem) {
    if (mensagem.guildId !== idServidor || !ativo(mensagem.channelId)) return Promise.resolve();
    if (mensagem.author?.id === mensagem.client?.user?.id && mensagem.content?.startsWith('📜 Backup |')) return Promise.resolve();
    const chave = `${mensagem.channelId}:${mensagem.id}`;
    const tarefa = (filas.get(chave) ?? Promise.resolve()).catch(() => {}).then(async () => {
      // Tarefas já aceitas devem terminar mesmo se o canal acabou de ser recuperado.
      // Remover a seleção ainda cancela a gravação e permite apagar os arquivos.
      if (!selecionado(mensagem.channelId)) return;
      if (mensagem.partial) mensagem = await mensagem.fetch();
      const diretorio = caminho(mensagem.channelId);
      await mkdir(diretorio, { recursive: true });
      const arquivo = caminho(mensagem.channelId, `${mensagem.id}.json`);
      const antigo = await ler(arquivo, null);
      const versao = mensagem.editedTimestamp ?? mensagem.createdTimestamp;
      if (antigo && antigo.versao > versao) return;
      const registro = { id: mensagem.id, idCanal: mensagem.channelId, autor: mensagem.author?.username ?? 'desconhecido',
        idAutor: mensagem.author?.id ?? null, criadoEm: mensagem.createdTimestamp, versao,
        texto: mensagem.content ?? '', respostaA: mensagem.reference?.messageId ?? null,
        embeds: mensagem.embeds?.map(embed => embed.toJSON()) ?? [], anexos: [] };
      // Salva primeiro o texto: uma falha de download não perde a mensagem inteira.
      for (const anexo of mensagem.attachments.values()) {
        const anterior = antigo?.anexos.find(item => item.id === anexo.id);
        registro.anexos.push({ id: anexo.id, nome: anexo.name, tamanho: anexo.size, url: anexo.url,
          arquivo: anterior?.arquivo ?? null, erro: null });
      }
      if (!selecionado(mensagem.channelId)) return;
      await gravar(arquivo, registro);
      for (const anexo of registro.anexos) {
        if (!selecionado(mensagem.channelId)) return;
        try {
          const destino = caminho(mensagem.channelId, `${anexo.id}.bin`);
          if (!anexo.arquivo || !(await stat(destino).catch(() => null))) await baixar(anexo.url, destino, anexo.tamanho);
          anexo.arquivo = `${anexo.id}.bin`;
        } catch (erro) {
          anexo.arquivo = null; anexo.erro = 'Não foi possível salvar o arquivo';
          registrarErro(`Falha ao guardar anexo ${anexo.id} do canal ${mensagem.channelId}`, erro);
        }
        if (selecionado(mensagem.channelId)) await gravar(arquivo, registro);
      }
    });
    filas.set(chave, tarefa);
    return tarefa.finally(() => { if (filas.get(chave) === tarefa) filas.delete(chave); });
  }
  async function registros(id) {
    const nomes = await readdir(caminho(id)).catch(erro => { if (erro.code === 'ENOENT') return []; throw erro; });
    const lista = [];
    for (const nome of nomes.filter(nome => /^\d+\.json$/.test(nome))) lista.push(await ler(caminho(id, nome), null));
    return lista.filter(Boolean).sort((a, b) => a.criadoEm - b.criadoEm || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  }
  function capturar(canal) {
    if (!ativo(canal.id) || !canal.messages?.fetch) return Promise.resolve();
    if (historicos.has(canal.id)) return historicos.get(canal.id);
    falhasHistorico.delete(canal.id);
    const tarefa = (async () => {
      let antes;
      while (ativo(canal.id)) {
        const pagina = await canal.messages.fetch({ limit: 100, ...(antes ? { before: antes } : {}), cache: false });
        if (!pagina.size) break;
        for (const mensagem of pagina.values()) { if (!ativo(canal.id)) return; await guardar(mensagem); }
        const proximo = [...pagina.keys()].reduce((a, b) => BigInt(a) < BigInt(b) ? a : b);
        if (proximo === antes) throw new Error('Histórico não avançou');
        antes = proximo;
      }
    })();
    historicos.set(canal.id, tarefa);
    return tarefa.catch(erro => { falhasHistorico.add(canal.id); throw erro; }).finally(() => historicos.delete(canal.id));
  }
  async function resumo(id) {
    const lista = await registros(id);
    return { mensagens: lista.length, arquivos: lista.reduce((soma, item) => soma + item.anexos.filter(anexo => anexo.arquivo).length, 0),
      falhas: lista.reduce((soma, item) => soma + item.anexos.filter(anexo => !anexo.arquivo).length, 0), capturando: historicos.has(id), ...(falhasHistorico.has(id) ? { erroHistorico: true } : {}) };
  }
  function restaurar(id, canal, limiteUpload = 10 * 1024 * 1024) {
    if (restauracoes.has(id)) return restauracoes.get(id);
    destinos.add(canal.id);
    const tarefa = (async () => {
      await Promise.allSettled([...filas.entries()].filter(([chave]) => chave.startsWith(`${id}:`)).map(([, fila]) => fila));
      const lista = await registros(id);
      if (!lista.length || !canal.send) return { mensagens: 0, falhas: 0 };
      // O canal novo herda os arquivos, permitindo recuperá-lo outra vez no futuro.
      await mkdir(caminho(canal.id), { recursive: true });
      for (const nome of await readdir(caminho(id))) {
        if (/^\d+\.(json|bin)$/.test(nome)) await copyFile(caminho(id, nome), caminho(canal.id, nome));
      }
      const arquivoEstado = caminho(id, `restauracao-${canal.id}.json`);
      const estado = await ler(arquivoEstado, { enviados: [], pendente: null });
      if (estado.pendente) throw new Error(`Envio ${estado.pendente} ficou incerto. Revise o canal e o registro antes de retomar.`);
      let falhas = 0;
      for (const mensagem of lista) {
        const cabecalho = `📜 Backup | ${mensagem.autor.replace(/[\r\n@`]/g, '').slice(0, 80)} (${mensagem.idAutor ?? '?'}) | ${new Date(mensagem.criadoEm).toISOString()}\n`;
        const texto = mensagem.texto || (mensagem.embeds.length ? '[Mensagem com embed; conteúdo completo preservado no arquivo de backup.]' : '[Mensagem sem texto]');
        const partes = [];
        for (let i = 0; i < texto.length; i += 1700) partes.push({ content: cabecalho + texto.slice(i, i + 1700) });
        for (const anexo of mensagem.anexos) {
          if (!anexo.arquivo || anexo.tamanho > limiteUpload) {
            falhas++;
            partes.push({ content: `${cabecalho}Anexo: ${anexo.nome.slice(0, 200)} — ${anexo.arquivo ? 'preservado no backup local, mas acima do limite de upload deste servidor' : 'não foi possível salvar o arquivo'}.` });
          } else partes.push({ content: cabecalho, files: [{ attachment: caminho(id, anexo.arquivo), name: anexo.nome.replace(/[\\/]/g, '_') }] });
        }
        for (let indice = 0; indice < partes.length; indice++) {
          const chave = `${mensagem.id}:${indice}`;
          if (estado.enviados.includes(chave)) continue;
          estado.pendente = chave; await gravar(arquivoEstado, estado);
          try {
            await canal.send({ ...partes[indice], allowedMentions: { parse: [] },
              nonce: createHash('sha256').update(`${id}:${canal.id}:${chave}`).digest('hex').slice(0, 24), enforceNonce: true });
          } catch (erro) {
            if (erro.status >= 400 && erro.status < 500) { estado.pendente = null; await gravar(arquivoEstado, estado); }
            throw erro;
          }
          estado.enviados.push(chave); estado.pendente = null; await gravar(arquivoEstado, estado);
        }
      }
      return { mensagens: lista.length, falhas };
    })();
    restauracoes.set(id, tarefa);
    return tarefa.finally(() => { restauracoes.delete(id); destinos.delete(canal.id); });
  }
  return { guardar, capturar, resumo, restaurar,
    ocupado: id => restauracoes.has(id) || destinos.has(id),
    async remover(id) {
      if (ativo(id)) throw new Error('Desative o backup antes de remover os arquivos');
      await historicos.get(id)?.catch(() => {});
      await Promise.allSettled([...filas.entries()].filter(([chave]) => chave.startsWith(`${id}:`)).map(([, fila]) => fila));
      await rm(caminho(id), { recursive: true, force: true });
    },
  };
}
