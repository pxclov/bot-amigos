import testar from 'node:test';
import verificar from 'node:assert/strict';
import { ChannelType, MessageFlags } from 'discord.js';
import { criarDadosOvocoins } from '../src/ovocoins-dados.js';
import { criarBausOvocoins, criarMensagemBau } from '../src/ovocoins-baus.js';

function cenario() {
  const dados = criarDadosOvocoins(); const envios = [], edicoes = [], erros = [];
  let instante = 1_000_000, excluidas = 0;
  const canal = { id: 'sms', guildId: 'servidor', type: ChannelType.GuildText,
    send: async resposta => { envios.push(resposta); return { id: `mensagem${envios.length}`, delete: async () => { excluidas++; } }; },
    messages: { edit: async (id, resposta) => edicoes.push({ id, resposta }) },
  };
  const cliente = { channels: { fetch: async () => canal } };
  const dependencias = { dados, configuracao: { idServidor: 'servidor', idCanalBaus: 'sms' },
    registrarErro: (...valores) => erros.push(valores), agora: () => instante,
    sortear: (minimo, maximo) => { verificar.ok(maximo > minimo); return minimo; } };
  const baus = criarBausOvocoins(dependencias);
  function interacao(usuario) {
    const respostas = []; const bau = dados.ler().bau;
    const evento = { isButton: () => true, customId: `ovo:bau:${bau.id}`, guildId: 'servidor', channelId: 'sms',
      user: { id: usuario, bot: false }, message: { id: bau.idMensagem }, client: cliente,
      deferReply: async resposta => respostas.push(resposta), editReply: async resposta => respostas.push(resposta) };
    return { evento, respostas };
  }
  return { dados, baus, cliente, canal, envios, edicoes, erros, dependencias, interacao,
    avancar: ms => { instante += ms; }, excluidas: () => excluidas };
}

testar('baús aguardam intervalo de 30–60 minutos e usam prêmio dentro de 5–20', async () => {
  const c = cenario(); await c.baus.iniciar(c.cliente);
  await c.baus.verificar(c.cliente); verificar.equal(c.envios.length, 0);
  c.avancar(30 * 60_000); await c.baus.verificar(c.cliente);
  const bau = c.dados.ler().bau;
  verificar.equal(c.envios.length, 1);
  verificar.equal(bau.premio, 5);
  verificar.equal(bau.idCanal, 'sms');
  verificar.equal(c.envios[0].enforceNonce, true);
  const visual = criarMensagemBau(bau);
  verificar.ok(visual.embeds[0].toJSON().description.includes('5 e 20'));
  verificar.equal(visual.components[0].toJSON().components[0].disabled, false);
  // Exercita também os limites superiores inclusivos.
  const maximos = criarBausOvocoins({ ...c.dependencias, sortear: (_, maximo) => maximo - 1 });
  c.avancar(30 * 60_000); await maximos.verificar(c.cliente);
  verificar.equal(c.dados.ler().bau.premio, 20);
  verificar.equal(c.dados.ler().proximoBauEm, 1_000_000 + 120 * 60_000);
});

testar('cliques simultâneos têm um único vencedor, inclusive após reiniciar e clicar de novo', async () => {
  const c = cenario(); await c.baus.iniciar(c.cliente); c.avancar(30 * 60_000); await c.baus.verificar(c.cliente);
  const a = c.interacao('a'), b = c.interacao('b');
  await Promise.all([c.baus.aoAbrir(a.evento), c.baus.aoAbrir(b.evento)]);
  verificar.equal(c.dados.conta('a').saldo + c.dados.conta('b').saldo, 5);
  verificar.equal(a.respostas[0].flags, MessageFlags.Ephemeral);
  verificar.equal(c.edicoes.at(-1).resposta.components[0].toJSON().components[0].disabled, true);
  const reiniciado = criarBausOvocoins(c.dependencias);
  await reiniciado.iniciar(c.cliente); await reiniciado.aoAbrir(c.interacao('a').evento);
  verificar.equal(c.dados.conta('a').saldo + c.dados.conta('b').saldo, 5);
});

testar('baú expirado, botão copiado, outro canal/servidor e bot não ganham moedas', async () => {
  for (const tipo of ['expirado', 'copiado', 'canal', 'servidor', 'bot']) {
    const c = cenario(); await c.baus.iniciar(c.cliente); c.avancar(30 * 60_000); await c.baus.verificar(c.cliente);
    const { evento } = c.interacao('a');
    if (tipo === 'expirado') c.avancar(30 * 60_000);
    if (tipo === 'copiado') evento.message.id = 'copia';
    if (tipo === 'canal') evento.channelId = 'outro';
    if (tipo === 'servidor') evento.guildId = 'outro';
    if (tipo === 'bot') evento.user.bot = true;
    await c.baus.aoAbrir(evento); verificar.equal(c.dados.conta('a').saldo, 0);
  }
});

testar('falha ao editar o baú não duplica pagamento e falha ao persistir não paga', async () => {
  const c = cenario(); await c.baus.iniciar(c.cliente); c.avancar(30 * 60_000); await c.baus.verificar(c.cliente);
  c.canal.messages.edit = async () => { throw new Error('Sem acesso'); };
  const alterar = c.dados.alterar;
  c.dados.alterar = () => { throw new Error('Disco indisponível'); };
  await verificar.rejects(c.baus.aoAbrir(c.interacao('a').evento), /Disco/);
  verificar.equal(c.dados.conta('a').saldo, 0);
  c.dados.alterar = alterar;
  await c.baus.aoAbrir(c.interacao('a').evento); await c.baus.aoAbrir(c.interacao('b').evento);
  verificar.equal(c.dados.conta('a').saldo, 5); verificar.equal(c.dados.conta('b').saldo, 0);
});

testar('reinício após prazo vencido agenda novo intervalo sem disparar baús acumulados', async () => {
  const c = cenario(); await c.baus.iniciar(c.cliente); c.avancar(24 * 60 * 60_000);
  const reiniciado = criarBausOvocoins(c.dependencias);
  await reiniciado.iniciar(c.cliente); await reiniciado.verificar(c.cliente);
  verificar.equal(c.envios.length, 0);
  c.avancar(30 * 60_000); await reiniciado.verificar(c.cliente); verificar.equal(c.envios.length, 1);
});

testar('falha no envio não cria chuva de baús nem deixa card incompleto pagando moedas', async () => {
  const c = cenario(); await c.baus.iniciar(c.cliente); c.avancar(30 * 60_000);
  c.canal.send = async () => { throw new Error('Envio falhou'); };
  await verificar.rejects(c.baus.verificar(c.cliente), /Envio/);
  await c.baus.verificar(c.cliente);
  verificar.equal(c.dados.ler().bau.idMensagem, null);
  const reiniciado = criarBausOvocoins(c.dependencias); await reiniciado.iniciar(c.cliente);
  verificar.equal(c.dados.ler().bau, null);
});
