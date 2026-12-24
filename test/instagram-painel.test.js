import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, Collection, ComponentType, MessageFlags } from 'discord.js';
import { criarInstagram } from '../src/instagram.js';
import { criarDadosInstagram } from '../src/instagram-dados.js';

const configuracao = { idServidor: 'servidor', idCanalInstagram: 'canal-ig', idCargoInstagram: 'cargo-ig' };

function cenario({ cargo = true, prazoPainel } = {}) {
  const dados = criarDadosInstagram(), paineis = [], convites = [], apagadas = [], postagens = [], avisos = [], erros = [];
  const estado = { cargo };
  const canalIg = { id: 'canal-ig', guildId: 'servidor', type: ChannelType.GuildText, send: async resposta => {
    postagens.push(resposta);
    return { id: `post-${postagens.length}`, edit: async () => {}, delete: async () => {} };
  } };
  const guild = { members: { fetch: async () => ({ roles: { cache: new Set(estado.cargo ? ['cargo-ig'] : []) } }) },
    channels: { fetch: async () => canalIg } };
  const canalCmd = { id: 'cmd', send: async resposta => {
    if (!resposta.components) { avisos.push(resposta.content); return {}; }
    const convite = { resposta, id: resposta.components[0].toJSON().components[0].custom_id };
    convites.push(convite);
    return { delete: async () => apagadas.push(convite.id) };
  } };
  const instagram = criarInstagram({ configuracao, dados, prazoPainel, registrarErro: (...erro) => erros.push(erro) });
  let contador = 0;
  const enviarComando = (usuario = 'autor', legenda = null) => instagram.aoPublicar({ id: `cmd-${++contador}`,
    mensagemComando: { delete: async () => apagadas.push('r!ig') }, guildId: 'servidor', guild,
    user: { id: usuario }, channel: canalCmd, commandName: 'ig', isChatInputCommand: () => true,
    options: { getAttachment: () => null, getString: () => legenda } });
  let painelAtual;
  async function abrir() {
    await enviarComando();
    if (convites.length) return interagir(convites.at(-1).id);
  }
  async function interagir(customId, { usuario = 'autor', values, legenda } = {}) {
    const respostas = [];
    const registrar = tipo => async resposta => {
      evento.replied = true;
      respostas.push({ tipo, resposta });
      if (tipo === 'reply' && resposta.components) { painelAtual = { envio: resposta, versoes: [] }; paineis.push(painelAtual); }
      if (tipo !== 'modal' && resposta.components) { evento.painel = painelAtual; painelAtual.versoes.push(resposta.components[0].toJSON()); }
    };
    const evento = { customId, guildId: 'servidor', channelId: 'cmd', user: { id: usuario }, values, replied: false,
      isButton: () => customId.includes('desistir'), isModalSubmit: () => legenda !== undefined,
      fields: { getTextInputValue: () => legenda }, reply: registrar('reply'),
      editReply: async nova => { evento.painel.versoes.push(nova.components[0].toJSON()); }, update: registrar('update'), showModal: registrar('modal') };
    await instagram.aoInteragir(evento);
    return respostas[0];
  }
  const enviarMidia = (extra = {}) => instagram.aoReceberMensagem({ id: `midia-${++contador}`, delete: async () => apagadas.push('midia'), guildId: 'servidor', guild, channelId: 'cmd',
    author: { id: 'autor', bot: false }, content: '', attachments: new Collection([['1', { name: 'foto.png', size: 1000,
      contentType: 'image/png', url: 'https://cdn.discordapp.com/foto.png' }]]), ...extra });
  const menu = painel => painel.versoes.at(-1).components.flatMap(item => item.components ?? []).find(item => item.type === ComponentType.StringSelect);
  const texto = componentes => componentes.components.filter(item => item.content).map(item => item.content).join('\n');
  return { dados, convites, apagadas, enviarComando, paineis, postagens, avisos, erros, estado, abrir, interagir, enviarMidia, menu, texto };
}

testar('r!ig mostra só um botão; o clique do autor abre o painel privado e limpa o chat', async () => {
  const c = cenario();
  await c.enviarComando();
  verificar.equal(c.paineis.length, 0);
  verificar.deepEqual(c.apagadas, []);
  const intruso = await c.interagir(c.convites[0].id, { usuario: 'outro' });
  verificar.equal(intruso.resposta.flags, MessageFlags.Ephemeral);
  verificar.match(intruso.resposta.content, /Só quem abriu/);
  await c.interagir(c.convites[0].id);
  verificar.deepEqual(c.apagadas.sort(), [c.convites[0].id, 'r!ig'].sort());
  verificar.equal(c.paineis.length, 1);
  verificar.equal(c.paineis[0].envio.flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  verificar.equal(c.paineis[0].envio.files, undefined);
  verificar.equal(c.paineis[0].versoes[0].components.some(item => item.type === ComponentType.MediaGallery), false);
  verificar.deepEqual(c.menu(c.paineis[0]).options.map(opcao => opcao.value), ['legenda', 'sem', 'cancelar']);
  verificar.equal(c.postagens.length, 0);
});

testar('legenda escrita ou em branco leva à mídia, que é publicada no insta', async () => {
  for (const legenda of ['Minha legenda', '']) {
    const c = cenario();
    await c.abrir();
    const idMenu = c.menu(c.paineis[0]).custom_id;
    const modal = await c.interagir(idMenu, { values: ['legenda'] });
    verificar.equal(modal.tipo, 'modal');
    const formulario = modal.resposta.toJSON();
    verificar.equal(formulario.components[0].components[0].required, false);
    verificar.notEqual(c.menu(c.paineis[0]).custom_id, idMenu); // Menu liberado para escolher de novo.
    const envio = await c.interagir(formulario.custom_id, { legenda });
    verificar.equal(envio.tipo, 'update');
    verificar.match(c.texto(envio.resposta.components[0].toJSON()), /mande aqui no chat/);
    await c.enviarMidia();
    verificar.equal(c.postagens.length, 1);
    verificar.equal(c.dados.obter('post-1').legenda, legenda);
    verificar.equal(c.dados.obter('post-1').idAutor, 'autor');
    verificar.match(c.texto(c.paineis[0].versoes.at(-1)), /Postado! .*canal-ig\/post-1/);
    verificar.equal(c.apagadas.filter(item => item === 'midia').length, 1);
    await c.enviarMidia();
    verificar.equal(c.postagens.length, 1);
  }
});

testar('só publica mídia de quem abriu, no mesmo canal e depois da legenda', async () => {
  const c = cenario();
  await c.abrir();
  await c.enviarMidia();
  verificar.equal(c.postagens.length, 0);
  const intruso = await c.interagir(c.menu(c.paineis[0]).custom_id, { usuario: 'outro', values: ['sem'] });
  verificar.match(intruso.resposta.content, /Só quem abriu/);
  await c.interagir(c.menu(c.paineis[0]).custom_id, { values: ['sem'] });
  await c.enviarMidia({ author: { id: 'outro', bot: false } });
  await c.enviarMidia({ channelId: 'outro-canal' });
  await c.enviarMidia({ attachments: new Collection(), content: 'oi' });
  await c.enviarMidia({ content: 'r!ig' });
  verificar.equal(c.postagens.length, 0);
  await Promise.all([c.enviarMidia(), c.enviarMidia()]);
  verificar.equal(c.postagens.length, 1);
});

testar('arquivo inválido explica o motivo e permite mandar outro sem perder a legenda', async () => {
  const c = cenario();
  await c.abrir();
  await c.interagir('ig:rascunho:cmd-1', { legenda: 'guardada' });
  await c.enviarMidia({ attachments: new Collection([['1', { name: 'nota.txt', size: 10, contentType: 'text/plain' }]]) });
  verificar.match(c.texto(c.paineis[0].versoes.at(-1)), /Envie até 10 fotos[^]*guardada/);
  verificar.equal(c.apagadas.includes('midia'), false); // Falhou: a mídia fica no chat.
  await c.enviarMidia();
  verificar.equal(c.dados.obter('post-1').legenda, 'guardada');
});

testar('sem o cargo não abre o painel, e perder o cargo no meio impede a postagem', async () => {
  const sem = cenario({ cargo: false });
  await sem.abrir();
  verificar.equal(sem.paineis.length, 0);
  verificar.match(sem.avisos[0], /Somente membros com o cargo/);
  const perdeu = cenario();
  await perdeu.abrir();
  await perdeu.interagir('ig:painel:cmd-1:0', { values: ['sem'] });
  perdeu.estado.cargo = false;
  await perdeu.enviarMidia();
  verificar.equal(perdeu.postagens.length, 0);
});

testar('cancelar, abrir outro painel e deixar o tempo acabar encerram o anterior', async () => {
  const c = cenario();
  await c.abrir();
  await c.abrir();
  verificar.match(c.texto(c.paineis[0].versoes.at(-1)), /outro painel/);
  verificar.match((await c.interagir('ig:painel:cmd-1:0', { values: ['sem'] })).resposta.content, /não está mais ativo/);
  await c.interagir('ig:painel:cmd-2:0', { values: ['sem'] });
  verificar.match(c.texto((await c.interagir('ig:desistir:cmd-2')).resposta.components[0].toJSON()), /cancelada/);
  await c.enviarMidia();
  verificar.equal(c.postagens.length, 0);
  const vencido = cenario({ prazoPainel: 5 });
  await vencido.abrir();
  await new Promise(resolver => setTimeout(resolver, 40));
  verificar.match(vencido.texto(vencido.paineis[0].versoes.at(-1)), /tempo acabou/);
  const ignorado = cenario({ prazoPainel: 5 });
  await ignorado.enviarComando();
  await new Promise(resolver => setTimeout(resolver, 40));
  verificar.deepEqual(ignorado.apagadas.sort(), [ignorado.convites[0].id, 'r!ig'].sort());
});

testar('falha ao apagar a mídia não desfaz a postagem e é avisada no painel', async () => {
  const c = cenario();
  await c.abrir();
  await c.interagir('ig:painel:cmd-1:0', { values: ['sem'] });
  await c.enviarMidia({ delete: async () => { throw new Error('Sem permissão'); } });
  verificar.ok(c.dados.obter('post-1'));
  verificar.match(c.texto(c.paineis[0].versoes.at(-1)), /Não consegui apagar[^]*Postado!/);
  verificar.equal(c.erros.length, 1);
});
