import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, ComponentType, MessageFlags, ChannelType } from 'discord.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { criarComandoInstagram, registrarComandoInstagram } from '../src/instagram-comando.js';
import { criarInstagram } from '../src/instagram.js';
import { criarDadosInstagram } from '../src/instagram-dados.js';
import { criarCardInstagram, COR_INSTAGRAM } from '../src/instagram-visual.js';

const ID_POSTAGEM = '900000000000000001';
const ID_AUTOR = '800000000000000001';
const configuracao = { idServidor: 'servidor', idCanalInstagram: 'canal-ig', idCargoInstagram: 'cargo-ig' };

function postagemPadrao() {
  return { idMensagem: ID_POSTAGEM, idOrigem: '700000000000000001', idAutor: ID_AUTOR,
    idServidor: 'servidor', idCanal: 'canal-ig', legenda: 'Minha legenda', curtidas: [], favoritos: [],
    midias: [{ nome: 'foto.png', descricao: 'Uma foto', spoiler: false }] };
}

function prepararCenario({ salvar = true } = {}) {
  const dados = criarDadosInstagram();
  if (salvar) dados.salvar(postagemPadrao());
  const envios = [], edicoes = [], avisos = [], erros = [];
  let postagemApagada = false;
  const publicada = { id: ID_POSTAGEM,
    edit: async resposta => { for (const componente of resposta.components) componente.toJSON(); edicoes.push(resposta); },
    delete: async () => { postagemApagada = true; },
  };
  const canal = { id: 'canal-ig', guildId: 'servidor', type: ChannelType.GuildText, send: async resposta => {
    if (!resposta.files) { avisos.push(resposta); return {}; }
    for (const componente of resposta.components) componente.toJSON();
    envios.push(resposta);
    return publicada;
  }, messages: { fetch: async () => publicada, delete: async () => { postagemApagada = true; } } };
  const mensagem = { id: '700000000000000001', guildId: 'servidor', channelId: 'canal-ig', guild: {},
    author: { id: ID_AUTOR, bot: false }, content: 'Legenda da mídia', channel: canal,
    attachments: new Collection([['arquivo', { name: 'foto.png', url: 'https://cdn.discordapp.com/attachments/foto.png',
      size: 1000, contentType: 'image/png', spoiler: false }]]),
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
  function comando({ cargo = true } = {}) {
    const { evento, respostas } = interacao('publicar');
    evento.id = mensagem.id;
    evento.commandName = 'ig';
    evento.isChatInputCommand = () => true;
    evento.channelId = 'canal-cmd';
    evento.channel = { send: async () => { throw new Error('Não deve enviar no CMD'); } };
    evento.guild = {
      members: { fetch: async parametros => {
        verificar.deepEqual(parametros, { user: ID_AUTOR, force: true });
        return { roles: { cache: new Set(cargo ? ['cargo-ig'] : []) } };
      } },
      channels: { fetch: async id => { verificar.equal(id, 'canal-ig'); return canal; } },
    };
    evento.options = {
      getAttachment: nome => [...mensagem.attachments.values()][nome === 'midia' ? 0 : Number(nome.slice(5)) - 1] ?? null,
      getString: () => mensagem.content,
    };
    return { evento, respostas };
  }
  return { dados, instagram, mensagem, canal, publicada, envios, edicoes, avisos, erros, interacao, comando,
    postagemApagada: () => postagemApagada };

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

testar('/ig registra mídia opcional, legenda limitada e até dez mídias', async () => {
  const comando = criarComandoInstagram().toJSON();
  verificar.equal(comando.name, 'ig');
  verificar.equal(comando.options[0].required, false);
  verificar.equal(comando.options[0].type, 11);
  verificar.equal(comando.options[1].max_length, 2000);
  verificar.equal(comando.options.filter(opcao => opcao.type === 11).length, 10);
  let registrado;
  await registrarComandoInstagram({ guilds: { fetch: async id => {
    verificar.equal(id, 'servidor');
    return { commands: { create: async dados => { registrado = dados; } } };
  } } }, configuracao);
  verificar.deepEqual(registrado, comando);
});

testar('/ig publica foto, GIF e vídeo no IG a partir do CMD e confirma em privado sem duplicar', async () => {
  const cenario = prepararCenario({ salvar: false });
  const midias = [['foto.png', 'image/png'], ['animacao.gif', 'image/gif'], ['video.mp4', 'video/mp4']];
  cenario.mensagem.attachments = new Collection(midias.map(([name, contentType], indice) => [String(indice),
    { name, contentType, size: 1000, url: `https://cdn.discordapp.com/attachments/${name}`, spoiler: indice === 1 }]));
  const { evento, respostas } = cenario.comando();
  let apagadas = 0;
  evento.mensagemComando = { delete: async () => { apagadas++; } };
  await cenario.instagram.aoPublicar(evento);
  verificar.equal(cenario.envios[0].files.length, 3);
  const postagem = cenario.dados.obter(ID_POSTAGEM);
  verificar.equal(postagem.idAutor, ID_AUTOR);
  verificar.equal(postagem.idCanal, 'canal-ig');
  verificar.equal(postagem.midias.length, 3);
  verificar.equal(postagem.midias[1].spoiler, true);
  verificar.equal(respostas[0].flags, MessageFlags.Ephemeral);
  verificar.match(respostas.at(-1).content, new RegExp(`canal-ig/${ID_POSTAGEM}`));
  verificar.ok(cenario.edicoes[0].components[0].toJSON().components.at(-1).components[0].custom_id.endsWith(ID_POSTAGEM));
  verificar.equal(apagadas, 1);
  await cenario.instagram.aoPublicar(cenario.comando().evento);
  verificar.equal(cenario.envios.length, 1);
});

testar('/ig recusa membro sem cargo mesmo com administrador ou cargo antigo no cache', async () => {
  const cenario = prepararCenario({ salvar: false });
  const { evento, respostas } = cenario.comando({ cargo: false });
  evento.member = { roles: { cache: new Set(['cargo-ig']) } };
  evento.memberPermissions = { has: () => true };
  await cenario.instagram.aoPublicar(evento);
  verificar.match(respostas.at(-1).content, /Somente membros com o cargo/);
  verificar.equal(cenario.envios.length, 0);
  verificar.equal(cenario.dados.listar().length, 0);
});

testar('/ig não publica em DM, em outro servidor ou em destino incorreto', async () => {
  for (const tipo of ['dm', 'servidor', 'destino']) {
    const cenario = prepararCenario({ salvar: false });
    const { evento, respostas } = cenario.comando();
    if (tipo === 'dm') { evento.guildId = null; evento.guild = null; }
    if (tipo === 'servidor') evento.guildId = 'outro';
    if (tipo === 'destino') cenario.canal.guildId = 'outro';
    await cenario.instagram.aoPublicar(evento);
    verificar.equal(cenario.envios.length, 0);
    verificar.ok(respostas.length);
  }
});

testar('/ig trata cl como legenda e aceita legenda vazia', async () => {
  for (const legenda of ['cl', null]) {
    const cenario = prepararCenario({ salvar: false });
    cenario.mensagem.content = legenda;
    await cenario.instagram.aoPublicar(cenario.comando().evento);
    verificar.equal(cenario.dados.obter(ID_POSTAGEM).legenda, legenda ?? '');
  }
});

testar('/ig informa falhas de rede, formato, tamanho e legenda sem registrar postagem', async () => {
  for (const tipo of ['rede', 'formato', 'tamanho', 'legenda', 'cargo']) {
    const cenario = prepararCenario({ salvar: false });
    const { evento, respostas } = cenario.comando();
    if (tipo === 'rede') cenario.canal.send = async () => { throw new Error('Indisponível'); };
    if (tipo === 'formato') cenario.mensagem.attachments.first().name = 'arquivo.exe';
    if (tipo === 'tamanho') cenario.mensagem.attachments.first().size = 11 * 1024 * 1024;
    if (tipo === 'legenda') cenario.mensagem.content = 'a'.repeat(2001);
    if (tipo === 'cargo') evento.guild.members.fetch = async () => { throw new Error('Indisponível'); };
    await cenario.instagram.aoPublicar(evento);
    verificar.equal(cenario.dados.listar().length, 0);
    verificar.match(respostas.at(-1).content, { formato: /Envie até 10 fotos/, tamanho: /até 10 MB/, legenda: /até 2\.000/ }[tipo] ?? /Não consegui publicar/);
  }
});

testar('/ig desfaz publicação incompleta quando não consegue salvar os dados', async () => {
  const cenario = prepararCenario({ salvar: false });
  cenario.dados.salvar = () => { throw new Error('Disco indisponível'); };
  await cenario.instagram.aoPublicar(cenario.comando().evento);
  verificar.equal(cenario.postagemApagada(), true);
});

testar('/ig preserva uma postagem salva se a confirmação privada falhar', async () => {
  const cenario = prepararCenario({ salvar: false });
  const { evento } = cenario.comando();
  evento.editReply = async () => { throw new Error('Interação expirada'); };
  await cenario.instagram.aoPublicar(evento);
  verificar.ok(cenario.dados.obter(ID_POSTAGEM));
  verificar.equal(cenario.postagemApagada(), false);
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

testar('coração alterna contorno/preenchido pelo total e estrela privada acompanha cada favorito', async () => {
  const cenario = prepararCenario();
  const arquivos = ['instagram', 'coracao', 'coracao_cheio', 'estrela', 'estrela_cheia', 'martelo'];
  const emojis = new Collection(arquivos.map((arquivo, indice) => [arquivo,
    { id: String(123456789012345670n + BigInt(indice)), name: `ig_${arquivo}_rosa` }]));
  await cenario.instagram.preparar({
    guilds: { fetch: async () => ({ commands: { create: async () => {} } }) },
    application: { emojis: { fetch: async () => emojis } },
  });
  for (const [usuario, esperado] of [['a', 'coracao_cheio'], ['b', 'coracao_cheio'], ['a', 'coracao_cheio'], ['b', 'coracao']]) {
    await cenario.instagram.aoInteragir(cenario.interacao('curtir', { usuario }).evento);
    const botoes = cenario.edicoes.at(-1).components[0].toJSON().components.at(-1).components;
    verificar.equal(botoes[0].emoji.id, emojis.get(esperado).id);
    verificar.equal(botoes[1].emoji.id, emojis.get('estrela').id);
  }
  for (const [usuario, esperado] of [['a', 'estrela_cheia'], ['b', 'estrela_cheia'], ['a', 'estrela']]) {
    const { evento, respostas } = cenario.interacao('favoritar', { usuario });
    await cenario.instagram.aoInteragir(evento);
    verificar.equal(respostas[0].flags, MessageFlags.Ephemeral);
    const indicador = respostas.at(-1).components[0].toJSON().components[0];
    verificar.equal(indicador.emoji.id, emojis.get(esperado).id);
    verificar.equal(indicador.disabled, true);
  }
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).favoritos, ['b']);
});

testar('favoritos são privados, alternáveis e listam somente as escolhas de quem clicou', async () => {
  const cenario = prepararCenario();
  const { evento, respostas } = cenario.interacao('favoritar', { usuario: 'pessoa' });
  await cenario.instagram.aoInteragir(evento);
  verificar.equal(respostas[0].flags, MessageFlags.Ephemeral);
  verificar.deepEqual(cenario.dados.obter(ID_POSTAGEM).favoritos, ['pessoa']);
  verificar.equal(respostas.at(-1).components[0].toJSON().components[0].emoji.name, '⭐');
  verificar.equal(cenario.edicoes.length, 0);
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
