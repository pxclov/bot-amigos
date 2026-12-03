export function lerConfiguracao(ambiente = process.env) {
  const obrigatorias = ['TOKEN_DISCORD', 'ID_SERVIDOR', 'ID_CARGO_MEMBRO'];
  for (const chave of obrigatorias) {
    if (!ambiente[chave]?.trim()) throw new Error(`Preencha ${chave} no arquivo .env.`);
  }
  for (const chave of obrigatorias.slice(1)) {
    if (!/^\d{17,20}$/.test(ambiente[chave].trim())) {
      throw new Error(`${chave} deve ser um ID do Discord (somente números).`);
    }
  }
  const idsCanaisLogs = {};
  for (const [categoria, chave] of Object.entries({
    entrada: 'ID_CANAL_ENTRADA',
    saida: 'ID_CANAL_SAIDA',
    voz: 'ID_CANAL_VOZ',
    entradaCall: 'ID_CANAL_ENTRADA_CALL',
    saidaCall: 'ID_CANAL_SAIDA_CALL',
    moderacao: 'ID_CANAL_MODERACAO',
    limpeza: 'ID_CANAL_LIMPEZA',
  })) {
    const canalCategoriaPadrao = categoria === 'entradaCall' || categoria === 'saidaCall'
      ? ambiente.ID_CANAL_VOZ?.trim()
      : categoria === 'limpeza' ? ambiente.ID_CANAL_MODERACAO?.trim() : undefined;
    const valor = ambiente[chave]?.trim() || canalCategoriaPadrao || ambiente.ID_CANAL_LOGS?.trim();
    if (!valor) throw new Error(`Preencha ${chave} (ou ID_CANAL_LOGS como padrão) no arquivo .env.`);
    if (!/^\d{17,20}$/.test(valor)) throw new Error(`${chave} deve ser um ID do Discord (somente números).`);
    idsCanaisLogs[categoria] = valor;
  }
  return {
    token: ambiente.TOKEN_DISCORD.trim(),
    idServidor: ambiente.ID_SERVIDOR.trim(),
    idCargoMembro: ambiente.ID_CARGO_MEMBRO.trim(),
    idsCanaisLogs,
  };
}
