# Bot dos amigos

Bot de Discord em Node.js com mensagens de log em português.

## Funcionalidades

- Atribui o cargo **Membro** a quem entrar (incluindo bots).
- Registra entrada e saída do servidor.
- Registra entrada, saída e troca de canal de voz.
- Registra ativação/desativação do microfone e dos ouvidos, pelo usuário ou pela moderação.
- Registra aplicação, alteração e remoção manual de castigos (timeout).
- Registra bans, remoções de bans e expulsões, com responsável e motivo quando disponíveis.
- Envia os logs para canais separados por categoria, sem disparar menções.
- Os comandos `cl` e `tomalerda`, sem barra, apagam as mensagens do próprio autor no canal.
- `eliefi` faz a mesma limpeza para dois usuários autorizados e bloqueia a limpeza dos demais naquele chat por 10 minutos ou até o nuke do canal.

## Configuração

1. Instale o **Node.js 22.12 ou superior**.
2. Abra o [Discord Developer Portal](https://discord.com/developers/applications), crie uma aplicação e abra a seção **Bot**.
3. Na seção Bot, habilite **Server Members Intent** e **Message Content Intent** em Privileged Gateway Intents e salve. O segundo é necessário para reconhecer `cl` e `tomalerda` nas mensagens. Copie o token usando Reset Token, se necessário. Guarde o token somente no arquivo `.env`; não o envie em chats nem publique no GitHub. Presence Intent não é necessário. Se aparecer `Used disallowed intents`, confira essas duas opções antes de reiniciar.
4. Em **OAuth2 > URL Generator**, selecione o escopo **bot** e as permissões **Manage Roles**, **View Audit Log**, **View Channels**, **Send Messages**, **Embed Links**, **Read Message History** e **Manage Messages**. Abra o link gerado e adicione o bot ao servidor. Se o bot já está no servidor, ajuste essas permissões no cargo e nos canais.
5. No servidor, crie o cargo **Membro** e coloque o cargo do bot **acima dele**. Crie os canais de texto para entrada e saída de membros, entrada e saída de call, mute e moderação. Em todos eles, permita que o bot veja o canal, envie mensagens e insira links/embeds. Você pode restringir a visualização aos administradores.
6. No Discord, habilite **Configurações de usuário > Avançado > Modo desenvolvedor**. Clique com o botão direito no servidor, no cargo e no canal para copiar seus IDs.
7. No terminal, dentro desta pasta, execute:

   ```powershell
   Copy-Item .env.example .env
   npm install
   ```

8. Preencha o arquivo `.env`:

   ```dotenv
   TOKEN_DISCORD=seu_token_do_bot
   ID_SERVIDOR=id_do_servidor
   ID_CARGO_MEMBRO=id_do_cargo_membro
   ID_CANAL_ENTRADA=id_do_canal_de_entrada
   ID_CANAL_SAIDA=id_do_canal_de_saida
   ID_CANAL_VOZ=id_do_canal_de_mute
   ID_CANAL_ENTRADA_CALL=id_do_canal_de_entrada_de_call
   ID_CANAL_SAIDA_CALL=id_do_canal_de_saida_de_call
   ID_CANAL_MODERACAO=id_do_canal_de_ban
   ID_CANAL_LIMPEZA=id_do_canal_de_avisos_de_limpeza
   ```

9. Inicie:

   ```powershell
   npm start
   ```

O terminal confirma a conexão e o canal de moderação recebe uma mensagem de bot online. Para parar, pressione **Ctrl+C**. O processo e o computador precisam permanecer ligados para o bot funcionar; hospedagem não está incluída neste projeto.

## Destino dos logs

| Variável | Eventos |
| --- | --- |
| `ID_CANAL_ENTRADA` | Entrada no servidor e falha na atribuição de cargo |
| `ID_CANAL_SAIDA` | Saída do servidor |
| `ID_CANAL_VOZ` | Mute/desmute de microfone e ouvidos |
| `ID_CANAL_ENTRADA_CALL` | Entrada na call, incluindo chegada após trocar de canal |
| `ID_CANAL_SAIDA_CALL` | Saída da call, incluindo saída para outro canal |
| `ID_CANAL_MODERACAO` | Castigos, bans, desbans, expulsões e aviso de bot online |
| `ID_CANAL_LIMPEZA` | Conclusão de cl, tomalerda e eliefi, com membro, canal, quantidade apagada, comando e prazo de bloqueio quando aplicável |

Opcionalmente, `ID_CANAL_LOGS` define um canal padrão para as categorias sem configuração específica, exceto limpeza.

No servidor `1555405459920392223`, os avisos de limpeza usam por padrão o canal `1577933695937945772`, mesmo quando `ID_CANAL_LIMPEZA` não está preenchido na hospedagem. Essa variável permite substituir o destino explicitamente. Em outros servidores, ela é obrigatória. Os avisos de limpeza não usam o canal de moderação ou o canal geral como alternativa.

Ao iniciar, o terminal mostra `Canal de logs de limpeza: ...` com o destino efetivo. Se mostrar um ID diferente de `1577933695937945772` neste servidor, corrija `ID_CANAL_LIMPEZA` no painel da hospedagem e reinicie. Variáveis definidas pelo painel têm prioridade sobre o `.env`.

Uma troca de call gera dois registros: saída do canal anterior e entrada no novo, com os canais de origem e destino. Se `ID_CANAL_ENTRADA_CALL` ou `ID_CANAL_SAIDA_CALL` estiver vazio, essa categoria usa `ID_CANAL_VOZ` e, na ausência dele, `ID_CANAL_LOGS`. Ao atualizar uma hospedagem, adicione as duas novas variáveis ao ambiente dela e reinicie o bot; o `.env` local não é enviado ao GitHub.

As variáveis de ambiente agora usam nomes em português. Ao atualizar uma instalação anterior, renomeie as chaves do `.env` conforme o `.env.example`, preservando os valores do token e dos IDs. Os nomes antigos em inglês não são mais utilizados.

## Limpar as próprias mensagens

Envie **apenas** `cl` ou `tomalerda` em um chat do servidor, sem `/` e sem mencionar alguém. Os dois comandos fazem a mesma coisa e aceitam maiúsculas e espaços nas pontas. Qualquer membro pode usar para apagar suas próprias mensagens, exceto durante um bloqueio do `eliefi`; as mensagens de outras pessoas são preservadas.

O bot percorre todo o histórico acessível daquele canal, em páginas de 100, e remove as mensagens do autor anteriores ao comando, além do próprio comando. Mensagens com mais de 14 dias são apagadas individualmente, respeitando os limites da API; históricos grandes podem demorar. Mensagens enviadas depois do comando ficam para a próxima limpeza. Uma thread é tratada como um chat separado; o comando não percorre outros canais ou threads.

Avisos gerados pelo Discord e a mensagem de abertura de uma thread são preservados. Em tópicos, envie o comando como uma resposta, não como a publicação inicial.

O bot precisa de **Ver Canal**, **Ler Histórico de Mensagens** e **Gerenciar Mensagens** no chat usado. Para avisar sobre erros, precisa também de **Enviar Mensagens** (ou **Enviar Mensagens em Threads**, quando aplicável). A conclusão é registrada em `ID_CANAL_LIMPEZA`. Uma segunda solicitação do mesmo autor no mesmo canal é ignorada enquanto a primeira estiver em andamento. Se a limpeza falhar, o bot avisa que ela pode ter sido parcial; é possível tentar novamente. Limpezas não são retomadas automaticamente após reiniciar o processo.

## Eliefi e bloqueio temporário

Somente os usuários `1390601734132596837` e `530971580780511244` podem enviar `eliefi`, sem barra. O comando limpa as mensagens do próprio autor e ativa um bloqueio de **10 minutos no chat onde foi usado**. Durante esse prazo, os demais usuários não podem usar `cl` nem `tomalerda` nesse chat; recebem um aviso com o tempo restante. Os dois usuários autorizados continuam podendo usar os três comandos.

O prazo começa após validar as permissões do bot, antes de iniciar a limpeza. Cada novo `eliefi` autorizado que iniciar uma limpeza renova os 10 minutos. Se a limpeza falhar depois da ativação, o bloqueio permanece até expirar. Limpezas de outros usuários que já estavam em andamento são interrompidas antes de novas exclusões; requisições já enviadas ao Discord podem concluir.

O bloqueio termina ao completar os 10 minutos ou quando o canal é excluído. Um nuke que apaga e recria o chat produz um novo ID, que não herda o bloqueio. Apagar apenas as mensagens, sem excluir o canal, não é tratado como nuke. Não há um comando de nuke implementado neste bot.

Os bloqueios são salvos em `dados/bloqueios-limpeza.json`, fora do Git, e recarregados ao reiniciar. Mantenha a pasta `dados` em armazenamento persistente na hospedagem e execute uma única instância do bot. Se a hospedagem apagar essa pasta em um novo deploy, os bloqueios salvos também serão perdidos. Um arquivo inválido impede a inicialização e gera um erro no terminal, em vez de liberar silenciosamente os usuários.

## Comportamento e limites

- O bot atende apenas ao servidor definido em `ID_SERVIDOR`.
- O cargo automático se aplica a novas entradas; não altera retroativamente os membros existentes. Se houver triagem de membros, aguarda a aceitação das regras antes de atribuir o cargo.
- As ações de moderação são realizadas pelos moderadores no próprio Discord. Este bot registra as ações; não adiciona comandos de punição.
- Uma expulsão/ban pode produzir dois registros: saída do servidor e ação de moderação. A saída sozinha não é classificada como voluntária.
- O término natural do timeout aparece como data de fim no log original. Não há uma mensagem automática adicional de expiração.
- A identificação de responsável e motivo está nos registros de castigo, ban e expulsão. Nos logs de voz, o bot distingue ação própria de ação da moderação, sem identificar o moderador.
- Os logs são mensagens no Discord. Não há banco de dados, histórico retroativo ou fila persistente; eventos ocorridos enquanto o bot estiver desligado e envios que falharem não são recuperados automaticamente. Falhas de execução aparecem no terminal.
- O bot valida todos os canais, as permissões e a hierarquia do cargo ao conectar. Para canais de voz privados, permita ao bot visualizá-los para acompanhar seus eventos.

## Verificação

```powershell
npm test
```

Os testes locais simulam eventos sem precisar do token. Depois de configurar, confira no servidor: uma nova entrada recebendo o cargo, uma saída, entrada/troca/saída de call, mute e desmute do microfone e ouvidos (próprio e pela moderação), timeout/aplicação/alteração/remoção, ban/desban e expulsão. Use uma conta de teste para as punições.

## Referências

- [Eventos do Discord](https://docs.discord.com/developers/events/gateway-events)
- [Auditoria do Discord](https://docs.discord.com/developers/resources/audit-log)
- [discord.js](https://discord.js.org/docs/packages/discord.js/14.28.1)
