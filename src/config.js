// IDs públicos do servidor configurado; o token continua somente no ambiente.
const CANAIS_LIMPEZA_POR_SERVIDOR = {
  '1555405459920392223': '1577933695937945772',
};
const CANAIS_INSTAGRAM_POR_SERVIDOR = {
  '1555405459920392223': '1577976880731259021',
};
const CARGOS_INSTAGRAM_POR_SERVIDOR = {
  '1555405459920392223': '1577979049274380378',
};
const CANAIS_BAUS_POR_SERVIDOR = {
  '1555405459920392223': '1579309049588219905',
};
export const VARIAVEIS_CANAIS_LOGS = {
  entrada: 'ID_CANAL_ENTRADA', saida: 'ID_CANAL_SAIDA', voz: 'ID_CANAL_VOZ',
  entradaCall: 'ID_CANAL_ENTRADA_CALL', saidaCall: 'ID_CANAL_SAIDA_CALL',
  moderacao: 'ID_CANAL_MODERACAO', limpeza: 'ID_CANAL_LIMPEZA',
  convite: 'ID_CANAL_CONVITE',
};
// Sem ID, o bot procura estes canais pelo nome ou cria com r!canais; mute e limpeza exigem um ID.
const CATEGORIAS_CRIAVEIS = new Set(['entrada', 'saida', 'entradaCall', 'saidaCall', 'moderacao', 'convite']);

export function lerConfiguracao(ambiente = process.env) {
  const cargoAutomatico = ambiente.ATIVAR_CARGO_AUTOMATICO?.trim().toLowerCase() !== 'false';
  const obrigatorias = ['TOKEN_DISCORD', 'ID_SERVIDOR', ...(cargoAutomatico ? ['ID_CARGO_MEMBRO'] : [])];
  for (const chave of obrigatorias) {
    if (!ambiente[chave]?.trim()) throw new Error(`Preencha ${chave} no arquivo .env.`);
  }
  for (const chave of obrigatorias.slice(1)) {
    if (!/^\d{17,20}$/.test(ambiente[chave].trim())) {
      throw new Error(`${chave} deve ser um ID do Discord (somente números).`);
    }
  }
  // Esses recursos foram desativados pelo dono após remover os canais e o cargo IG.
  const padraoRecursosOpcionais = ambiente.ID_SERVIDOR.trim() !== '1555405459920392223';
  function ativado(chave, padrao = padraoRecursosOpcionais) {
    const valor = ambiente[chave]?.trim().toLowerCase();
    if (!valor) return padrao;
    if (!['true', 'false'].includes(valor)) throw new Error(`${chave} deve ser true ou false.`);
    return valor === 'true';
  }
  ativado('ATIVAR_CARGO_AUTOMATICO', true);
  const logsAtivos = ativado('ATIVAR_LOGS', true);
  const logsVozAtivos = ativado('ATIVAR_LOGS_VOZ');
  const logsLimpezaAtivos = ativado('ATIVAR_LOGS_LIMPEZA');
  const instagramAtivo = ativado('ATIVAR_INSTAGRAM');
  const idsCanaisLogs = {};
  for (const [categoria, chave] of Object.entries(VARIAVEIS_CANAIS_LOGS)) {
    if (!logsAtivos || (categoria === 'voz' && !logsVozAtivos) || (categoria === 'limpeza' && !logsLimpezaAtivos)) {
      idsCanaisLogs[categoria] = null;
      continue;
    }
    const canalCategoriaPadrao = categoria === 'entradaCall' || categoria === 'saidaCall'
      ? ambiente.ID_CANAL_VOZ?.trim()
      : categoria === 'limpeza' ? CANAIS_LIMPEZA_POR_SERVIDOR[ambiente.ID_SERVIDOR.trim()] : undefined;
    const canalGeralPadrao = categoria === 'limpeza' ? undefined : ambiente.ID_CANAL_LOGS?.trim();
    const valor = ambiente[chave]?.trim() || canalCategoriaPadrao || canalGeralPadrao;
    if (!valor && CATEGORIAS_CRIAVEIS.has(categoria)) {
      idsCanaisLogs[categoria] = null;
      continue;
    }
    if (!valor) throw new Error(categoria === 'limpeza'
      ? 'Preencha ID_CANAL_LIMPEZA no ambiente da hospedagem ou no arquivo .env. Os avisos de limpeza precisam de um destino próprio.'
      : `Preencha ${chave} (ou ID_CANAL_LOGS como padrão) no arquivo .env.`);
    if (!/^\d{17,20}$/.test(valor)) throw new Error(`${chave} deve ser um ID do Discord (somente números).`);
    idsCanaisLogs[categoria] = valor;
  }
  const idCanalInstagram = instagramAtivo ? (ambiente.ID_CANAL_INSTAGRAM?.trim()
    || CANAIS_INSTAGRAM_POR_SERVIDOR[ambiente.ID_SERVIDOR.trim()] || null) : null;
  if (idCanalInstagram && !/^\d{17,20}$/.test(idCanalInstagram)) {
    throw new Error('ID_CANAL_INSTAGRAM deve ser um ID do Discord (somente números).');
  }
  const idCargoInstagram = instagramAtivo ? (ambiente.ID_CARGO_INSTAGRAM?.trim()
    || CARGOS_INSTAGRAM_POR_SERVIDOR[ambiente.ID_SERVIDOR.trim()] || null) : null;
  if ((idCanalInstagram && !idCargoInstagram) || (idCargoInstagram && !/^\d{17,20}$/.test(idCargoInstagram))) {
    throw new Error('Preencha ID_CARGO_INSTAGRAM com o ID do cargo autorizado a usar r!ig.');
  }
  // Economia guardada para uso futuro: só liga com ATIVAR_OVOCOINS=true, em qualquer servidor.
  const ovocoinsAtivas = ativado('ATIVAR_OVOCOINS', false);
  const idCanalBaus = ovocoinsAtivas ? (ambiente.ID_CANAL_BAUS?.trim()
    || CANAIS_BAUS_POR_SERVIDOR[ambiente.ID_SERVIDOR.trim()] || null) : null;
  if (ovocoinsAtivas && !/^\d{17,20}$/.test(idCanalBaus ?? '')) {
    throw new Error('Preencha ID_CANAL_BAUS com o ID do canal dos baús para usar ATIVAR_OVOCOINS=true.');
  }
  const canalStatus = ambiente.ID_CANAL_STATUS?.trim() || (ambiente.ID_SERVIDOR.trim() === '1555405459920392223' ? '1579392779799232614' : null);
  if (canalStatus && !/^\d{17,20}$/.test(canalStatus)) throw new Error('ID_CANAL_STATUS deve ser um ID do Discord.');
  if (canalStatus && logsAtivos) idsCanaisLogs.status = canalStatus;
  return {
    token: ambiente.TOKEN_DISCORD.trim(),
    idServidor: ambiente.ID_SERVIDOR.trim(),
    idCargoMembro: cargoAutomatico ? ambiente.ID_CARGO_MEMBRO.trim() : null,
    usarPrefixo: true,
    logsAtivos,
    instagramAtivo,
    idsCanaisLogs,
    idCanalInstagram,
    idCargoInstagram,
    ovocoinsAtivas,
    idCanalBaus,
  };
}
