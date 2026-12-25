import { codigo, dataComTempoRelativo } from './logs-visual.js';
import { assinatura, copiarMensagem, dataHora, descreverTexto, formatarMensagem, porId } from './relatorio-mensagens.js';

const AMARELO = 0xfee75c;
const VERMELHO = 0xed4245;
// Cabem juntos na descrição do embed; o que passar disso vai inteiro em um TXT.
const MAXIMO_TEXTO = 600;
const MAXIMO_ANEXOS = 3;
const MAXIMO_URL = 300;
// Uma atualização de mensagem fora do cache só é edição se o Discord marcou a edição agora há pouco.
const EDICAO_RECENTE_MS = 5 * 60_000;
const SEM_CONTEUDO = 'conteúdo não disponível: a mensagem não estava na memória do bot';

const campo = (name, value) => ({ name, value: String(value) });
const autorDe = ({ idAutor }, user) => idAutor ? { usuario: { id: idAutor, user } } : {};
const semAutor = ({ idAutor }) => idAutor ? [] : [campo('Autor', 'não disponível')];

export function criarLogsMensagens({ configuracao, enviarLog, controle, agora = Date.now }) {
  function ignorar({ guildId, channelId, channel, author, client }) {
    if (guildId !== configuracao.idServidor) return true;
    const canaisLogs = Object.values(configuracao.idsCanaisLogs).filter(Boolean);
    if (canaisLogs.includes(channelId) || canaisLogs.includes(channel?.parentId)) return true;
    return Boolean(author) && author.id === client?.user?.id;
  }

  // Resumos dos itens para o embed; "completo" avisa se algum dado ficou só no TXT.
  function resumirTexto(nome, texto) {
    if (texto.length <= MAXIMO_TEXTO) return { completo: true, item: { nome, texto: texto || '(sem texto)' } };
    return { completo: false, item: { nome, texto: `${texto.slice(0, MAXIMO_TEXTO).toWellFormed()}\n… continua no arquivo` } };
  }
  function resumirAnexos(anexos) {
    const cortado = ({ nome, url }) => nome.length > 100 || url?.length > MAXIMO_URL;
    return {
      completo: anexos.length <= MAXIMO_ANEXOS && !anexos.some(cortado),
      campos: [
        ...anexos.slice(0, MAXIMO_ANEXOS).map(({ nome, rotulo, tipo, url }) => campo(rotulo, `${codigo(nome.slice(0, 100))} ${codigo(tipo ?? 'tipo não informado')} ${
          !url ? 'URL não disponível' : url.length > MAXIMO_URL ? 'URL no arquivo' : url}`)),
        ...(anexos.length > MAXIMO_ANEXOS ? [campo('Outros anexos', `${anexos.length - MAXIMO_ANEXOS} no arquivo`)] : []),
      ],
    };
  }
  const rotular = (rotulo, anexos) => anexos.map(anexo => ({ rotulo, ...anexo }));
  const arquivo = (nome, texto) => ({ arquivos: [{ nome, conteudo: Buffer.from(texto, 'utf8') }] });
  const local = ({ channelId, channel }) => `Canal: ${channel?.name ?? 'nome não disponível'} (${channelId})`;

  async function registrarExclusao(mensagem) {
    const instante = agora();
    const copia = copiarMensagem(mensagem);
    const texto = copia.texto === null ? null : resumirTexto('Texto', copia.texto);
    const anexos = resumirAnexos(rotular('Anexo', copia.anexos ?? []));
    const completo = (texto?.completo ?? true) && anexos.completo && !copia.outros.length;
    await enviarLog({
      title: 'Mensagem apagada', color: VERMELHO, ...autorDe(copia, mensagem.author),
      fields: [
        ...semAutor(copia),
        campo('Canal', `<#${mensagem.channelId}>`),
        campo('ID da mensagem', codigo(copia.id)),
        campo('Enviada em', copia.criadaEm ? dataComTempoRelativo(copia.criadaEm) : 'não disponível'),
        campo('Exclusão observada em', dataComTempoRelativo(instante)),
        ...anexos.campos,
        ...(copia.outros.length ? [campo('Outros conteúdos', `${copia.outros.length} no arquivo`)] : []),
        ...(texto ? [] : [campo('Texto', SEM_CONTEUDO)]),
      ],
      textos: texto ? [texto.item] : [],
      ...(completo ? {} : arquivo(`mensagem-apagada-${copia.id}.txt`,
        `Mensagem apagada\n${local(mensagem)}\nExclusão observada em: ${dataHora(instante)}\n\n${formatarMensagem(copia)}`)),
    }, 'mensagens');
  }

  return {
    async aoEditar(antiga, nova) {
      controle.aoEditar(nova);
      if (ignorar(nova)) return;
      const antes = copiarMensagem(antiga);
      const depois = copiarMensagem(nova);
      const conhecida = antes.texto !== null;
      const instante = depois.editadaEm ?? agora();
      if (depois.texto === null) return;
      if (conhecida ? assinatura(antes) === assinatura(depois)
        : !depois.editadaEm || agora() - depois.editadaEm > EDICAO_RECENTE_MS) return;

      const faltando = (base, outros) => base.filter(({ id }) => !outros.some(outro => outro.id === id));
      const removidos = conhecida ? faltando(antes.anexos, depois.anexos) : [];
      const adicionados = conhecida ? faltando(depois.anexos, antes.anexos) : [];
      const anexos = resumirAnexos([...rotular('Anexo removido', removidos), ...rotular('Anexo adicionado', adicionados)]);
      const textos = conhecida && antes.texto === depois.texto ? [resumirTexto('Texto (sem alteração)', depois.texto)]
        : [...(conhecida ? [resumirTexto('Antes', antes.texto)] : []), resumirTexto('Depois', depois.texto)];
      const completo = anexos.completo && textos.every(texto => texto.completo);
      await enviarLog({
        title: 'Mensagem editada', color: AMARELO, ...autorDe(depois, nova.author),
        fields: [
          ...semAutor(depois),
          campo('Canal', `<#${nova.channelId}>`),
          campo('ID da mensagem', codigo(depois.id)),
          campo('Link', `https://discord.com/channels/${nova.guildId}/${nova.channelId}/${nova.id}`),
          campo('Editada em', dataComTempoRelativo(instante)),
          ...anexos.campos,
          ...(conhecida ? [] : [campo('Conteúdo anterior', 'não disponível, nem texto nem anexos: a mensagem não estava na memória do bot')]),
        ],
        textos: textos.map(({ item }) => item),
        ...(completo ? {} : arquivo(`mensagem-editada-${depois.id}.txt`,
          `Mensagem editada\n${local(nova)}\nEditada em: ${dataHora(instante)}\n\nANTES\n${conhecida ? formatarMensagem(antes) : `${descreverTexto(null)}\n\n`}DEPOIS\n${formatarMensagem(depois)}`)),
      }, 'mensagens');
    },

    async aoApagar(mensagem) {
      // Já está no TXT da limpeza.
      if (controle.consumir(mensagem.id) || ignorar(mensagem)) return;
      await registrarExclusao(mensagem);
    },

    async aoApagarLote(mensagens, canal) {
      const registrar = [...mensagens.values()].filter(mensagem => !controle.consumir(mensagem.id) && !ignorar(mensagem));
      if (!registrar.length) return;
      if (registrar.length === 1) { await registrarExclusao(registrar[0]); return; }
      const instante = agora();
      const copias = registrar.map(copiarMensagem).sort(porId);
      const autores = [...new Set(copias.map(({ idAutor }) => idAutor).filter(Boolean))];
      const semConteudo = copias.filter(({ texto }) => texto === null).length;
      const mostrados = autores.slice(0, 10).map(id => `<@${id}>`).join(', ');
      await enviarLog({
        title: `${copias.length} mensagens apagadas em lote`, color: VERMELHO,
        fields: [
          campo('Canal', `<#${canal.id}>`),
          campo('Autores das mensagens', `${mostrados || 'não disponíveis'}${autores.length > 10 ? ` e mais ${autores.length - 10}` : ''}`),
          campo('Sem conteúdo disponível', semConteudo),
          campo('Enviadas entre', `${dataComTempoRelativo(copias[0].criadaEm)} e ${dataComTempoRelativo(copias.at(-1).criadaEm)}`),
          campo('Exclusão observada em', dataComTempoRelativo(instante)),
        ],
        ...arquivo(`mensagens-apagadas-${canal.id}-${copias[0].id}.txt`,
          `Mensagens apagadas em lote: ${copias.length}\n${local({ channelId: canal.id, channel: canal })}\nExclusão observada em: ${dataHora(instante)}\n\n${copias.map(formatarMensagem).join('')}`),
      }, 'mensagens');
    },
  };
}
