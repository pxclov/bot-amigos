import { fileURLToPath } from 'node:url';

const ARQUIVOS = { instagram: 'instagram', curtir: 'coracao', curtido: 'coracao_cheio',
  favoritar: 'estrela', favoritado: 'estrela_cheia', configurar: 'martelo' };

export async function prepararIconesInstagram(cliente) {
  const existentes = await cliente.application.emojis.fetch();
  const icones = {};
  for (const [chave, arquivo] of Object.entries(ARQUIVOS)) {
    const nome = `ig_${arquivo}_rosa`;
    const emoji = existentes.find(item => item.name === nome) ?? await cliente.application.emojis.create({
      name: nome,
      attachment: fileURLToPath(new URL(`../assets/instagram/${arquivo}.png`, import.meta.url)),
    });
    icones[chave] = { id: emoji.id, name: emoji.name };
  }
  return icones;
}
