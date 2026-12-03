export function readConfig(env = process.env) {
  const required = ['DISCORD_TOKEN', 'GUILD_ID', 'MEMBER_ROLE_ID', 'LOG_CHANNEL_ID'];
  for (const key of required) {
    if (!env[key]?.trim()) throw new Error(`Preencha ${key} no arquivo .env.`);
  }
  for (const key of required.slice(1)) {
    if (!/^\d{17,20}$/.test(env[key].trim())) {
      throw new Error(`${key} deve ser um ID do Discord (somente números).`);
    }
  }
  return {
    token: env.DISCORD_TOKEN.trim(),
    guildId: env.GUILD_ID.trim(),
    memberRoleId: env.MEMBER_ROLE_ID.trim(),
    logChannelId: env.LOG_CHANNEL_ID.trim(),
  };
}
