// Liga os logs e o Instagram do reffgirls no .env, sem mostrar o token.
// Uso, na pasta do bot: node scripts/ligar-logs-ig.js member
// O nome é o do cargo que pode usar r!ig, como aparece em dados/servidor.json.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { lerConfiguracao } from '../src/config.js';

const caminho = nome => fileURLToPath(new URL(`../${nome}`, import.meta.url));

try {
  const nomeCargo = process.argv[2]?.trim();
  if (!nomeCargo) throw new Error('Informe o cargo: node scripts/ligar-logs-ig.js member');
  const servidor = JSON.parse(readFileSync(caminho('dados/servidor.json'), 'utf8'));
  const cargos = servidor.cargos.filter(cargo => !cargo.deBot && cargo.nome.toLowerCase() === nomeCargo.toLowerCase());
  if (cargos.length !== 1) throw new Error(`Encontrei ${cargos.length} cargos com o nome ${nomeCargo}.`);

  const ajustes = {
    ATIVAR_LOGS: 'true',
    ID_CANAL_ENTRADA: '1585734106090573955',
    ID_CANAL_SAIDA: '1585734125753737266',
    ID_CANAL_ENTRADA_CALL: '1585734263268180212',
    ID_CANAL_SAIDA_CALL: '1585734301872423014',
    ID_CANAL_MODERACAO: '1585734429014491149',
    ID_CANAL_CONVITE: '1585734195358072832',
    ID_CANAL_MENSAGENS: '1585916925861568582',
    // O servidor não tem canais para mute e limpeza.
    ATIVAR_LOGS_VOZ: 'false',
    ATIVAR_LOGS_LIMPEZA: 'false',
    ATIVAR_INSTAGRAM: 'true',
    ID_CANAL_INSTAGRAM: '1585015249243742421',
    ID_CARGO_INSTAGRAM: cargos[0].id,
  };

  const original = readFileSync(caminho('.env'), 'utf8');
  const fim = original.includes('\r\n') ? '\r\n' : '\n';
  const linhas = original.split(/\r?\n/).filter(linha => !(/^\s*(?:export\s+)?(\w+)\s*=/.exec(linha)?.[1] in ajustes));
  while (linhas.at(-1) === '') linhas.pop();
  const novo = [...linhas, ...Object.entries(ajustes).map(([chave, valor]) => `${chave}=${valor}`), ''].join(fim);

  // Confere com a mesma leitura usada pelo bot antes de gravar.
  const ambiente = parseEnv(novo);
  if (ambiente.ID_SERVIDOR !== servidor.idServidor) throw new Error('ID_SERVIDOR do .env não é o servidor listado.');
  lerConfiguracao(ambiente);
  writeFileSync(caminho('.env.tmp'), novo, 'utf8');
  renameSync(caminho('.env.tmp'), caminho('.env'));
  console.log(`Pronto: logs e Instagram ligados; r!ig liberado para o cargo ${cargos[0].nome}. Reinicie o bot.`);
} catch (erro) {
  console.error(`Nada foi alterado: ${erro.message}`);
  process.exitCode = 1;
}
