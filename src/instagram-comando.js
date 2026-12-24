import { SlashCommandBuilder } from 'discord.js';

export function criarComandoInstagram() {
  const comando = new SlashCommandBuilder().setName('ig').setDescription('Publicar uma foto, GIF ou vídeo no Instagram do servidor')
    .addAttachmentOption(opcao => opcao.setName('midia').setDescription('Foto, GIF ou vídeo da postagem; sem ele, abre o painel'))
    .addStringOption(opcao => opcao.setName('legenda').setDescription('Legenda da postagem').setMaxLength(2000));
  for (let indice = 2; indice <= 10; indice++) {
    comando.addAttachmentOption(opcao => opcao.setName(`midia${indice}`).setDescription(`Mídia adicional ${indice}`));
  }
  return comando;
}

export async function registrarComandoInstagram(cliente, configuracao) {
  if (configuracao.usarPrefixo) return;
  const servidor = await cliente.guilds.fetch(configuracao.idServidor);
  if (!configuracao.idCanalInstagram) {
    const comandos = await servidor.commands.fetch();
    const comando = comandos.find(item => item.name === 'ig' && item.type === 1);
    if (comando) await servidor.commands.delete(comando.id);
    return;
  }
  // Criar pelo nome atualiza apenas r!ig, preservando os outros comandos da aplicação.
  await servidor.commands.create(criarComandoInstagram().toJSON());
}
