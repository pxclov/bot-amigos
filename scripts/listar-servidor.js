// Salva nomes e IDs dos cargos e canais do servidor em dados/servidor.json.
// Só faz leituras no Discord e não grava nem mostra o token.
// Uso, na pasta do bot: node --env-file=.env scripts/listar-servidor.js
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ChannelType, REST, Routes } from 'discord.js';

export async function listarServidor(rest, idServidor) {
  const [cargos, canais, bot] = await Promise.all([
    rest.get(Routes.guildRoles(idServidor)), rest.get(Routes.guildChannels(idServidor)), rest.get(Routes.user()),
  ]);
  const membroBot = await rest.get(Routes.guildMember(idServidor, bot.id));
  const nomes = new Map(canais.map(canal => [canal.id, canal.name]));
  return {
    idServidor,
    bot: { id: bot.id, cargos: membroBot.roles },
    cargos: cargos.sort((a, b) => b.position - a.position).map(cargo => ({
      id: cargo.id, nome: cargo.name, posicao: cargo.position, deBot: cargo.managed, permissoes: cargo.permissions,
    })),
    canais: canais.sort((a, b) => a.position - b.position).map(canal => ({
      id: canal.id, nome: canal.name, tipo: ChannelType[canal.type] ?? canal.type,
      categoria: nomes.get(canal.parent_id) ?? null, permissoes: canal.permission_overwrites ?? [],
    })),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const token = process.env.TOKEN_DISCORD?.trim();
  const idServidor = process.env.ID_SERVIDOR?.trim();
  try {
    if (!token || !idServidor) throw new Error('Preencha TOKEN_DISCORD e ID_SERVIDOR no arquivo .env.');
    const dados = await listarServidor(new REST().setToken(token), idServidor);
    const pasta = fileURLToPath(new URL('../dados/', import.meta.url));
    mkdirSync(pasta, { recursive: true });
    writeFileSync(resolve(pasta, 'servidor.json'), JSON.stringify(dados, null, 2), 'utf8');
    console.log(`Pronto: ${dados.cargos.length} cargos e ${dados.canais.length} canais salvos em dados/servidor.json.`);
  } catch (erro) {
    console.error(`Não foi possível listar o servidor: ${String(erro.message).replaceAll(token || '\0', '[TOKEN OCULTO]')}`);
    process.exitCode = 1;
  }
}
