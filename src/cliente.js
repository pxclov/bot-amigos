import { Client, GatewayIntentBits, Partials } from 'discord.js';

export function criarCliente() {
  return new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildInvites,
      GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
    partials: [Partials.GuildMember, Partials.User, Partials.Message],
    allowedMentions: { parse: [] },
  });
}
