import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const DEZ_MINUTOS = 10 * 60 * 1000;

export function criarControleBloqueios({ caminho, agora = Date.now } = {}) {
  let registros = {};
  if (caminho) {
    try {
      const salvos = JSON.parse(readFileSync(caminho, 'utf8'));
      if (!salvos || typeof salvos !== 'object' || Array.isArray(salvos)) throw new Error('Formato inválido');
      for (const [chave, fim] of Object.entries(salvos)) {
        if (!Number.isSafeInteger(fim) || fim < 0) throw new Error('Prazo inválido');
        if (fim > agora()) registros[chave] = fim;
      }
    } catch (erro) {
      if (erro.code !== 'ENOENT') throw new Error(`Não foi possível carregar os bloqueios de limpeza: ${erro.message}`);
    }
  }

  function salvar(proximos) {
    const ativos = Object.fromEntries(Object.entries(proximos).filter(([, fim]) => fim > agora()));
    if (caminho) {
      mkdirSync(dirname(caminho), { recursive: true });
      const temporario = `${caminho}.tmp`;
      writeFileSync(temporario, JSON.stringify(ativos, null, 2), 'utf8');
      renameSync(temporario, caminho);
    }
    registros = ativos;
  }

  return {
    obter(idServidor, idCanal) {
      const fim = registros[`${idServidor}:${idCanal}`];
      return fim > agora() ? fim : null;
    },
    ativar(idServidor, idCanal) {
      const fim = agora() + DEZ_MINUTOS;
      salvar({ ...registros, [`${idServidor}:${idCanal}`]: fim });
      return fim;
    },
    remover(idServidor, idCanal) {
      const chave = `${idServidor}:${idCanal}`;
      if (!Object.hasOwn(registros, chave)) return;
      const proximos = { ...registros };
      delete proximos[chave];
      salvar(proximos);
    },
  };
}
