import { assinatura, copiarMensagem } from './relatorio-mensagens.js';

const PRAZO_MS = 10 * 60_000;
const LIMITE = 10_000;

// Liga a limpeza aos eventos do Discord: quais exclusões são dela e quais mensagens mudaram enquanto ela rodava.
export function criarControleExclusoes({ agora = Date.now, prazo = PRAZO_MS, limite = LIMITE } = {}) {
  const proprias = new Map();
  const observadores = new Set();

  return {
    // Chamado logo antes de apagar, só com IDs que já estão no TXT enviado.
    registrar(ids) {
      const instante = agora();
      for (const [id, expira] of proprias) if (expira <= instante) proprias.delete(id);
      for (const id of ids) proprias.set(id, instante + prazo);
      for (const id of proprias.keys()) {
        if (proprias.size <= limite) break;
        proprias.delete(id);
      }
    },
    esquecer(ids) { for (const id of ids) proprias.delete(id); },
    // Verdadeiro uma única vez para cada exclusão feita pela limpeza.
    consumir(id) {
      const expira = proprias.get(id);
      proprias.delete(id);
      return expira > agora();
    },

    observarEdicoes(idCanal, idAutor) {
      const observador = { idCanal, idAutor, versoes: new Map() };
      observadores.add(observador);
      return { versao: id => observador.versoes.get(id), parar: () => observadores.delete(observador) };
    },
    aoEditar(mensagem) {
      for (const { idCanal, idAutor, versoes } of observadores) {
        if (mensagem.channelId === idCanal && mensagem.author?.id === idAutor) versoes.set(mensagem.id, assinatura(copiarMensagem(mensagem)));
      }
    },
  };
}
