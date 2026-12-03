export function readConfig(env = process.env) {
  const required = ['DISCORD_TOKEN', 'GUILD_ID', 'MEMBER_ROLE_ID'];
  for (const key of required) {
    if (!env[key]?.trim()) throw new Error(`Preencha ${key} no arquivo .env.`);
  }
  for (const key of required.slice(1)) {
    if (!/^\d{17,20}$/.test(env[key].trim())) {
      throw new Error(`${key} deve ser um ID do Discord (somente números).`);
    }
  }
  const logChannelIds = {};
  for (const [category, key] of Object.entries({
    entry: 'LOG_ENTRY_CHANNEL_ID',
    exit: 'LOG_EXIT_CHANNEL_ID',
    voice: 'LOG_VOICE_CHANNEL_ID',
    moderation: 'LOG_MODERATION_CHANNEL_ID',
  })) {
    const value = env[key]?.trim() || env.LOG_CHANNEL_ID?.trim();
    if (!value) throw new Error(`Preencha ${key} (ou LOG_CHANNEL_ID como padrão) no arquivo .env.`);
    if (!/^\d{17,20}$/.test(value)) throw new Error(`${key} deve ser um ID do Discord (somente números).`);
    logChannelIds[category] = value;
  }
  return {
    token: env.DISCORD_TOKEN.trim(),
    guildId: env.GUILD_ID.trim(),
    memberRoleId: env.MEMBER_ROLE_ID.trim(),
    logChannelIds,
  };
}
