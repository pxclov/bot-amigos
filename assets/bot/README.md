# Ícones das mensagens do bot

SVGs exportados pelo usuário do Icon Finder do Discord Canary. PNGs transparentes de 128 × 128 usados como emojis da aplicação. As cópias duplicadas recebidas não foram incluídas.

- DoorEnterIcon e DoorExitIcon identificam entradas e saídas de membros.
- MicrophoneIcon e VoiceXIcon identificam entradas e saídas de call.
- ModerationIcon identifica bans, expulsões e castigos.
- TrashIcon identifica limpezas.
- CloudUploadIcon e RetryIcon identificam backups e recuperações.
- CircleCheckIcon e CircleXIcon identificam o bot online e offline.
- WarningIcon identifica avisos e falhas.
- `convite` identifica convites criados; `usuario` e `detalhes` marcam as seções dos logs. Os três foram desenhados para este bot, não vieram do Icon Finder.

O carregamento em `src/icones.js` reutiliza emojis existentes pelo nome. Falhas usam emojis Unicode, sem impedir os comandos. Nos embeds de log, o desenho aparece junto ao cabeçalho. Respostas de comandos usam emojis personalizados no texto. Mensagens históricas republicadas pelo backup preservam seu conteúdo.

Os SVGs originais estão preservados. Os PNGs receberam verde para entrada/online, vermelho para saída/offline, amarelo para avisos/moderação e lilás para arquivos/limpeza. O uso não reativa recursos desativados.
