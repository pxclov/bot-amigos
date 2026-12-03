# Bot dos amigos

Bot de Discord em Node.js com mensagens de log em português.

## Funcionalidades

- Atribui o cargo **Membro** a quem entrar (incluindo bots).
- Registra entrada e saída do servidor.
- Registra entrada, saída e troca de canal de voz.
- Registra ativação/desativação do microfone e dos ouvidos, pelo usuário ou pela moderação.
- Registra aplicação, alteração e remoção manual de castigos (timeout).
- Registra bans, remoções de bans e expulsões, com responsável e motivo quando disponíveis.
- Envia tudo para um canal de texto configurado, sem disparar menções.

## Configuração

1. Instale o **Node.js 22.12 ou superior**.
2. Abra o [Discord Developer Portal](https://discord.com/developers/applications), crie uma aplicação e abra a seção **Bot**.
3. Na seção Bot, habilite **Server Members Intent** em Privileged Gateway Intents. Copie o token usando Reset Token, se necessário. Guarde o token somente no arquivo `.env`; não o envie em chats nem publique no GitHub. Message Content Intent e Presence Intent não são necessários.
4. Em **OAuth2 > URL Generator**, selecione o escopo **bot** e as permissões **Manage Roles**, **View Audit Log**, **View Channels**, **Send Messages** e **Embed Links**. Abra o link gerado e adicione o bot ao servidor.
5. No servidor, crie o cargo **Membro** e coloque o cargo do bot **acima dele**. Crie um canal de texto, por exemplo `#logs`, e permita que o bot veja o canal, envie mensagens e insira links/embeds. Você pode restringir a visualização aos administradores.
6. No Discord, habilite **Configurações de usuário > Avançado > Modo desenvolvedor**. Clique com o botão direito no servidor, no cargo e no canal para copiar seus IDs.
7. No terminal, dentro desta pasta, execute:

   ```powershell
   Copy-Item .env.example .env
   npm install
   ```

8. Preencha o arquivo `.env`:

   ```dotenv
   DISCORD_TOKEN=seu_token_do_bot
   GUILD_ID=id_do_servidor
   MEMBER_ROLE_ID=id_do_cargo_membro
   LOG_CHANNEL_ID=id_do_canal_de_logs
   ```

9. Inicie:

   ```powershell
   npm start
   ```

O terminal confirma a conexão e o canal recebe uma mensagem de bot online. Para parar, pressione **Ctrl+C**. O processo e o computador precisam permanecer ligados para o bot funcionar; hospedagem não está incluída neste projeto.

## Comportamento e limites

- O bot atende apenas ao servidor definido em `GUILD_ID`.
- O cargo automático se aplica a novas entradas; não altera retroativamente os membros existentes. Se houver triagem de membros, aguarda a aceitação das regras antes de atribuir o cargo.
- As ações de moderação são realizadas pelos moderadores no próprio Discord. Este bot registra as ações; não adiciona comandos de punição.
- Uma expulsão/ban pode produzir dois registros: saída do servidor e ação de moderação. A saída sozinha não é classificada como voluntária.
- O término natural do timeout aparece como data de fim no log original. Não há uma mensagem automática adicional de expiração.
- A identificação de responsável e motivo está nos registros de castigo, ban e expulsão. Nos logs de voz, o bot distingue ação própria de ação da moderação, sem identificar o moderador.
- Os logs são mensagens no Discord. Não há banco de dados, histórico retroativo ou fila persistente; eventos ocorridos enquanto o bot estiver desligado e envios que falharem não são recuperados automaticamente. Falhas de execução aparecem no terminal.
- O bot valida o canal, as permissões e a hierarquia do cargo ao conectar. Para canais de voz privados, permita ao bot visualizá-los para acompanhar seus eventos.

## Verificação

```powershell
npm test
```

Os testes locais simulam eventos sem precisar do token. Depois de configurar, confira no servidor: uma nova entrada recebendo o cargo, uma saída, entrada/troca/saída de call, mute e desmute do microfone e ouvidos (próprio e pela moderação), timeout/aplicação/alteração/remoção, ban/desban e expulsão. Use uma conta de teste para as punições.

## Referências

- [Eventos do Discord](https://docs.discord.com/developers/events/gateway-events)
- [Auditoria do Discord](https://docs.discord.com/developers/resources/audit-log)
- [discord.js](https://discord.js.org/docs/packages/discord.js/14.28.1)
