import { SlashCommandBuilder } from 'discord.js';
import { PRECO_CARGO } from './ovocoins-dados.js';

export function criarComandosOvocoins() {
  return [
    new SlashCommandBuilder().setName('saldo').setDescription('Ver suas ovocoins e o progresso de tempo em call'),
    new SlashCommandBuilder().setName('cargo').setDescription(`Comprar um cargo personalizado por ${PRECO_CARGO} ovocoins`)
      .addStringOption(opcao => opcao.setName('nome').setDescription('Nome do cargo personalizado').setMinLength(1).setMaxLength(100))
      .addStringOption(opcao => opcao.setName('cor').setDescription('Cor hexadecimal, por exemplo #E1306C').setMinLength(6).setMaxLength(7))
      .addBooleanOption(opcao => opcao.setName('cancelar').setDescription('Cancelar uma compra pendente e devolver as moedas reservadas')),
  ];
}

export async function registrarComandosOvocoins(cliente, configuracao) {
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  for (const comando of criarComandosOvocoins()) await servidor.commands.create(comando.toJSON());
}
