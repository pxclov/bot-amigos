import testar from 'node:test';
import verificar from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { lerConfiguracao } from '../src/config.js';
import { IDS } from './apoio/discord-falso.js';

const ECONOMIA = /ovocoin|ATIVAR_OVO|ID_CANAL_BAUS|TrocarNomeCoin|idCanalBaus|r!saldo|r!cargo\b/i;
const raiz = fileURLToPath(new URL('../', import.meta.url));

testar('nenhum arquivo do bot, exemplo ou documentação cita a economia', () => {
  const arquivos = [...readdirSync(join(raiz, 'src')).map(nome => join('src', nome)),
    ...readdirSync(join(raiz, 'scripts')).map(nome => join('scripts', nome)), 'README.md', '.env.example', 'package.json'];
  for (const arquivo of arquivos) {
    verificar.doesNotMatch(arquivo, ECONOMIA);
    verificar.doesNotMatch(readFileSync(join(raiz, arquivo), 'utf8'), ECONOMIA, arquivo);
  }
});

testar('variáveis antigas da economia que ficaram na hospedagem são ignoradas', () => {
  const ambiente = { TOKEN_DISCORD: 't', ID_SERVIDOR: IDS.servidor, ATIVAR_CARGO_AUTOMATICO: 'false', ATIVAR_LOGS: 'false', ATIVAR_INSTAGRAM: 'false' };
  verificar.deepEqual(lerConfiguracao({ ...ambiente, ATIVAR_OVOCOINS: 'true', ID_CANAL_BAUS: 'x', TrocarNomeCoin: 'y' }), lerConfiguracao(ambiente));
});

testar('src/index.js inicia sem a economia, usa o Instagram público, não manda logs para canal público e responde aos comandos', async contexto => {
  const pasta = mkdtempSync(join(tmpdir(), 'reffgirls-inicio-'));
  contexto.after(() => rmSync(pasta, { recursive: true, force: true }));
  // Um arquivo de saldos inválido só passaria despercebido se ninguém o ler.
  mkdirSync(join(pasta, 'dados'));
  const saldos = join(pasta, 'dados', `ovocoins-${IDS.servidor}.json`);
  writeFileSync(saldos, 'histórico');
  const { stdout } = await promisify(execFile)(process.execPath,
    ['--import', new URL('./apoio/iniciar-sem-rede.js', import.meta.url).href, join(raiz, 'src', 'index.js')],
    { cwd: pasta, timeout: 30_000, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TOKEN_DISCORD: 'token-de-teste',
      ID_SERVIDOR: IDS.servidor, ATIVAR_CARGO_AUTOMATICO: 'false', ATIVAR_LOGS: 'true', ID_CANAL_SAIDA: '110000000000000004', ID_CANAL_MENSAGENS: '110000000000000005', ATIVAR_LOGS_VOZ: 'false',
      ATIVAR_LOGS_LIMPEZA: 'false', ATIVAR_INSTAGRAM: 'true', ID_CARGO_INSTAGRAM: IDS.cargoComum, ATIVAR_OVOCOINS: 'true' } });
  const resultado = JSON.parse(stdout.slice(stdout.indexOf('RESULTADO ') + 'RESULTADO '.length));
  verificar.ok(resultado.logs.some(linha => /reffgirls conectado como/.test(linha)), resultado.logs.join('\n'));
  verificar.ok(resultado.logs.includes(`Canal Instagram: ${resultado.canais.insta}`));
  verificar.doesNotMatch(resultado.logs.join('\n'), ECONOMIA);
  verificar.deepEqual(resultado.mensagens, [resultado.canais.privado]);
  verificar.ok(resultado.erros.some(erro => erro.includes(resultado.canais.publico) && /@everyone/.test(erro)));
  verificar.ok(resultado.erros.some(erro => /saida/.test(erro) && erro.includes(resultado.canais.publicoPorId) && /@everyone/.test(erro)));
  verificar.equal(resultado.criados, 0);
  verificar.equal(resultado.alteracoes, 0);
  verificar.equal(readFileSync(saldos, 'utf8'), 'histórico');

  const { comandos, canais } = resultado;
  const registros = `/channels/${canais.mensagens}/messages`;
  verificar.deepEqual([comandos.editada, comandos.apagada].map(lista => lista.map(({ rota, body }) => [rota, body.embeds[0].title])),
    [[[registros, '📋 Mensagem editada']], [[registros, '📋 Mensagem apagada']]]);
  // TXT, exclusões e resumo, sem um log para cada mensagem que a própria limpeza apagou.
  verificar.deepEqual(comandos.limpeza.map(({ method, rota }) => method === 'POST' && rota === registros ? 'registro' : 'exclusão').filter((item, i, lista) => item !== lista[i - 1]),
    ['registro', 'exclusão', 'registro']);
  verificar.deepEqual(readdirSync(join(pasta, 'dados', 'temporarios-limpeza')), []);

  const [ajuda] = comandos.ajuda;
  verificar.deepEqual([comandos.ajuda.length, ajuda.rota], [1, `/channels/${canais.publico}/messages`]);
  verificar.deepEqual(ajuda.body.message_reference, { message_id: '500000000000000001', fail_if_not_exists: false });
  verificar.deepEqual(ajuda.body.allowed_mentions, { parse: [], replied_user: false });
  verificar.deepEqual(comandos.backup.map(({ method, body }) => [method, body.message_reference?.message_id]),
    [['POST', '500000000000000002'], ['PATCH', undefined]]);
  verificar.equal(comandos.backup[0].body.content, 'Processando…');
  verificar.match(comandos.backup[1].body.content, /Nenhum canal nesta lista/);
  verificar.deepEqual(comandos.nuke.map(({ method, body }) => [method, body.components[0].components.map(botao => botao.label)]),
    [['POST', ['Apagar histórico', 'Cancelar']]]);
  verificar.deepEqual(comandos.cancelado, []);
  const [clone, posicao, exclusao, aviso] = comandos.confirmado;
  verificar.equal(comandos.confirmado.length, 4);
  verificar.deepEqual([clone.method, clone.body.name], ['POST', '・bans']);
  verificar.equal(posicao.method, 'PATCH');
  verificar.deepEqual([exclusao.method, exclusao.rota], ['DELETE', `/channels/${canais.publico}`]);
  verificar.match(aviso.body.content, /Canal recriado/);
  verificar.notEqual(aviso.rota, `/channels/${canais.publico}/messages`);
});
