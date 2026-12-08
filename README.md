# Bot dos amigos

Bot de Discord em Node.js com mensagens de log em português.

## Funcionalidades

- Atribui o cargo **Membro** a quem entrar (incluindo bots).
- Registra entrada e saída do servidor.
- Registra entrada, saída e troca de canal de voz.
- Registra ativação/desativação do microfone e dos ouvidos, pelo usuário ou pela moderação.
- Registra aplicação, alteração e remoção manual de castigos (timeout).
- Registra bans, remoções de bans e expulsões, com responsável e motivo quando disponíveis.
- `/ban usuario:@membro motivo:...` bane um membro, respeitando permissões e hierarquia de cargos.
- Baús aleatórios no `・sms` e tempo em call rendem **ovocoins**, trocáveis por um cargo personalizado.
- Envia os logs para canais separados por categoria, sem disparar menções.
- Os comandos `cl` e `tomalerda`, sem barra, apagam as mensagens do próprio autor no canal.
- `eliefi` faz a mesma limpeza para dois usuários autorizados e bloqueia a limpeza dos demais naquele chat por 10 minutos ou até o nuke do canal.
- Publica fotos, GIFs e vídeos pelo comando `/ig`, restrito ao cargo configurado, em cards rosas com curtidas, favoritos privados e configuração pelo autor.

## Recursos desativados neste servidor

Por decisão do dono, **Instagram**, **logs de mute** e **logs de limpeza** estão desativados no servidor `1555405459920392223`. Seus canais antigos e o cargo `ig` foram removidos. Isso já vale por padrão no código, mesmo que a hospedagem ainda tenha os IDs antigos.

As opções `ATIVAR_INSTAGRAM`, `ATIVAR_LOGS_VOZ` e `ATIVAR_LOGS_LIMPEZA` aceitam `true` ou `false`. Para reativar um recurso, defina `true` e configure os IDs dos novos canais/cargo. Em outros servidores, o padrão dessas opções é `true`. Os comandos `cl`, `tomalerda` e `eliefi` continuam funcionando sem registrar a limpeza; logs de entrada/saída de call, `/ban`, baús e ovocoins permanecem habilitados.

Um canal de log inexistente ou sem permissões agora desativa somente aquela categoria durante a execução, sem redirecionar registros para outro canal. Falhas no Instagram ou nas ovocoins também não derrubam os demais recursos. O terminal identifica a variável e o ID problemáticos. Corrija a configuração e reinicie para reativar o recurso.

## Configuração

1. Instale o **Node.js 22.12 ou superior**.
2. Abra o [Discord Developer Portal](https://discord.com/developers/applications), crie uma aplicação e abra a seção **Bot**.
3. Na seção Bot, habilite **Server Members Intent** e **Message Content Intent** em Privileged Gateway Intents e salve. O segundo é necessário para reconhecer `cl` e `tomalerda` nas mensagens. Copie o token usando Reset Token, se necessário. Guarde o token somente no arquivo `.env`; não o envie em chats nem publique no GitHub. Presence Intent não é necessário. Se aparecer `Used disallowed intents`, confira essas duas opções antes de reiniciar.
4. Em **OAuth2 > URL Generator**, selecione o escopo **bot** e as permissões **Manage Roles**, **View Audit Log**, **View Channels**, **Send Messages**, **Embed Links**, **Attach Files**, **Read Message History** e **Manage Messages**. Abra o link gerado e adicione o bot ao servidor. Se o bot já está no servidor, ajuste essas permissões no cargo e nos canais.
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
   ID_CANAL_INSTAGRAM=id_do_canal_de_postagens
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

Os logs de limpeza estão desativados neste servidor. Para reativá-los, use `ATIVAR_LOGS_LIMPEZA=true` e informe um canal existente em `ID_CANAL_LIMPEZA`; o canal antigo foi excluído. Os avisos de limpeza nunca usam o canal de moderação ou o canal geral como alternativa.

O terminal mostra `Logs de limpeza: desativados` quando a categoria está desligada. Variáveis definidas pelo painel da hospedagem têm prioridade sobre o `.env`.

Uma troca de call gera dois registros: saída do canal anterior e entrada no novo, com os canais de origem e destino. Se `ID_CANAL_ENTRADA_CALL` ou `ID_CANAL_SAIDA_CALL` estiver vazio, essa categoria usa `ID_CANAL_VOZ` e, na ausência dele, `ID_CANAL_LOGS`. Ao atualizar uma hospedagem, adicione as duas novas variáveis ao ambiente dela e reinicie o bot; o `.env` local não é enviado ao GitHub.

As variáveis de ambiente agora usam nomes em português. Ao atualizar uma instalação anterior, renomeie as chaves do `.env` conforme o `.env.example`, preservando os valores do token e dos IDs. Os nomes antigos em inglês não são mais utilizados.

## Banir um membro

Use **`/ban usuario:@membro`**. Opcionalmente, preencha `motivo` (até 400 caracteres). O comando é registrado ao iniciar, junto de `/ig`, e a confirmação é privada.

Quem usa o comando e o bot precisam da permissão **Banir Membros**. O alvo precisa estar abaixo do cargo mais alto de ambos; o dono do servidor pode ignorar a própria hierarquia, mas a do bot continua valendo. Não permite banir a si mesmo, o dono ou o próprio bot. O comando só aceita membros do servidor configurado e preserva suas mensagens anteriores.

O evento de auditoria envia o registro ao canal `ID_CANAL_MODERACAO`, como os demais bans. O bot aparece como executor e o motivo inclui o ID de quem usou `/ban`, além do motivo informado. Não é gerado um segundo log pelo comando.

## Ovocoins, baús e cargo personalizado

- **Call:** cada hora completa acumulada rende **10 ovocoins**. Duas sessões de 30 minutos somam uma hora. Conta qualquer canal de voz, inclusive sozinho, mutado, ensurdecido ou AFK; bots não ganham moedas.
- **Baús:** aparecem no `・sms` (`1579309049588219905`) em intervalos sorteados entre **30 e 60 minutos**. O primeiro membro a clicar em **Abrir baú** recebe de **5 a 20 ovocoins**. Só há um vencedor; cada baú expira no horário previsto para o próximo.
- **Saldo:** `/saldo` mostra, em privado, suas moedas, tempo acumulado e progresso para a próxima recompensa.
- **Cargo:** `/cargo nome:Seu nome cor:#E1306C` custa **200 ovocoins**, cria o cargo e o atribui ao comprador. O nome pode ter até 100 caracteres; a cor aceita seis dígitos hexadecimais, com ou sem `#`. É uma compra permanente, limitada a um cargo por membro. O bot não concede permissões, não torna o cargo mencionável e não promove a posição dele. A cor visível do membro depende dos cargos acima; a moderação pode ajustar a posição conforme as regras do servidor.

`ID_CANAL_BAUS` permite trocar o canal de drops. Neste servidor há um destino padrão; em outro servidor, preencha essa variável para ativar as ovocoins. O bot precisa ver o canal, enviar mensagens e inserir links/embeds. Para entregar cargos, precisa de **Gerenciar Cargos**, com seu cargo acima da última posição. O registro de `/saldo` e `/cargo` ocorre ao iniciar e preserva os outros comandos.

Tempo e drops são verificados a cada 30 segundos, portanto a recompensa pode aparecer até 30 segundos depois do prazo. Apenas o tempo observado enquanto o bot está conectado conta; ele não estima tempo offline. Ao iniciar ou reconectar, quem já estiver em call começa a contar a partir desse momento, mantendo o progresso anteriormente salvo. Desligamentos normais salvam o progresso; uma queda abrupta pode perder até o último intervalo não salvo. Após ficar offline, o bot agenda um novo intervalo, sem soltar baús acumulados.

Saldos, tempo, compras e vencedor do baú ficam em `dados/ovocoins-ID_DO_SERVIDOR.json`, fora do Git. **Preserve a pasta `dados` na hospedagem e execute uma única instância do bot.** A moeda é apenas interna ao servidor, sem integração com dinheiro real.

Uma compra interrompida mantém as 200 moedas reservadas e pode ser retomada com `/cargo`, sem novo débito, ou cancelada com `/cargo cancelar:true`. O cancelamento remove o cargo incompleto antes de devolver a reserva. Cargos alterados pela moderação exigem revisão da equipe. Uma compra concluída não pode ser reembolsada pelo comando; se a equipe excluir o cargo depois, o bot não o recria automaticamente.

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

## Instagram do servidor

O Instagram está desativado neste servidor. O antigo canal `1577976880731259021` e o cargo `1577979049274380378` foram excluídos; para reativar, defina `ATIVAR_INSTAGRAM=true` e informe os novos IDs. `ID_CANAL_INSTAGRAM` permite escolher outro canal. Configure o novo cargo autorizado em `ID_CARGO_INSTAGRAM`. Em outros servidores, preencha as duas variáveis para ativar o recurso.

Para publicar, use **`/ig midia:<arquivo> legenda:<texto>`** no canal de comandos (ou em outro canal do servidor que permita comandos). A publicação vai sempre para o canal de Instagram; a confirmação fica privada no canal de origem. Somente membros com o cargo autorizado podem publicar, mesmo que sejam administradores. O bot consulta o cargo atual no Discord a cada publicação. `midia` é obrigatória; `legenda` é opcional e tem até 2.000 caracteres. Para uma galeria, adicione as opções `midia2` até `midia10`. Mensagens comuns com anexos não são mais convertidas automaticamente. São aceitos até 10 arquivos por postagem, de até 10 MiB cada, nos formatos PNG, JPG, WebP, GIF, MP4, WebM e MOV. A reprodução de vídeos depende do formato suportado pelo cliente do Discord. Links de Tenor, YouTube e outros sites não são convertidos em postagens; envie o arquivo da mídia.

O card usa a cor `#E1306C`, ícone de Instagram rosa e `Post by @autor` no topo, mídia no centro e três botões dentro do card:

- **Curtir:** adiciona ou remove a curtida do usuário e atualiza o contador público. O coração fica preenchido enquanto houver pelo menos uma curtida e volta ao contorno quando a última for removida.
- **Favoritar:** salva ou remove a postagem dos favoritos privados. A resposta visível somente para quem clicou mostra a estrela preenchida ao salvar (contorno ao remover) e **Meus favoritos**, com links e paginação. O botão público mantém o contorno: mensagens compartilhadas não têm ícones diferentes para cada membro, e favoritos são individuais.
- **Configurar:** somente o autor pode abrir o menu, editar/remover a legenda ou excluir a postagem. A exclusão pede confirmação.

Os cards usam **Components V2**, com Container e Media Gallery, para colocar imagens, GIFs, vídeos e botões no mesmo bloco. A API controla as margens, o tamanho dos botões, o player de vídeo e a animação de GIFs; não permite CSS arbitrário. Os componentes internos `findExportedComponentLazy(...)` não são executados pelo bot: ícones equivalentes de câmera, coração, estrela e martelo são emojis próprios da aplicação, desenhados em rosa. O código reaproveita esses emojis e cadastra os que faltarem ao iniciar. Se o cadastro estiver indisponível, usa emojis padrão e informa a falha no terminal.

O bot reenvia as mídias como anexos da própria postagem e confirma o envio após salvar os dados. Se o registro falhar, tenta remover a postagem incompleta. Para remover um card, o autor usa **Configurar → Excluir postagem**; os comandos de limpeza de chat não removem cards enviados pelo bot. A legenda do `/ig` não executa comandos de limpeza.

Postagens, curtidas, favoritos e autoria ficam em `dados/instagram.json`, fora do Git. Preserve a pasta `dados` em armazenamento persistente na hospedagem e execute uma única instância do bot. Os botões continuam funcionando após reiniciar desde que o arquivo seja mantido. Excluir manualmente um card ou seu canal também remove seu registro quando o bot recebe o evento. Eventos de exclusão ocorridos enquanto o bot está desligado não são reconciliados automaticamente.

No canal Instagram, o bot precisa de **Ver Canal**, **Enviar Mensagens**, **Inserir Links**, **Anexar Arquivos**, **Ler Histórico de Mensagens**. No canal de origem, os membros precisam poder usar comandos de aplicação. O bot registra ou atualiza somente `/ig` ao iniciar, sem substituir outros comandos. A restrição por cargo é validada pelo bot; o comando pode aparecer na lista para quem não tem o cargo, mas a publicação será recusada. Os ícones pertencem à aplicação, sem exigir Gerenciar Emojis do servidor. Não há integração com contas do Instagram: as postagens ficam somente no Discord.

Os PNGs dos ícones estão em `assets/instagram`. Para regenerá-los no Windows: `powershell -File scripts/gerar-icones-instagram.ps1`. A hospedagem usa os PNGs já incluídos no repositório e não precisa executar esse script.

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
- [Components V2 e Media Gallery](https://docs.discord.com/developers/components/reference)
- [Emojis da aplicação](https://docs.discord.com/developers/resources/emoji#application-owned-emoji)

## Atualização: drops desativados

Os baús aleatórios foram desativados. Botões antigos não pagam moedas. Saldos existentes, recompensas por call e compra de cargos permanecem. O canal 1579392779799232614 recebe avisos de início e encerramento normal; quedas abruptas não permitem aviso de offline. ID_CANAL_STATUS permite alterar esse destino.

## Mensagens do criador

Use /falar canal:#canal mensagem:texto. Somente o usuário 1338565354267607182 pode enviar. O bot publica em canais de texto do servidor configurado e confirma em privado. Limite de 2.000 caracteres; menções não disparam notificações. Outros usuários podem ver o comando, mas não conseguem executá-lo.


## Match

Use `/match usuario:@pessoa` para combinar você com outra pessoa. O bot envia uma imagem com avatares, coração e medidor de 0 a 100%. É uma brincadeira: o resultado é fixo por casal, servidor e dia de São Paulo. Auto-match e bots não são aceitos. O bot precisa de Enviar Mensagens e Anexar Arquivos no canal. Execute npm install ao atualizar para instalar sharp, usado na geração das imagens.

## Backup seletivo de canais

Somente administradores podem usar `/backup` e `/recuperar`.

- `/backup canal:#canal guardar:true`: salva texto, voz ou categoria e acompanha atualizações enquanto o bot estiver online. Selecionar uma categoria salva somente ela, não seleciona automaticamente seus filhos.
- `/backup canal:#canal guardar:false`: remove o backup e deixa de acompanhar.
- `/backup`: lista todos os registros; `pagina:2` mostra a próxima página.
- `/backup id:ID guardar:false`: apaga o backup de um canal que já não existe.
- `/recuperar`: lista canais apagados com backup; aceita `pagina`.
- `/recuperar id:ID`: recria o escolhido, com novo ID. Republica as mensagens e os anexos arquivados como mensagens do bot. Não restaura os IDs originais, convites, threads ou configurações externas de bots. Fóruns, anúncios e palcos não são suportados nesta versão.

Nome, tópico, posição, categoria, permissões explícitas e configurações básicas de texto/voz são salvos. A categoria precisa existir ou ter sido recuperada antes dos filhos. Cargos excluídos usados nas permissões bloqueiam a restauração; o bot não remove restrições para prosseguir. O bot precisa de Gerenciar Canais e Gerenciar Cargos. Atualize as referências aos IDs antigos após recuperar.

Preserve `dados/backup-ID_DO_SERVIDOR.json` na hospedagem e mantenha uma só instância do bot. Canais que nunca tiveram backup ativado não podem ser reconstruídos por este recurso. Alterações feitas enquanto o bot estava offline só são sincronizadas se o canal ainda existir ao reconectar/iniciar. Um timeout ou erro de gravação durante a criação pode deixar o registro pendente: a moderação deve conferir o novo canal e revisar o registro antes de liberar outra tentativa, evitando duplicações. Nenhum canal é recriado automaticamente.

## Mensagens e anexos no backup

Os canais já selecionados passam a ter seu histórico acessível copiado quando esta versão iniciar. `/backup canal:#canal guardar:true` também inicia uma varredura do histórico em segundo plano. Novas mensagens e edições são salvas enquanto o bot estiver conectado; exclusões posteriores não apagam a cópia já guardada. O bot precisa de Ver Canal, Ler Histórico de Mensagens e Message Content Intent.

A pasta `dados/mensagens-ID_DO_SERVIDOR/` contém o texto, autor, data, referências de respostas, JSON de embeds e os bytes de fotos, vídeos e demais arquivos anexados. Preserve toda a pasta `dados` em disco persistente, com espaço para o histórico. Não há limite total de armazenamento configurado. Downloads têm limite de 512 MiB por arquivo e prazo de 120 segundos; falhas são registradas e exibidas no resumo de `/backup`. Ativar novamente o backup tenta copiar os anexos faltantes enquanto as mensagens e arquivos ainda estiverem acessíveis.

`/recuperar id:ID` recria o canal e republica o histórico em ordem, indicando autor e data original, sem pings. Textos longos são divididos; anexos são reenviados como arquivos em mensagens separadas. Embeds completos ficam no arquivo JSON, não são reconstruídos visualmente. Reações, figurinhas, threads e mídias externas incorporadas por links não são copiadas como arquivos. Arquivos maiores que o limite de upload informado pelo Discord ficam no disco e geram um aviso no canal; nunca são anunciados como reenviados.

O processo usa checkpoints para retomar com `/recuperar id:ID_ORIGINAL`, sem repetir envios confirmados. Se um envio teve resultado incerto (timeout ou queda antes de salvar a confirmação), a retomada bloqueia para revisão manual do checkpoint e do canal. A confirmação privada pode expirar em históricos muito longos; consulte os logs para o andamento. O canal recuperado herda o arquivo do histórico para permitir backups futuros.

`guardar:false` remove o backup selecionado e seus arquivos locais, depois de interromper a captura. Cópias herdadas por canais recuperados são independentes. Mensagens ou arquivos apagados antes de serem copiados não podem ser recuperados. Não apague o canal original enquanto o resumo indicar cópia em andamento ou falhas.

## Backup de categoria inteira

Use `/backupgeral categoria_id:ID_DA_CATEGORIA`. Somente administradores podem executar. Salva a categoria e seleciona todos os seus canais atuais de texto e voz para guardar estrutura, mensagens e anexos. Históricos são copiados em segundo plano, um canal de cada vez; acompanhe com `/backup` e aguarde a conclusão antes de apagar canais. Canais sem acesso, de tipos não suportados ou com recuperação pendente são informados na resposta e não são incluídos nesta operação.

Canais criados ou movidos para a categoria posteriormente exigem executar `/backupgeral` novamente. Outros backups existentes são preservados. Para excluir um canal da seleção, use `/backup canal:#canal guardar:false`; executar o backup geral novamente o seleciona de novo se ele continuar na categoria. A recuperação continua sendo feita por `/recuperar`, recuperando a categoria antes de seus filhos.
