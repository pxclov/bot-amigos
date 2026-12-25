# reffgirls

Bot de Discord em Node.js com mensagens de log em português.

## Funcionalidades

- Atribui o cargo **Membro** a quem entrar (incluindo bots).
- Registra entrada e saída do servidor.
- Registra entrada, saída e troca de canal de voz.
- Registra ativação/desativação do microfone e dos ouvidos, pelo usuário ou pela moderação.
- Registra aplicação, alteração e remoção manual de castigos (timeout).
- Registra bans, remoções de bans e expulsões, com responsável e motivo quando disponíveis.
- `r!ban usuario:@membro motivo:...` bane um membro, respeitando permissões e hierarquia de cargos.
- Envia os logs para canais separados por categoria, sem disparar menções.
- Os comandos `cl` e `tomalerda`, sem barra, apagam as mensagens do próprio autor no canal.
- `eliefi` faz a mesma limpeza para dois usuários autorizados e bloqueia a limpeza dos demais naquele chat por 10 minutos ou até o nuke do canal.
- Registra mensagens editadas e apagadas, e guarda em TXT o que `cl`, `tomalerda` e `eliefi` vão apagar.
- Publica fotos, GIFs e vídeos pelo comando `r!ig`, restrito ao cargo configurado, em cards rosas com curtidas, favoritos privados e configuração pelo autor.

## Comandos por mensagem

O prefixo é **`r!`**. Use `r!ajuda` no chat para consultar os comandos. Exemplos:

- `r!ban @pessoa motivo do banimento`
- `r!match @pessoa`
- `r!canais` — somente administradores; cria os canais de log e de Instagram que faltam e passa a usá-los na hora.
- `r!nuke` — somente administradores; pede confirmação e então recria o canal de texto atual com o mesmo nome, categoria e permissões e apaga o histórico original. O canal passa a ter outro ID. Atualize os destinos de logs e Instagram se apontavam para ele; backups existentes continuam recuperáveis pelo ID original.
- `r!backup #canal true`, `r!backup #canal false`, `r!backup pagina:2`
- `r!backupgeral ID_DA_CATEGORIA`, `r!recuperar`, `r!recuperar ID_DO_BACKUP`
- `r!ig` abre o painel de postagem: escolha a legenda e depois mande a foto, o GIF ou o vídeo no chat.
- `r!falar #canal texto` (contas autorizadas), `r!cl`, `r!tomalerda`, `r!eliefi`.

Também aceita opções nomeadas, como `r!backup canal:#canal guardar:false`. Use aspas para valores de várias palavras antes de outras opções. Os comandos antigos sem prefixo de limpeza continuam compatíveis.

**As respostas são diretas**: o comando executa ao ser enviado e o bot responde à própria mensagem, no mesmo canal, visível para todos, sem botão, sem DM e sem notificar ninguém. O comando e a resposta não são apagados. Quando a operação demora, a resposta começa como “Processando…” e é editada com o resultado. Cada comando continua conferindo as próprias permissões. Quando falta algo, o bot diz o que falta e mostra um exemplo; é o que acontece ao enviar `r!ban`, `r!falar` ou `r!backupgeral` sozinhos. Exceções: `r!ig` tem painel próprio, e `cl`, `tomalerda` e `eliefi` apagam mensagens, como descrito abaixo. Os comandos com barra deste bot são removidos na inicialização do servidor configurado.

**`r!nuke` é o único que pede confirmação.** O bot responde avisando que vai apagar todo o histórico e recriar o canal, com os botões **Apagar histórico** e **Cancelar**. Só quem enviou o comando pode clicar, em até 1 minuto; depois disso os botões somem. Cancelar ou deixar o prazo passar não altera o canal. A permissão de Administrador e as permissões do bot são conferidas antes do aviso e de novo no clique, e cliques repetidos executam uma vez só. A confirmação final aparece no canal novo. Se algo falhar no meio, o bot diz até onde chegou e não tenta de novo sozinho. Um pedido aberto não sobrevive ao reinício do bot; basta enviar `r!nuke` outra vez.

O servidor agora é **reffgirls**, ID `1560077048628777062`. Configure esse ID também no painel da hospedagem. Até informar os novos cargos e canais, use `ATIVAR_CARGO_AUTOMATICO=false`, `ATIVAR_LOGS=false` e `ATIVAR_INSTAGRAM=false`. Para ativar, preencha os IDs correspondentes e mude as opções para `true`. O arquivo `.env` local não é enviado ao GitHub; variáveis da hospedagem têm prioridade.

## Configuração

1. Instale o **Node.js 22.12 ou superior**.
2. Abra o [Discord Developer Portal](https://discord.com/developers/applications), crie uma aplicação e abra a seção **Bot**.
3. Na seção Bot, habilite **Server Members Intent** e **Message Content Intent** em Privileged Gateway Intents e salve. O segundo é necessário para reconhecer todos os comandos com prefixo `r!`. Copie o token usando Reset Token, se necessário. Guarde o token somente no arquivo `.env`; não o envie em chats nem publique no GitHub. Presence Intent não é necessário. Se aparecer `Used disallowed intents`, confira essas duas opções antes de reiniciar.
4. Em **OAuth2 > URL Generator**, selecione o escopo **bot** e as permissões **Manage Roles**, **View Audit Log**, **View Channels**, **Send Messages**, **Embed Links**, **Attach Files**, **Read Message History** e **Manage Messages**, **Manage Channels** (nuke) e **Ban Members** (ban). Abra o link gerado e adicione o bot ao servidor. Se o bot já está no servidor, ajuste essas permissões no cargo e nos canais.
5. No servidor, crie o cargo **Membro** e coloque o cargo do bot **acima dele**. Crie os canais de texto para entrada e saída de membros, entrada e saída de call, mute e moderação. Em todos eles, permita que o bot veja o canal, envie mensagens e insira links/embeds. **Os canais de log precisam ser visíveis somente para o bot e administradores**; o bot recusa os que outras pessoas conseguem ver.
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
   ID_CANAL_MENSAGENS=id_do_canal_de_mensagens_e_arquivos
   ID_CANAL_INSTAGRAM=id_do_canal_de_postagens
   ```

9. Inicie:

   ```powershell
   npm start
   ```

O terminal confirma a conexão e o canal de moderação recebe uma mensagem de bot online. Para parar, pressione **Ctrl+C**. O processo e o computador precisam permanecer ligados para o bot funcionar; hospedagem não está incluída neste projeto.

## Visual dos logs

Cada log mostra o ícone e o título do evento, a foto do membro e as seções **Usuário**, **Detalhes** e **Responsável** (moderação e convites). O rodapé traz o nome, o ícone do servidor e o horário. Entradas e saídas informam tag, ID, data de criação da conta e total de membros. O formato fica em `src/logs-visual.js`.

## Destino dos logs

| Variável | Eventos |
| --- | --- |
| `ID_CANAL_ENTRADA` | Entrada no servidor e falha na atribuição de cargo |
| `ID_CANAL_SAIDA` | Saída do servidor |
| `ID_CANAL_VOZ` | Mute/desmute de microfone e ouvidos |
| `ID_CANAL_ENTRADA_CALL` | Entrada na call, incluindo chegada após trocar de canal |
| `ID_CANAL_SAIDA_CALL` | Saída da call, incluindo saída para outro canal |
| `ID_CANAL_MODERACAO` | Castigos, bans, desbans, expulsões e aviso de bot online |
| `ID_CANAL_CONVITE` | Convites criados, com link, canal, limite de usos, duração e quem criou. O bot precisa de Gerenciar Canais |
| `ID_CANAL_LIMPEZA` | Conclusão de cl, tomalerda e eliefi, com membro, canal, quantidade apagada, comando e prazo de bloqueio quando aplicável |
| `ID_CANAL_MENSAGENS` | Mensagens editadas e apagadas, arquivos TXT das limpezas e o resultado delas |

### Canais criados pelo bot

Com `ATIVAR_LOGS=true`, os IDs de entrada, saída, entrada e saída de call, moderação e convites são opcionais. Ao iniciar, o bot procura os que estiverem sem ID, ou com ID de um canal apagado, pelos nomes `・entrada`, `・saida`, `・entrada-call`, `・saida-call`, `・bans` e `・convite`. Ele não cria nada ao iniciar: um administrador envia `r!canais` para criar os que faltam. Para o Instagram, o nome é `insta`, com `ATIVAR_INSTAGRAM=true` e `ID_CARGO_INSTAGRAM` preenchido.

Canais existentes nunca são duplicados nem alterados. Os de log criados pelo bot ficam visíveis somente para administradores, na mesma categoria dos outros logs; o do Instagram segue as permissões do servidor. O tópico do canal criado permite reconhecê-lo após renomear ou reiniciar, então não apague esse texto. Mute, limpeza e mensagens não são criados: exigem um ID.

### Privacidade dos logs

Um log só é enviado se apenas o bot e administradores conseguirem ver o canal. Vale para todas as categorias, incluindo mute, limpeza, mensagens e status, com canal achado pelo nome, pelo tópico ou informado por ID. O bot confere `@everyone`, cada cargo, as permissões individuais, o que vem da categoria e as próprias permissões. Outro bot sem Administrador também conta como alguém de fora. O canal do Instagram pode ser público.

O resultado fica em memória (`src/estado-logs.js`): cada canal está **seguro**, **inseguro** ou **pendente**, e só o seguro recebe logs. Enviar ou descartar um log não consulta permissões no Discord. O bot confere de novo:

- **Quando algo muda:** permissões, categoria ou exclusão do canal, cargos, dono do servidor, o próprio bot ou alguém com permissão individual. O canal fica pendente na hora e é conferido 1 segundo depois, juntando mudanças próximas. Normalmente os dados do evento bastam; o que faltar é consultado.
- **A cada 5 minutos, ao iniciar, ao reconectar e em `r!canais`:** consulta completa, com 3 chamadas mais uma por membro com permissão individual, para todos os canais juntos.
- **Depois de uma falha:** nova tentativa em 30 segundos. Uma aprovação vale no máximo 6 minutos.

Enquanto o canal não estiver seguro, os logs dele são descartados: não vão para outro canal, não ficam guardados e não são reenviados. O terminal mostra canal, categorias e motivo quando a situação muda, sem o conteúdo. O bot não muda permissões nem cria um substituto. Para resolver, negue **Ver Canal** para `@everyone` e retire **Ver Canal** dos cargos e membros que não são administradores; os logs voltam sem reiniciar.

**Limitação:** a proteção não é instantânea nem absoluta. Entre a mudança no Discord e a chegada do evento ao bot, um log ainda pode sair. Se um evento se perder, a mudança só é percebida na conferência de 5 minutos. Quem ganha acesso ao canal também vê os logs antigos que já estavam nele.

Opcionalmente, `ID_CANAL_LOGS` define um canal padrão para as categorias sem configuração específica, exceto limpeza e mensagens.

Para ativar os logs de limpeza, use `ATIVAR_LOGS=true` e `ATIVAR_LOGS_LIMPEZA=true` e informe um canal existente em `ID_CANAL_LIMPEZA`. Os avisos de limpeza nunca usam o canal de moderação ou o canal geral como alternativa.

O terminal mostra `Logs de limpeza: desativados` quando a categoria está desligada. Variáveis definidas pelo painel da hospedagem têm prioridade sobre o `.env`.

Uma troca de call gera dois registros: saída do canal anterior e entrada no novo, com os canais de origem e destino. Se `ID_CANAL_ENTRADA_CALL` ou `ID_CANAL_SAIDA_CALL` estiver vazio, essa categoria usa `ID_CANAL_VOZ` e, na ausência dele, `ID_CANAL_LOGS`. Ao atualizar uma hospedagem, adicione as duas novas variáveis ao ambiente dela e reinicie o bot; o `.env` local não é enviado ao GitHub.

As variáveis de ambiente agora usam nomes em português. Ao atualizar uma instalação anterior, renomeie as chaves do `.env` conforme o `.env.example`, preservando os valores do token e dos IDs. Os nomes antigos em inglês não são mais utilizados.

## Mensagens editadas e apagadas

Com `ATIVAR_LOGS=true` e `ID_CANAL_MENSAGENS` preenchido, o bot registra nesse canal:

- **Edições:** autor, canal, ID, link, texto antes e depois, horário e anexos adicionados ou removidos. Mudanças que não mexem no texto nem nos anexos, como a prévia de um link, são ignoradas.
- **Exclusões:** autor, canal, ID, texto, anexos (nome, tipo e URL), data da mensagem e horário em que a exclusão foi observada. Uma exclusão em lote vira um resumo só, com os detalhes em TXT.

Textos longos vão inteiros em um TXT junto do log. O canal segue a mesma regra de privacidade dos outros logs e não tem canal alternativo. O bot precisa também de **Anexar Arquivos** nele; sem essa permissão, os logs saem sem o TXT e as limpezas não apagam nada. Mensagens do próprio bot, dos canais de log configurados e de outros servidores não são registradas.

**Limitações:**

- O conteúdo vem da memória do bot, que guarda até 200 mensagens recentes por canal e some ao reiniciar. Mensagens mais antigas, não observadas ou anteriores ao reinício aparecem com o conteúdo como não disponível. Nada é salvo em disco para esses logs.
- O Discord não informa quem apagou uma mensagem, então o log não aponta ninguém. Em uma mensagem fora da memória, o autor também não é conhecido; pode até ser uma mensagem do próprio bot.
- Os anexos não são baixados. Os links podem expirar ou parar de funcionar depois da exclusão.
- Apagar um canal inteiro, como no `r!nuke`, não gera logs das mensagens dele.

## Banir um membro

Use **`r!ban usuario:@membro`**. Opcionalmente, preencha `motivo` (até 400 caracteres). Enviar só `r!ban` mostra um exemplo de uso. A confirmação aparece como resposta ao comando, no mesmo canal.

Quem usa o comando e o bot precisam da permissão **Banir Membros**. O alvo precisa estar abaixo do cargo mais alto de ambos; o dono do servidor pode ignorar a própria hierarquia, mas a do bot continua valendo. Não permite banir a si mesmo, o dono ou o próprio bot. O comando só aceita membros do servidor configurado e preserva suas mensagens anteriores.

O evento de auditoria envia o registro ao canal `ID_CANAL_MODERACAO`, como os demais bans. O bot aparece como executor e o motivo inclui o ID de quem usou `r!ban`, além do motivo informado. Não é gerado um segundo log pelo comando.

## Limpar as próprias mensagens

Envie **apenas** `r!cl` ou `r!tomalerda` (também aceita `cl` e `tomalerda`) em um chat do servidor, sem `/` e sem mencionar alguém. Os dois comandos fazem a mesma coisa e aceitam maiúsculas e espaços nas pontas. Qualquer membro pode usar para apagar suas próprias mensagens, exceto durante um bloqueio do `eliefi`; as mensagens de outras pessoas são preservadas.

O bot percorre todo o histórico acessível daquele canal, em páginas de 100, e seleciona as mensagens do autor anteriores ao comando, além do próprio comando. **Antes de apagar, envia essa seleção em TXT ao canal `ID_CANAL_MENSAGENS`.** Só depois que todos os arquivos forem confirmados as exclusões começam, e elas usam exatamente essa seleção. A mensagem com `cl` ou `tomalerda` é a primeira a sumir depois do arquivo; a de `eliefi` some no fim. Mensagens com mais de 14 dias são apagadas individualmente, respeitando os limites da API; históricos grandes podem demorar. Mensagens enviadas depois do comando ficam para a próxima limpeza. Uma thread é tratada como um chat separado; o comando não percorre outros canais ou threads.

**Se o arquivo não puder ser guardado, nada é apagado**, nem a mensagem do comando: `ATIVAR_LOGS=false`, canal sem configuração, visível para outras pessoas, ainda em conferência, sem acesso ou com falha em qualquer parte. O bot avisa no chat, sem mostrar o conteúdo.

### Arquivo TXT da limpeza

- Nome: `limpeza-CANAL-USUARIO-DATA-parte-001.txt`, com IDs e o horário de São Paulo. Históricos grandes viram várias partes de até 4 MiB.
- Conteúdo em UTF-8: servidor, canal, autor, comando, data com fuso, quantidade e, da mais antiga para a mais recente, ID, autor, data, texto completo e anexos (nome, tipo, tamanho e URL) de cada mensagem. O texto aparece recuado para não se confundir com os dados do relatório.
- É a seleção feita antes da exclusão, não a prova de que tudo foi apagado. O resultado vem em outra mensagem no mesmo canal: **concluída**, **parcial** ou **cancelada**, com as quantidades arquivada e apagada e as falhas.
- Fotos e vídeos não são baixados. **Os links de anexos podem expirar ou parar de funcionar depois da exclusão.** Figurinhas, enquetes e mensagens encaminhadas são anotadas em texto; de embeds, só a quantidade.
- Durante a limpeza, a seleção fica em `dados/temporarios-limpeza`, fora do Git, e é removida no fim. Sobras de uma queda são removidas ao iniciar o bot.

Se uma mensagem selecionada for editada antes de ser apagada, ela é mantida e contada no resumo. Mensagens que outra pessoa já removeu não interrompem a limpeza. As exclusões da própria limpeza não geram logs individuais. O processo não é atômico: uma edição feita no instante entre a última conferência e a exclusão pode não ser percebida, embora ainda apareça no log de edições. Depois de uma exclusão em lote, a quantidade apagada é a que o Discord aceitou.

Avisos gerados pelo Discord e a mensagem de abertura de uma thread são preservados. Em tópicos, envie o comando como uma resposta, não como a publicação inicial.

O bot precisa de **Ver Canal**, **Ler Histórico de Mensagens** e **Gerenciar Mensagens** no chat usado. Para avisar sobre erros, precisa também de **Enviar Mensagens** (ou **Enviar Mensagens em Threads**, quando aplicável). A conclusão também é registrada em `ID_CANAL_LIMPEZA`, se configurado, sem o TXT. Uma segunda solicitação do mesmo autor no mesmo canal é recusada com um aviso enquanto a primeira estiver em andamento. Se a limpeza falhar no meio, o bot avisa e registra como parcial; é possível tentar novamente. Limpezas não são retomadas após reiniciar: em um encerramento normal o bot tenta registrar a limpeza como parcial, mas em uma queda repentina só o TXT já enviado permanece.

## Eliefi e bloqueio temporário

Somente os usuários `1390601734132596837` e `530971580780511244` podem enviar `eliefi`, sem barra. O comando limpa as mensagens do próprio autor e ativa um bloqueio de **10 minutos no chat onde foi usado**. Durante esse prazo, os demais usuários não podem usar `cl` nem `tomalerda` nesse chat; recebem um aviso com o tempo restante. Os dois usuários autorizados continuam podendo usar os três comandos.

O prazo começa após validar as permissões do bot e o canal do arquivo TXT, antes de ler o histórico. Cada novo `eliefi` autorizado que iniciar uma limpeza renova os 10 minutos. Se a limpeza falhar depois da ativação, o bloqueio permanece até expirar. Limpezas de outros usuários que já estavam em andamento são interrompidas antes de novas exclusões; requisições já enviadas ao Discord podem concluir.

O bloqueio termina ao completar os 10 minutos ou quando o canal é excluído. Um nuke que apaga e recria o chat, como o `r!nuke`, produz um novo ID, que não herda o bloqueio. Apagar apenas as mensagens, sem excluir o canal, não é tratado como nuke.

Os bloqueios são salvos em `dados/bloqueios-limpeza.json`, fora do Git, e recarregados ao reiniciar. Mantenha a pasta `dados` em armazenamento persistente na hospedagem e execute uma única instância do bot. Se a hospedagem apagar essa pasta em um novo deploy, os bloqueios salvos também serão perdidos. Um arquivo inválido impede a inicialização e gera um erro no terminal, em vez de liberar silenciosamente os usuários.

## Instagram do servidor

O Instagram fica desativado até configurar os IDs do reffgirls. Para ativar, defina `ATIVAR_INSTAGRAM=true` e informe os novos IDs. `ID_CANAL_INSTAGRAM` permite escolher outro canal. Configure o novo cargo autorizado em `ID_CARGO_INSTAGRAM`. Em outros servidores, preencha as duas variáveis para ativar o recurso.

Para publicar, envie **`r!ig`** no canal de comandos (ou em outro canal do servidor que permita comandos). O bot responde com o botão **Abrir painel**; ao clicar, o painel aparece somente para a pessoa, e o `r!ig` e o botão saem do chat (o Discord só permite mensagem privada em resposta a um clique). No painel, em **Escrever legenda** a pessoa preenche a caixa ou a deixa em branco e envia; **Postar sem legenda** pula essa parte. Depois ela manda a foto, o GIF ou o vídeo no mesmo chat, e o bot publica, apaga a mensagem com a mídia do chat de origem e mostra o link no painel. Se a publicação falhar, a mídia não é apagada. Só quem abriu o painel pode usá-lo, e cada etapa expira em 5 minutos. Um painel aberto não sobrevive ao reinício do bot; basta enviar `r!ig` de novo. Também é possível anexar a mídia direto na mensagem `r!ig legenda`, sem painel, com a confirmação por DM ou no chat. A publicação vai sempre para o canal de Instagram. Somente membros com o cargo autorizado podem publicar, mesmo que sejam administradores. O bot consulta o cargo atual no Discord a cada publicação. A legenda é opcional e tem até 2.000 caracteres. Para uma galeria, anexe de 2 a 10 arquivos à mesma mensagem. Sem um painel aberto, mensagens comuns com anexos não viram postagem. São aceitos até 10 arquivos por postagem, de até 10 MiB cada, nos formatos PNG, JPG, WebP, GIF, MP4, WebM e MOV. A reprodução de vídeos depende do formato suportado pelo cliente do Discord. Links de Tenor, YouTube e outros sites não são convertidos em postagens; envie o arquivo da mídia.

O card usa a cor `#E1306C`, ícone de Instagram rosa e `Post by @autor` no topo, mídia no centro e três botões dentro do card:

- **Curtir:** adiciona ou remove a curtida do usuário e atualiza o contador público. O coração fica preenchido enquanto houver pelo menos uma curtida e volta ao contorno quando a última for removida.
- **Favoritar:** salva ou remove a postagem dos favoritos privados. A resposta visível somente para quem clicou mostra a estrela preenchida ao salvar (contorno ao remover) e **Meus favoritos**, com links e paginação. O botão público mantém o contorno: mensagens compartilhadas não têm ícones diferentes para cada membro, e favoritos são individuais.
- **Configurar:** somente o autor pode abrir o menu, editar/remover a legenda ou excluir a postagem. A exclusão pede confirmação.

Os cards usam **Components V2**, com Container e Media Gallery, para colocar imagens, GIFs, vídeos e botões no mesmo bloco. A API controla as margens, o tamanho dos botões, o player de vídeo e a animação de GIFs; não permite CSS arbitrário. Os componentes internos `findExportedComponentLazy(...)` não são executados pelo bot: ícones equivalentes de câmera, coração, estrela e martelo são emojis próprios da aplicação, desenhados em rosa. O código reaproveita esses emojis e cadastra os que faltarem ao iniciar. Se o cadastro estiver indisponível, usa emojis padrão e informa a falha no terminal.

O bot reenvia as mídias como anexos da própria postagem e confirma o envio após salvar os dados. Se o registro falhar, tenta remover a postagem incompleta. Para remover um card, o autor usa **Configurar → Excluir postagem**; os comandos de limpeza de chat não removem cards enviados pelo bot. A legenda do `r!ig` não executa comandos de limpeza.

Postagens, curtidas, favoritos e autoria ficam em `dados/instagram.json`, fora do Git. Preserve a pasta `dados` em armazenamento persistente na hospedagem e execute uma única instância do bot. Os botões continuam funcionando após reiniciar desde que o arquivo seja mantido. Excluir manualmente um card ou seu canal também remove seu registro quando o bot recebe o evento. Eventos de exclusão ocorridos enquanto o bot está desligado não são reconciliados automaticamente.

No canal Instagram, o bot precisa de **Ver Canal**, **Enviar Mensagens**, **Inserir Links**, **Anexar Arquivos**, **Ler Histórico de Mensagens**. No canal de origem, os membros precisam poder enviar mensagens e anexar arquivos. A restrição por cargo é validada pelo bot a cada publicação. Os ícones pertencem à aplicação, sem exigir Gerenciar Emojis do servidor. Não há integração com contas do Instagram: as postagens ficam somente no Discord.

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

## Status do bot

O canal 1579392779799232614 recebe avisos de início e encerramento normal; quedas abruptas não permitem aviso de offline. ID_CANAL_STATUS permite alterar esse destino.

## Mensagens pelo bot

Use r!falar canal:#canal mensagem:texto. Enviar só r!falar mostra um exemplo de uso. Somente os usuários 1338565354267607182 e 682723079079854124 podem enviar. O bot publica em canais de texto do servidor configurado e confirma respondendo ao comando. Limite de 2.000 caracteres; menções não disparam notificações. Outros usuários podem ver o comando, mas não conseguem executá-lo.


## Match

Use `r!match usuario:@pessoa` para combinar você com outra pessoa. O bot envia uma imagem com avatares, coração e medidor de 0 a 100%. É uma brincadeira: o resultado é fixo por casal, servidor e dia de São Paulo. Auto-match e bots não são aceitos. O bot precisa de Enviar Mensagens e Anexar Arquivos no canal. Execute npm install ao atualizar para instalar sharp, usado na geração das imagens.

## Backup seletivo de canais

Somente administradores podem usar `r!backup` e `r!recuperar`.

- `r!backup canal:#canal guardar:true`: salva texto, voz ou categoria e acompanha atualizações enquanto o bot estiver online. Selecionar uma categoria salva somente ela, não seleciona automaticamente seus filhos.
- `r!backup canal:#canal guardar:false`: remove o backup e deixa de acompanhar.
- `r!backup`: lista todos os registros; `pagina:2` mostra a próxima página.
- `r!backup id:ID guardar:false`: apaga o backup de um canal que já não existe.
- `r!recuperar`: lista canais apagados com backup; aceita `pagina`.
- `r!recuperar id:ID`: recria o escolhido, com novo ID. Republica as mensagens e os anexos arquivados como mensagens do bot. Não restaura os IDs originais, convites, threads ou configurações externas de bots. Fóruns, anúncios e palcos não são suportados nesta versão.

Nome, tópico, posição, categoria, permissões explícitas e configurações básicas de texto/voz são salvos. A categoria precisa existir ou ter sido recuperada antes dos filhos. Cargos excluídos usados nas permissões bloqueiam a restauração; o bot não remove restrições para prosseguir. O bot precisa de Gerenciar Canais e Gerenciar Cargos. Atualize as referências aos IDs antigos após recuperar.

Preserve `dados/backup-ID_DO_SERVIDOR.json` na hospedagem e mantenha uma só instância do bot. Canais que nunca tiveram backup ativado não podem ser reconstruídos por este recurso. Alterações feitas enquanto o bot estava offline só são sincronizadas se o canal ainda existir ao reconectar/iniciar. Um timeout ou erro de gravação durante a criação pode deixar o registro pendente: a moderação deve conferir o novo canal e revisar o registro antes de liberar outra tentativa, evitando duplicações. Nenhum canal é recriado automaticamente.

## Mensagens e anexos no backup

Os canais já selecionados passam a ter seu histórico acessível copiado quando esta versão iniciar. `r!backup canal:#canal guardar:true` também inicia uma varredura do histórico em segundo plano. Novas mensagens e edições são salvas enquanto o bot estiver conectado; exclusões posteriores não apagam a cópia já guardada. O bot precisa de Ver Canal, Ler Histórico de Mensagens e Message Content Intent.

A pasta `dados/mensagens-ID_DO_SERVIDOR/` contém o texto, autor, data, referências de respostas, JSON de embeds e os bytes de fotos, vídeos e demais arquivos anexados. Preserve toda a pasta `dados` em disco persistente, com espaço para o histórico. Não há limite total de armazenamento configurado. Downloads têm limite de 512 MiB por arquivo e prazo de 120 segundos; falhas são registradas e exibidas no resumo de `r!backup`. Ativar novamente o backup tenta copiar os anexos faltantes enquanto as mensagens e arquivos ainda estiverem acessíveis.

`r!recuperar id:ID` recria o canal e republica o histórico em ordem, indicando autor e data original, sem pings. Textos longos são divididos; anexos são reenviados como arquivos em mensagens separadas. Embeds completos ficam no arquivo JSON, não são reconstruídos visualmente. Reações, figurinhas, threads e mídias externas incorporadas por links não são copiadas como arquivos. Arquivos maiores que o limite de upload informado pelo Discord ficam no disco e geram um aviso no canal; nunca são anunciados como reenviados.

O processo usa checkpoints para retomar com `r!recuperar id:ID_ORIGINAL`, sem repetir envios confirmados. Se um envio teve resultado incerto (timeout ou queda antes de salvar a confirmação), a retomada bloqueia para revisão manual do checkpoint e do canal. A resposta ao comando é atualizada quando a republicação termina; se o bot reiniciar antes, consulte os logs. O canal recuperado herda o arquivo do histórico para permitir backups futuros.

`guardar:false` remove o backup selecionado e seus arquivos locais, depois de interromper a captura. Cópias herdadas por canais recuperados são independentes. Mensagens ou arquivos apagados antes de serem copiados não podem ser recuperados. Não apague o canal original enquanto o resumo indicar cópia em andamento ou falhas.

## Backup de categoria inteira

Use `r!backupgeral categoria_id:ID_DA_CATEGORIA`. Somente administradores podem executar. Salva a categoria e seleciona todos os seus canais atuais de texto e voz para guardar estrutura, mensagens e anexos. Históricos são copiados em segundo plano, um canal de cada vez; acompanhe com `r!backup` e aguarde a conclusão antes de apagar canais. Canais sem acesso, de tipos não suportados ou com recuperação pendente são informados na resposta e não são incluídos nesta operação.

Canais criados ou movidos para a categoria posteriormente exigem executar `r!backupgeral` novamente. Outros backups existentes são preservados. Para excluir um canal da seleção, use `r!backup canal:#canal guardar:false`; executar o backup geral novamente o seleciona de novo se ele continuar na categoria. A recuperação continua sendo feita por `r!recuperar`, recuperando a categoria antes de seus filhos.
