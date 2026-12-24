import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const HORA_MS = 60 * 60 * 1000;
export const COINS_POR_HORA = 10;
export const PRECO_CARGO = 200;

export function contaOvocoins(estado, id) {
  return estado.usuarios[id] ??= { saldo: 0, tempoCallMs: 0, idCargo: null, compra: null };
}

function validar(estado) {
  const inteiro = valor => Number.isSafeInteger(valor) && valor >= 0;
  const objeto = valor => valor && typeof valor === 'object' && !Array.isArray(valor);
  if (!objeto(estado) || estado.versao !== 1 || !objeto(estado.usuarios)
    || !inteiro(estado.proximoBauEm)) throw new Error('Formato inválido');
  for (const conta of Object.values(estado.usuarios)) {
    if (!objeto(conta) || !inteiro(conta.saldo) || !inteiro(conta.tempoCallMs)
      || !(conta.idCargo === null || typeof conta.idCargo === 'string')) throw new Error('Conta inválida');
    const compra = conta.compra;
    if (compra !== null && (!objeto(compra) || compra.preco !== PRECO_CARGO
      || typeof compra.marcador !== 'string' || !/^ovo-[a-f0-9]{24}$/.test(compra.marcador)
      || typeof compra.nome !== 'string' || !compra.nome.length || compra.nome.length > 100
      || !inteiro(compra.cor) || compra.cor > 0xffffff
      || !(compra.idCargo === null || typeof compra.idCargo === 'string'))) throw new Error('Compra inválida');
  }
  const bau = estado.bau;
  if (bau !== null && (!objeto(bau) || !/^[a-f0-9]{24}$/.test(bau.id)
    || !inteiro(bau.premio) || bau.premio < 5 || bau.premio > 20 || !inteiro(bau.expiraEm)
    || typeof bau.idCanal !== 'string' || !(bau.idMensagem === null || typeof bau.idMensagem === 'string')
    || !(bau.idGanhador === null || typeof bau.idGanhador === 'string'))) throw new Error('Baú inválido');
}

export function criarDadosOvocoins({ caminho } = {}) {
  let estado = { versao: 1, usuarios: {}, proximoBauEm: 0, bau: null };
  if (caminho) {
    try { estado = JSON.parse(readFileSync(caminho, 'utf8')); validar(estado); }
    catch (erro) {
      if (erro.code !== 'ENOENT') throw new Error(`Não foi possível carregar as ovocoins: ${erro.message}`);
    }
  }
  return {
    ler() { return structuredClone(estado); },
    conta(id) { return structuredClone(estado.usuarios[id] ?? { saldo: 0, tempoCallMs: 0, idCargo: null, compra: null }); },
    alterar(tarefa) {
      const proximo = structuredClone(estado);
      const resultado = tarefa(proximo);
      validar(proximo);
      if (caminho) {
        mkdirSync(dirname(caminho), { recursive: true });
        writeFileSync(`${caminho}.tmp`, JSON.stringify(proximo, null, 2), 'utf8');
        renameSync(`${caminho}.tmp`, caminho);
      }
      estado = proximo;
      return structuredClone(resultado);
    },
  };
}

export function creditarTempoCall(dados, intervalos) {
  if (!intervalos.length) return;
  dados.alterar(estado => {
    for (const [id, duracao] of intervalos) {
      if (!Number.isSafeInteger(duracao) || duracao < 0) throw new Error('Duração inválida');
      const conta = contaOvocoins(estado, id);
      const horasAntes = Math.floor(conta.tempoCallMs / HORA_MS);
      conta.tempoCallMs += duracao;
      conta.saldo += (Math.floor(conta.tempoCallMs / HORA_MS) - horasAntes) * COINS_POR_HORA;
    }
  });
}
