import testar from 'node:test';
import verificar from 'node:assert/strict';
import { criarMensagemBau } from '../src/ovocoins-baus.js';
import { criarComandosOvocoins } from '../src/ovocoins-comandos.js';
import { nomeCoin } from '../src/ovocoins-nome.js';

testar('sem TrocarNomeCoin, a moeda continua se chamando ovocoins', () => {
  verificar.equal(nomeCoin({}), 'ovocoins');
  verificar.equal(nomeCoin({ TrocarNomeCoin: '   ' }), 'ovocoins');
});

testar('TrocarNomeCoin muda o nome, em uma linha e com até 30 caracteres', () => {
  verificar.equal(nomeCoin({ TrocarNomeCoin: '  abigo\n coins ' }), 'abigo coins');
  verificar.equal(nomeCoin({ TrocarNomeCoin: 'x'.repeat(80) }).length, 30);
});

testar('baús e comandos usam o nome escolhido e não citam ovocoins', contexto => {
  const anterior = process.env.TrocarNomeCoin;
  contexto.after(() => { if (anterior === undefined) delete process.env.TrocarNomeCoin; else process.env.TrocarNomeCoin = anterior; });
  process.env.TrocarNomeCoin = 'abigocoins';
  const bau = { id: 'a', premio: 7, expiraEm: 0, idGanhador: null };
  for (const textos of [criarMensagemBau(bau), criarMensagemBau({ ...bau, idGanhador: 'b' }),
    criarComandosOvocoins().map(comando => comando.toJSON())]) {
    const json = JSON.stringify(textos);
    verificar.match(json, /abigocoins/);
    verificar.doesNotMatch(json, /ovocoins/);
  }
});
