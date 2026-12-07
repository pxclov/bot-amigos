import testar from 'node:test';
import verificar from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { criarDadosOvocoins, contaOvocoins, creditarTempoCall, HORA_MS } from '../src/ovocoins-dados.js';
import { criarTempoOvocoins } from '../src/ovocoins-voz.js';

function pastaTemporaria(contexto) {
  const pasta = mkdtempSync(join(tmpdir(), 'bot-amigos-ovocoins-'));
  contexto.after(() => {
    verificar.equal(resolve(pasta, '..'), resolve(tmpdir()));
    verificar.ok(resolve(pasta).startsWith(join(resolve(tmpdir()), 'bot-amigos-ovocoins-')));
    rmSync(pasta, { recursive: true });
  });
  return pasta;
}

testar('ovocoins acumulam frações de hora entre sessões e persistem saldo e progresso', contexto => {
  const caminho = join(pastaTemporaria(contexto), 'saldo.json');
  const dados = criarDadosOvocoins({ caminho });
  creditarTempoCall(dados, [['a', HORA_MS / 2]]);
  verificar.equal(dados.conta('a').saldo, 0);
  const reiniciado = criarDadosOvocoins({ caminho });
  creditarTempoCall(reiniciado, [['a', HORA_MS / 2], ['b', HORA_MS * 2 + 15_000]]);
  verificar.equal(reiniciado.conta('a').saldo, 10);
  verificar.equal(reiniciado.conta('b').saldo, 20);
  verificar.equal(reiniciado.conta('b').tempoCallMs, HORA_MS * 2 + 15_000);
  const copia = reiniciado.conta('a'); copia.saldo = 9999;
  verificar.equal(reiniciado.conta('a').saldo, 10);
});

testar('ovocoins recusam saldo inválido, corrupção e falhas de disco sem mudar o saldo em memória', contexto => {
  const pasta = pastaTemporaria(contexto);
  const caminho = join(pasta, 'saldo.json');
  const dados = criarDadosOvocoins({ caminho });
  dados.alterar(estado => { contaOvocoins(estado, 'a').saldo = 200; });
  verificar.throws(() => dados.alterar(estado => { contaOvocoins(estado, 'a').saldo = -1; }), /Conta inválida/);
  verificar.equal(dados.conta('a').saldo, 200);
  // Uma pasta no lugar do arquivo temporário impede a próxima escrita.
  mkdirSync(`${caminho}.tmp`);
  verificar.throws(() => dados.alterar(estado => { contaOvocoins(estado, 'a').saldo += 10; }));
  verificar.equal(dados.conta('a').saldo, 200);
  verificar.equal(criarDadosOvocoins({ caminho }).conta('a').saldo, 200);
  writeFileSync(caminho, '{corrompido');
  verificar.throws(() => criarDadosOvocoins({ caminho }), /Não foi possível carregar/);
});

function estadoVoz(id, channelId = 'call', bot = false) {
  return { id, channelId, guild: { id: 'servidor' }, member: { user: { bot } }, selfDeaf: true, selfMute: true };
}

testar('tempo de call conta sozinho, mutado e ensurdecido, sem contar bots ou outro servidor', () => {
  const dados = criarDadosOvocoins(); let instante = 0;
  const tempo = criarTempoOvocoins({ dados, idServidor: 'servidor', agora: () => instante });
  tempo.iniciar([estadoVoz('a'), estadoVoz('bot', 'call', true), { ...estadoVoz('fora'), guild: { id: 'outro' } }]);
  instante = HORA_MS / 2;
  tempo.aoAtualizarVoz(estadoVoz('a'), estadoVoz('a', 'outra-call'));
  instante = HORA_MS;
  tempo.salvar(); tempo.salvar();
  verificar.equal(dados.conta('a').saldo, 10);
  verificar.equal(dados.conta('bot').saldo, 0);
  verificar.equal(dados.conta('fora').saldo, 0);
  tempo.aoAtualizarVoz(estadoVoz('a'), estadoVoz('a', null));
  instante += HORA_MS; tempo.salvar();
  verificar.equal(dados.conta('a').saldo, 10);
});

testar('pausar e reiniciar não paga tempo offline e retoma quem já estava em call', () => {
  const dados = criarDadosOvocoins(); let instante = 0;
  const tempo = criarTempoOvocoins({ dados, idServidor: 'servidor', agora: () => instante });
  tempo.iniciar([estadoVoz('a')]);
  instante += HORA_MS / 2; tempo.pausar();
  instante += 10 * HORA_MS;
  tempo.aoAtualizarVoz(estadoVoz('a'), estadoVoz('a'));
  tempo.salvar();
  verificar.equal(dados.conta('a').tempoCallMs, HORA_MS / 2);
  tempo.iniciar([estadoVoz('a')]);
  instante += HORA_MS / 2; tempo.salvar();
  verificar.equal(dados.conta('a').saldo, 10);
});

testar('falha de disco durante saída da call não deixa sessão contando após a saída', () => {
  const dados = criarDadosOvocoins(); let instante = 0;
  const tempo = criarTempoOvocoins({ dados, idServidor: 'servidor', agora: () => instante });
  tempo.iniciar([estadoVoz('a')]);
  const alterar = dados.alterar;
  dados.alterar = () => { throw new Error('Disco indisponível'); };
  instante += HORA_MS;
  verificar.throws(() => tempo.aoAtualizarVoz(estadoVoz('a'), estadoVoz('a', null)), /Disco/);
  dados.alterar = alterar;
  instante += HORA_MS; tempo.salvar();
  verificar.equal(dados.conta('a').tempoCallMs, 0);
});
