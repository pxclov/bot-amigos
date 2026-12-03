import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, ComponentType, MessageFlags } from 'discord.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { criarInstagram } from '../src/instagram.js';
import { criarDadosInstagram } from '../src/instagram-dados.js';
import { criarCardInstagram, COR_INSTAGRAM } from '../src/instagram-visual.js';

const ID_POSTAGEM = '900000000000000001';
const ID_AUTOR = '800000000000000001';
const configuracao = { idServidor: 'servidor', idCanalInstagram: 'canal-ig' };

function postagemPadrao() {
  return { idMensagem: ID_POSTAGEM, idOrigem: '700000000000000001', idAutor: ID_AUTOR,
    idServidor: 'servidor', idCanal: 'canal-ig', legenda: 'Minha legenda', curtidas: [], favoritos: [],
    midias: [{ nome: 'foto.png', descricao: 'Uma foto', spoiler: false }] };
}

function prepararCenario({ salvar = true } = {}) {
  const dados = criarDadosInstagram();
  if (salvar) dados.salvar(postagemPadrao());
  const envios = [], edicoes = [], avisos = [], erros = [];
  let originalApagada = false;
  let postagemApagada = false;
  const publicada = { id: ID_POSTAGEM,
    edit: async resposta => { for (const componente of resposta.components) componente.toJSON(); edicoes.push(resposta); },
    delete: async () => { postagemApagada = true; },
  };
  const canal = { id: 'canal-ig', send: async resposta => {
    if (!resposta.files) { avisos.push(resposta); return {}; }
    for (const componente of resposta.components) componente.toJSON();
    envios.push(resposta);
    return publicada;
  }, messages: { fetch: async () => publicada, delete: async () => { postagemApagada = true; } } };
  const mensagem = { id: '700000000000000001', guildId: 'servidor', channelId: 'canal-ig', guild: {},
    author: { id: ID_AUTOR, bot: false }, content: 'Legenda da mídia', channel: canal,
    attachments: new Collection([['arquivo', { name: 'foto.png', url: 'https://cdn.discordapp.com/attachments/foto.png',
      size: 1000, contentType: 'image/png', spoiler: false }]]),
    delete: async () => { originalApagada = true; },
  };
  const instagram = criarInstagram({ configuracao, dados, registrarErro: (...argumentos) => erros.push(argumentos) });

  function interacao(acao, { usuario = ID_AUTOR, id = ID_POSTAGEM, modal = false, legenda = 'Nova legenda' } = {}) {
    const respostas = [];
    const evento = { customId: `ig:${acao}:${id}`, guildId: 'servidor', channelId: 'canal-ig', channel: canal,
      user: { id: usuario }, message: { id: ID_POSTAGEM }, deferred: false, replied: false,
      isButton: () => !modal, isModalSubmit: () => modal, fields: { getTextInputValue: () => legenda },
      reply: async resposta => { evento.replied = true; respostas.push({ tipo: 'reply', ...resposta }); },
      update: async resposta => { evento.replied = true; respostas.push({ tipo: 'update', ...resposta }); },
      deferUpdate: async () => { evento.deferred = true; respostas.push({ tipo: 'deferUpdate' }); },
      deferReply: async resposta => { evento.deferred = true; respostas.push({ tipo: 'deferReply', ...resposta }); },
      editReply: async resposta => respostas.push({ tipo: 'editReply', ...resposta }),
      followUp: async resposta => respostas.push({ tipo: 'followUp', ...resposta }),
      showModal: async formulario => { respostas.push({ tipo: 'modal', formulario: formulario.toJSON() }); },
    };
    return { evento, respostas };
  }
  return { dados, instagram, mensagem, canal, publicada, envios, edicoes, avisos, erros, interacao,
    originalApagada: () => originalApagada, postagemApagada: () => postagemApagada };
}

testar('card contém ícone e autor no topo, mídia e os três botões dentro do container rosa', () => {
  const resposta = criarCardInstagram(postagemPadrao(), { instagram: { id: '123456789012345678', name: 'ig_instagram_rosa' } });
  const card = resposta.components[0].toJSON();
  verificar.equal(resposta.flags, MessageFlags.IsComponentsV2);
  verificar.equal(card.type, ComponentType.Container);
  verificar.equal(card.accent_color, COR_INSTAGRAM);
  verificar.match(card.components[0].content, /^<:ig_instagram_rosa:123456789012345678> \*\*Post by <@800000000000000001>/);
  verificar.equal(card.components[2].type, ComponentType.MediaGallery);
  verificar.equal(card.components[2].items[0].media.url, 'attachment://foto.png');
  verificar.deepEqual(card.components.at(-1).components.map(botao => botao.label), ['Curtir · 0', 'Favoritar', 'Configurar']);
  verificar.deepEqual(resposta.allowedMentions, { parse: [] });
});

testar('publica foto, GIF e vídeo reanexados e só então remove a mensagem original', async () => {
  const cenario = prepararCenario({ salvar: false });
  const midias = [['foto.png', 'image/png'], ['animacao.gif', 'image/gif'], ['video.mp4', 'video/mp4']];
  cenario.mensagem.attachments = new Collection(midias.map(([name, contentType], indice) => [String(indice),
    { name, contentType, size: 1000, url: `https://cdn.discordapp.com/attachments/${name}`, spoiler: indice === 1 }]));
  verificar.equal(await cenario.instagram.aoReceberMensagem(cenario.mensagem), true);
  verificar.equal(cenario.envios[0].files.length, 3);
  const postagem = cenario.dados.obter(ID_POSTAGEM);
  verificar.equal(postagem.idAutor, ID_AUTOR);
  verificar.equal(postagem.midias.length, 3);
  verificar.equal(postagem.midias[1].spoiler, true);
  verificar.equal(cenario.originalApagada(), true);
  verificar.ok(cenario.edicoes[0].components[0].toJSON().components.at(-1).components[0].custom_id.endsWith(ID_POSTAGEM));
  await cenario.instagram.aoReceberMensagem(cenario.mensagem);
  verificar.equal(cenario.envios.length, 1);
});

testar('legenda cl com foto no IG é publicação, não uma solicitação de limpeza', async () => {
  const cenario = prepararCenario({ salvar: false });
  cenario.mensagem.content = 'cl';
  verificar.equal(await cenario.instagram.aoReceberMensagem(cenario.mensagem), true);
  verificar.equal(cenario.dados.obter(ID_POSTAGEM).legenda, 'cl');
});

testar('ignora mídia fora do canal e mensagens de bots ou webhooks', async () => {
  const cenario = prepararCenario({ salvar: false });
  for (const extra of [{ channelId: 'outro' }, { guildId: 'outro' }, { author: { bot: true } }, { webhookId: 'webhook' }, { attachments: new Collection() }]) {
    verificar.equal(await cenario.instagram.aoReceberMensagem({ ...cenario.mensagem, ...extra }), false);
  }
  verificar.equal(cenario.envios.length, 0);
});

testar('falha de publicação, tipo inválido ou arquivo grande preservam o original', async () => {
  for (const tipo of ['rede', 'formato', 'tamanho']) {
    const cenario = prepararCenario({ salvar: false });
    if (tipo === 'rede') {
      const enviar = cenario.canal.send;
      cenario.canal.send = async resposta => { if (resposta.files) throw new Error('Indisponível'); return enviar(resposta); };
    } else if (tipo === 'formato') cenario.mensagem.attachments.first().name = 'arquivo.exe';
    else cenario.mensagem.attachments.first().size = 11 * 1024 * 1024;
    await cenario.instagram.aoReceberMensagem(cenario.mensagem);
    verificar.equal(cenario.originalApagada(), false);
    verificar.equal(cenario.dados.listar().length, 0);
    verificar.equal(cenario.avisos.length, 1);
  }
});

testar('falha ao salvar estado desfaz a publicação incompleta e preserva o original', async () => {
  const cenario = prepararCenario({ salvar: false });
  cenario.dados.salvar = () => { throw new Error('Disco indisponível'); };
  await cenario.instagram.aoReceberMensagem(cenario.mensagem);
  verificar.equal(cenario.originalApagada(), false);
  verificar.equal(cenario.postagemApagada(), true);
});

testar('curtidas simultâneas de pessoas diferentes são preservadas e um segundo clique remove a curtida', async () => {
  const cenario = prepararCenario();
  const primeira = cenario.interacao('curtir', { usuario: 'usuario1' });
  const segunda = cenario.interacao('curtir', { usuario: 'usuario2' });
  await Promise.all([cenario.instagram.aoInteragir(primeira.evento), cenario.instagram.aoInteragir(segunda.evento)]);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).curtidas.sort(), ['usuario1', 'usuario2']);
  await cenario.instagram.aoInteragir(cenario.interacao('curtir', { usuario: 'usuario1' }).evento);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).curtidas, ['usuario2']);
  verificar.equal(cenario.edicoes.at(-1).components[0].toJSON().components.at(-1).components[0].label, 'Curtir · 1');
});

testar('erro ao editar o card não confirma uma curtida que não foi exibida', async () => {
  const cenario = prepararCenario();
  cenario.publicada.edit = async () => { throw new Error('Sem acesso'); };
  const { evento, respostas } = cenario.interacao('curtir');
  await cenario.instagram.aoInteragir(evento);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).curtidas, []);
  verificar.equal(respostas.at(-1).flags, MessageFlags.Ephemeral);
});

testar('favoritos são privados, alternáveis e listam somente as escolhas de quem clicou', async () => {
  const cenario = prepararCenario();
  const { evento, respostas } = cenario.interacao('favoritar', { usuario: 'pessoa' });
  await cenario.instagram.aoInteragir(evento);
  verificar.equal(respostas[0].flags, MessageFlags.Ephemeral);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).favoritos, ['pessoa']);
  const lista = cenario.interacao('favoritos', { usuario: 'pessoa', id: '0' });
  await cenario.instagram.aoInteragir(lista.evento);
  verificar.match(lista.respostas[0].content, new RegExp(ID_POSTAGEM));
  const outra = cenario.interacao('favoritos', { usuario: 'outra', id: '0' });
  await cenario.instagram.aoInteragir(outra.evento);
  verificar.match(outra.respostas[0].content, /ainda não/);
  await cenario.instagram.aoInteragir(cenario.interacao('favoritar', { usuario: 'pessoa' }).evento);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).favoritos, []);
});

testar('somente o autor pode abrir configuração, editar ou excluir, inclusive via modal', async () => {
  const cenario = prepararCenario();
  for (const acao of ['configurar', 'editar', 'excluir', 'confirmar', 'legenda']) {
    const { evento, respostas } = cenario.interacao(acao, { usuario: 'intruso', modal: acao === 'legenda' });
    await cenario.instagram.aoInteragir(evento);
    verificar.match(respostas[0].content, /Somente o autor/);
  }
  verificar.equal(cenario.dados.obter(ID_POSTAGEM).legenda, 'Minha legenda');
  verificar.equal(cenario.postagemApagada(), false);
});

testar('autor abre o modal e salva ou remove a legenda preservando mídia e curtidas', async () => {
  const cenario = prepararCenario();
  const configurar = cenario.interacao('configurar');
  await cenario.instagram.aoInteragir(configurar.evento);
  verificar.equal(configurar.respostas[0].flags, MessageFlags.Ephemeral);
  const editar = cenario.interacao('editar');
  await cenario.instagram.aoInteragir(editar.evento);
  verificar.equal(editar.respostas[0].formulario.title, 'Editar legenda');
  for (const legenda of ['Nova legenda', '']) {
    await cenario.instagram.aoInteragir(cenario.interacao('legenda', { modal: true, legenda }).evento);
    verificar.equal(cenario.dados.obter(ID_POSTAGEM).legenda, legenda);
    verificar.equal(cenario.dados.obter(ID_POSTAGEM).midias[0].nome, 'foto.png');
  }
});

testar('excluir exige confirmação e remove a mensagem e os dados; cancelar mantém tudo', async () => {
  const cenario = prepararCenario();
  const excluir = cenario.interacao('excluir');
  await cenario.instagram.aoInteragir(excluir.evento);
  verificar.equal(cenario.postagemApagada(), false);
  verificar.equal(excluir.respostas[0].components[0].toJSON().components.length, 2);
  await cenario.instagram.aoInteragir(cenario.interacao('cancelar').evento);
  verificar.ok(cenario.dados.obter(ID_POSTAGEM));
  await cenario.instagram.aoInteragir(cenario.interacao('confirmar').evento);
  verificar.equal(cenario.postagemApagada(), true);
  verificar.equal(cenario.dados.obter(ID_POSTAGEM), null);
});

testar('não permite usar controles de uma postagem em outro canal', async () => {
  const cenario = prepararCenario();
  const { evento, respostas } = cenario.interacao('legenda', { modal: true });
  evento.channelId = 'outro';
  await cenario.instagram.aoInteragir(evento);
  verificar.match(respostas[0].content, /não está mais disponível/);
  verificar.equal(cenario.dados.obter(ID_POSTAGEM).legenda, 'Minha legenda');
});

testar('mensagem removida durante uma curtida não deixa postagem fantasma nos favoritos', async () => {
  const cenario = prepararCenario();
  cenario.publicada.edit = async () => { throw Object.assign(new Error('Mensagem apagada'), { code: 10008 }); };
  await cenario.instagram.aoInteragir(cenario.interacao('curtir').evento);
  verificar.equal(cenario.dados.obter(ID_POSTAGEM), null);
});

testar('exclusão manual de mensagem ou canal também limpa os dados da postagem', async () => {
  const cenario = prepararCenario();
  await cenario.instagram.aoExcluirMensagem({ id: ID_POSTAGEM });
  verificar.equal(cenario.dados.obter(ID_POSTAGEM), null);
  cenario.dados.salvar(postagemPadrao());
  await cenario.instagram.aoExcluirCanal({ id: 'canal-ig' });
  verificar.equal(cenario.dados.listar().length, 0);
});

testar('postagens, curtidas e favoritos sobrevivem ao reinício sem compartilhar objetos mutáveis', contexto => {
  const pasta = mkdtempSync(join(tmpdir(), 'bot-amigos-instagram-'));
  contexto.after(() => {
    verificar.equal(resolve(pasta, '..'), resolve(tmpdir()));
    verificar.ok(resolve(pasta).startsWith(join(resolve(tmpdir()), 'bot-amigos-instagram-')));
    rmSync(pasta, { recursive: true });
  });
  const caminho = join(pasta, 'instagram.json');
  const dados = criarDadosInstagram({ caminho });
  const postagem = postagemPadrao();
  postagem.curtidas = ['pessoa'];
  postagem.favoritos = ['outra'];
  dados.salvar(postagem);
  postagem.curtidas.push('não salva');
  const reiniciado = criarDadosInstagram({ caminho });
  verificar.deepEqual(reiniciado.obter(ID_POSTAGEM).curtidas, ['pessoa']);
  verificar.deepEqual(reiniciado.obter(ID_POSTAGEM).favoritos, ['outra']);
});
