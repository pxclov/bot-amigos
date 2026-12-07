import { performance } from 'node:perf_hooks';
import { creditarTempoCall } from './ovocoins-dados.js';

export function criarTempoOvocoins({ dados, idServidor, agora = () => performance.now() }) {
  const sessoes = new Map();
  let ativo = false;
  const elegivel = estado => estado.guild?.id === idServidor && estado.channelId && estado.member?.user.bot === false;

  function salvar(ids = [...sessoes.keys()]) {
    const instante = Math.floor(agora());
    const intervalos = ids.filter(id => sessoes.has(id)).map(id => [id, Math.max(0, instante - sessoes.get(id))]);
    creditarTempoCall(dados, intervalos.filter(([, duracao]) => duracao > 0));
    for (const [id] of intervalos) sessoes.set(id, instante);
  }

  return {
    iniciar(estados) {
      // Um reinício ou reconexão começa agora; o tempo offline não é estimado.
      sessoes.clear();
      const instante = Math.floor(agora());
      for (const estado of estados) if (elegivel(estado)) sessoes.set(estado.id, instante);
      ativo = true;
    },
    aoAtualizarVoz(anterior, atual) {
      if (!ativo || atual.guild?.id !== idServidor) return;
      try { salvar([atual.id]); }
      finally {
        if (elegivel(atual)) {
          if (!sessoes.has(atual.id)) sessoes.set(atual.id, Math.floor(agora()));
        } else sessoes.delete(atual.id);
      }
    },
    salvar() { if (ativo) salvar(); },
    pausar() {
      try { if (ativo) salvar(); }
      finally { ativo = false; sessoes.clear(); }
    },
  };
}
