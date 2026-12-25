import { criarPastaTemporaria, gerarPartes, lerPagina, selecionarMensagens } from './arquivo-limpeza.js';
import { assinatura, copiarMensagem, dataParaArquivo } from './relatorio-mensagens.js';
import { rm } from 'node:fs/promises';

const QUATORZE_DIAS = 14 * 24 * 60 * 60 * 1000;
const AZUL = 0x5865f2;
const JA_APAGADA = 10008;
const LOTE_ANTIGO = 50034;
// Canal excluído, sem acesso ou sem permissão: insistir nas próximas daria o mesmo erro.
const SEM_VOLTA = [10003, 50001, 50013];
const MAXIMO_FALHAS_SEGUIDAS = 5;

const campo = (name, value) => ({ name, value: String(value) });

// Seleciona, arquiva em TXT e só então apaga. Nunca lança: o resultado diz até onde chegou.
export function criarLimpeza({ enviarLog, registrarErro, controle, pastaTemporaria, agora, limiteParte }) {
  async function arquivar({ selecao, mensagem, nomeComando, resultado, verificarAcesso }) {
    const { channel: canal, guild: servidor, author: autor } = mensagem;
    const geradoEm = agora();
    for await (const { numero, conteudo } of gerarPartes({ selecao, servidor, canal, nomeComando, geradoEm, limite: limiteParte })) {
      verificarAcesso();
      const nome = `limpeza-${canal.id}-${autor.id}-${dataParaArquivo(geradoEm)}-parte-${String(numero).padStart(3, '0')}.txt`;
      const envio = await enviarLog({
        title: `Arquivo de limpeza, parte ${numero}`, color: AZUL, usuario: { id: autor.id, user: autor },
        fields: [campo('Canal', `<#${canal.id}>`), campo('Comando', nomeComando), campo('Mensagens selecionadas', selecao.total),
          campo('Situação', 'Seleção feita antes da exclusão; o resultado vem em outra mensagem.')],
        arquivos: [{ nome, conteudo }], arquivoObrigatorio: true,
      }, 'mensagens');
      if (envio?.ok !== true) throw Object.assign(new Error(envio?.motivo ?? 'envio sem confirmação'), { code: 'ARQUIVO_NAO_ENVIADO' });
      resultado.partes = numero;
    }
  }

  function criarExclusao({ canal, edicoes, resultado, verificarAcesso }) {
    let falhasSeguidas = 0;
    const mudou = copia => { const versao = edicoes.versao(copia.id); return versao !== undefined && versao !== assinatura(copia); };

    async function apagarUma(copia, apagar) {
      verificarAcesso();
      if (mudou(copia)) { resultado.editadas++; return; }
      controle.registrar([copia.id]);
      try {
        await apagar();
        resultado.apagadas++;
        falhasSeguidas = 0;
      } catch (erro) {
        // Com uma recusa do Discord a mensagem continua lá, e outra exclusão dela deve gerar log.
        if (typeof erro.code === 'number' || erro.status) controle.esquecer([copia.id]);
        if (erro.code === JA_APAGADA) { resultado.jaRemovidas++; return; }
        resultado.falhas++;
        if (SEM_VOLTA.includes(erro.code) || ++falhasSeguidas >= MAXIMO_FALHAS_SEGUIDAS) throw erro;
        registrarErro(`Não foi possível apagar a mensagem ${copia.id} na limpeza`, erro);
      }
    }

    async function apagarLote(lote) {
      verificarAcesso();
      const ids = lote.map(({ id }) => id);
      controle.registrar(ids);
      try {
        const apagadas = await canal.bulkDelete(ids, true);
        resultado.apagadas += apagadas.size;
        controle.esquecer(ids.filter(id => !apagadas.has(id)));
        // O discord.js recoloca as mensagens apagadas no cache, vazias, ocupando o lugar das que ainda existem.
        for (const id of apagadas.keys()) canal.messages.cache?.delete(id);
        return new Set(apagadas.keys());
      } catch (erro) {
        if (typeof erro.code === 'number' || erro.status) controle.esquecer(ids);
        // Se a fila de rate limit envelheceu o lote, usa exclusões individuais.
        if (erro.code === LOTE_ANTIGO) return new Set();
        resultado.falhas += ids.length;
        throw erro;
      }
    }

    // Apaga só o que está no TXT; a nova leitura serve para notar o que mudou ou sumiu desde então.
    async function apagarPagina(pagina) {
      const copias = await lerPagina(pagina);
      verificarAcesso();
      const atuais = await canal.messages.fetch({ limit: 100, before: pagina.antesDe, cache: false });
      const iguais = copias.filter(copia => {
        const atual = atuais.get(copia.id);
        if (!atual) resultado.jaRemovidas++;
        else if (mudou(copia) || assinatura(copiarMensagem(atual)) !== assinatura(copia)) resultado.editadas++;
        else return true;
        return false;
      });
      // Margem de um minuto para mensagens próximas do limite de exclusão em lote.
      const limiteRecente = agora() - QUATORZE_DIAS + 60_000;
      const recentes = iguais.filter(({ criadaEm }) => criadaEm > limiteRecente);
      const emLote = recentes.length >= 2 && typeof canal.bulkDelete === 'function' ? await apagarLote(recentes) : new Set();
      for (const copia of iguais) {
        if (!emLote.has(copia.id)) await apagarUma(copia, () => canal.messages.delete(copia.id));
      }
    }

    async function apagarComando(copia, mensagem) {
      let atual;
      try { atual = await canal.messages.fetch({ message: copia.id, force: true, cache: false }); }
      catch (erro) {
        if (erro.code !== JA_APAGADA) throw erro;
        resultado.jaRemovidas++;
        return;
      }
      if (assinatura(copiarMensagem(atual)) !== assinatura(copia)) { resultado.editadas++; return; }
      await apagarUma(copia, () => mensagem.delete());
    }
    return { apagarPagina, apagarComando };
  }

  return async function limpar({ mensagem, nomeComando, comandoPorUltimo, verificarAcesso }) {
    const { channel: canal, author: autor } = mensagem;
    const comando = copiarMensagem(mensagem);
    const resultado = { selecionadas: 0, partes: 0, arquivada: false, apagadas: 0, jaRemovidas: 0, editadas: 0, falhas: 0, erro: null };
    const edicoes = controle.observarEdicoes(canal.id, autor.id);
    let pasta;
    try {
      pasta = await criarPastaTemporaria(pastaTemporaria);
      const selecao = await selecionarMensagens({ canal, comando, pasta, verificarAcesso });
      resultado.selecionadas = selecao.total;
      await arquivar({ selecao, mensagem, nomeComando, resultado, verificarAcesso });
      resultado.arquivada = true;
      const { apagarPagina, apagarComando } = criarExclusao({ canal, edicoes, resultado, verificarAcesso });
      if (!comandoPorUltimo) await apagarComando(comando, mensagem);
      for (const pagina of selecao.paginas) await apagarPagina(pagina);
      if (comandoPorUltimo) await apagarComando(comando, mensagem);
    } catch (erro) {
      resultado.erro = erro;
    } finally {
      edicoes.parar();
      if (pasta) await rm(pasta, { recursive: true, force: true }).catch(erro => registrarErro('Não foi possível remover os temporários da limpeza', erro));
    }
    return resultado;
  };
}

export function montarResumo({ mensagem, nomeComando, resultado }) {
  const { selecionadas, partes, arquivada, apagadas, jaRemovidas, editadas, falhas, erro } = resultado;
  const restantes = selecionadas - apagadas - jaRemovidas - editadas - falhas;
  const situacao = !arquivada ? 'cancelada' : erro || falhas || editadas ? 'parcial' : 'concluída';
  return {
    title: `Limpeza ${situacao}`, color: situacao === 'concluída' ? 0x57f287 : 0xfee75c,
    usuario: { id: mensagem.author.id, user: mensagem.author },
    fields: [
      campo('Canal', `<#${mensagem.channel.id}>`),
      campo('Comando', nomeComando),
      ...(arquivada ? [campo('Arquivadas', selecionadas)] : [campo('Selecionadas', selecionadas)]),
      campo('Arquivos enviados', partes),
      campo('Apagadas', apagadas),
      campo('Falhas', falhas),
      ...(jaRemovidas ? [campo('Já removidas por outra pessoa', jaRemovidas)] : []),
      ...(editadas ? [campo('Editadas durante a limpeza e mantidas', editadas)] : []),
      ...(restantes ? [campo('Não processadas', restantes)] : []),
      ...(erro ? [campo('Interrupção', arquivada ? erro.message : `${erro.message}. Nada foi apagado, e o arquivo pode estar incompleto.`)] : []),
    ],
  };
}
