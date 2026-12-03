import testar from 'node:test';
import verificar from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { criarControleBloqueios } from '../src/bloqueios.js';

function prepararArquivo(contexto) {
  const pasta = mkdtempSync(join(tmpdir(), 'bot-amigos-bloqueios-'));
  contexto.after(() => {
    const destino = resolve(pasta);
    const raiz = resolve(tmpdir());
    verificar.equal(resolve(destino, '..'), raiz);
    verificar.ok(destino.startsWith(join(raiz, 'bot-amigos-bloqueios-')));
    rmSync(destino, { recursive: true });
  });
  return join(pasta, 'bloqueios.json');
}

testar('bloqueio sobrevive ao reinício, expira em 10 minutos e é isolado por servidor e canal', contexto => {
  const caminho = prepararArquivo(contexto);
  let instante = 1000000;
  const agora = () => instante;
  const controle = criarControleBloqueios({ caminho, agora });
  controle.ativar('servidor', 'canal');
  const reiniciado = criarControleBloqueios({ caminho, agora });
  verificar.equal(reiniciado.obter('servidor', 'canal'), 1600000);
  verificar.equal(reiniciado.obter('outro', 'canal'), null);
  verificar.equal(reiniciado.obter('servidor', 'outro'), null);
  instante = 1600000;
  verificar.equal(reiniciado.obter('servidor', 'canal'), null);
  verificar.equal(criarControleBloqueios({ caminho, agora }).obter('servidor', 'canal'), null);
});

testar('remoção do canal elimina o bloqueio salvo sem afetar outros canais', contexto => {
  const caminho = prepararArquivo(contexto);
  const agora = () => 1000000;
  const controle = criarControleBloqueios({ caminho, agora });
  controle.ativar('servidor', 'canal');
  controle.ativar('servidor', 'outro');
  controle.remover('servidor', 'canal');
  const reiniciado = criarControleBloqueios({ caminho, agora });
  verificar.equal(reiniciado.obter('servidor', 'canal'), null);
  verificar.equal(reiniciado.obter('servidor', 'outro'), 1600000);
  verificar.deepEqual(JSON.parse(readFileSync(caminho, 'utf8')), { 'servidor:outro': 1600000 });
});

testar('arquivo corrompido não descarta silenciosamente os bloqueios', contexto => {
  const caminho = prepararArquivo(contexto);
  writeFileSync(caminho, '{inválido');
  verificar.throws(() => criarControleBloqueios({ caminho }), /Não foi possível carregar/);
});
