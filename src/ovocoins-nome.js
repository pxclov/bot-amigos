// Nome da moeda mostrado no Discord. Para mudar, defina TrocarNomeCoin no .env e reinicie o bot.
export function nomeCoin(ambiente = process.env) {
  return ambiente.TrocarNomeCoin?.trim().replace(/\s+/g, ' ').slice(0, 30).trim() || 'ovocoins';
}
