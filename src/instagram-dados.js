import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function criarDadosInstagram({ caminho } = {}) {
  let postagens = {};
  if (caminho) {
    try {
      postagens = JSON.parse(readFileSync(caminho, 'utf8'));
      if (!postagens || typeof postagens !== 'object' || Array.isArray(postagens)) throw new Error('Formato inválido');
      for (const [id, postagem] of Object.entries(postagens)) {
        if (postagem.idMensagem !== id || !postagem.idAutor || !postagem.idCanal || !postagem.idServidor
          || typeof postagem.legenda !== 'string' || !Array.isArray(postagem.midias)
          || !Array.isArray(postagem.curtidas) || !Array.isArray(postagem.favoritos)) {
          throw new Error('Postagem inválida');
        }
      }
    } catch (erro) {
      if (erro.code !== 'ENOENT') throw new Error(`Não foi possível carregar as postagens: ${erro.message}`);
    }
  }

  function gravar(proximas) {
    if (caminho) {
      mkdirSync(dirname(caminho), { recursive: true });
      writeFileSync(`${caminho}.tmp`, JSON.stringify(proximas, null, 2), 'utf8');
      renameSync(`${caminho}.tmp`, caminho);
    }
    postagens = proximas;
  }

  return {
    obter(id) { return postagens[id] ? structuredClone(postagens[id]) : null; },
    listar() { return structuredClone(Object.values(postagens)); },
    salvar(postagem) { gravar({ ...postagens, [postagem.idMensagem]: structuredClone(postagem) }); },
    remover(id) {
      if (!Object.hasOwn(postagens, id)) return;
      const proximas = { ...postagens };
      delete proximas[id];
      gravar(proximas);
    },
    removerCanal(idCanal) {
      gravar(Object.fromEntries(Object.entries(postagens).filter(([, postagem]) => postagem.idCanal !== idCanal)));
    },
  };
}
