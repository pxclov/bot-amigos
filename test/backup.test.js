import testar from 'node:test';
import verificar from 'node:assert/strict';
import {Collection,ChannelType,PermissionFlagsBits} from 'discord.js';
import {criarBackup,criarDadosBackup,copiarCanal,criarComandosBackup} from '../src/backup.js';
function cenario(){
 const dados=criarDadosBackup(),respostas=[],criados=[];let admin=true;
 const canal={id:'10',guildId:'s',name:'privado',type:ChannelType.GuildText,parentId:null,topic:'assunto',rawPosition:2,permissionOverwrites:{cache:new Collection([['s',{id:'s',type:0,allow:{bitfield:0n},deny:{bitfield:1024n}}]])}};
 const canais=new Collection([['10',canal]]);const cargos=new Collection([['s',{}]]);
 const servidor={id:'s',roles:{fetch:async()=>cargos},members:{fetch:async()=>({id:'autor',permissions:{has:()=>admin}}),fetchMe:async()=>({permissions:{has:()=>true}})},channels:{fetch:async()=>canais,create:async opcoes=>{criados.push(opcoes);const novo={...canal,id:'20'};canais.set('20',novo);return novo;}}};
 const opcoes={canal:null,guardar:null,id:null,pagina:null};const evento={commandName:'backup',isChatInputCommand:()=>true,guildId:'s',guild:servidor,user:{id:'autor'},deferReply:async()=>{},editReply:async r=>respostas.push(r),reply:async r=>respostas.push(r),options:{getString:k=>opcoes[k],getBoolean:k=>opcoes[k],getChannel:k=>opcoes[k],getInteger:k=>opcoes[k]}};
 const backup=criarBackup({dados,configuracao:{idServidor:'s'},registrarErro:()=>{}});
 return {dados,respostas,criados,canal,canais,cargos,servidor,opcoes,evento,backup,semAdmin:()=>{admin=false;}};
}
testar('backup é opt-in, acompanha mudanças e pode ser removido',async()=>{const c=cenario();c.backup.atualizar(c.canal);verificar.equal(c.dados.listar().length,0);c.opcoes.canal=c.canal;c.opcoes.guardar=true;await c.backup.aoInteragir(c.evento);c.canal.name='novo';c.backup.atualizar(c.canal);verificar.equal(c.dados.obter('10').nome,'novo');c.opcoes.guardar=false;await c.backup.aoInteragir(c.evento);verificar.equal(c.dados.listar().length,0);});
testar('recuperar lista só apagados e restaura permissões sem duplicar',async()=>{const c=cenario();c.dados.salvar(copiarCanal(c.canal));c.evento.commandName='recuperar';await c.backup.aoInteragir(c.evento);verificar.match(c.respostas.at(-1).content,/Nenhum/);c.canais.delete('10');await c.backup.aoInteragir(c.evento);verificar.match(c.respostas.at(-1).content,/privado/);c.opcoes.id='10';await c.backup.aoInteragir(c.evento);await c.backup.aoInteragir(c.evento);verificar.equal(c.criados.length,1);verificar.equal(c.criados[0].permissionOverwrites[0].deny,1024n);verificar.equal(c.dados.obter('10').restauradoId,'20');verificar.ok(c.dados.obter('20'));});
testar('sem administrador, sem cargo de permissão ou sem categoria não recria canal',async()=>{for(const tipo of ['admin','cargo','categoria']){const c=cenario();const salvo=copiarCanal(c.canal);if(tipo==='admin')c.semAdmin();if(tipo==='cargo')c.cargos.clear();if(tipo==='categoria')salvo.categoria='ausente';c.dados.salvar(salvo);c.canais.clear();c.evento.commandName='recuperar';c.opcoes.id='10';await c.backup.aoInteragir(c.evento);verificar.equal(c.criados.length,0);}});
testar('timeout ambíguo deixa recuperação pendente e impede duplicação após reinício',async()=>{const c=cenario();c.dados.salvar(copiarCanal(c.canal));c.canais.clear();c.evento.commandName='recuperar';c.opcoes.id='10';let tentativas=0;c.servidor.channels.create=async()=>{tentativas++;throw new Error('timeout');};await c.backup.aoInteragir(c.evento);const novo=criarBackup({dados:c.dados,configuracao:{idServidor:'s'},registrarErro:()=>{}});await novo.aoInteragir(c.evento);verificar.equal(tentativas,1);verificar.equal(c.dados.obter('10').pendente,true);});
testar('comandos limitam administração e tipos suportados',()=>{for(const comando of criarComandosBackup()){verificar.equal(comando.toJSON().default_member_permissions,String(PermissionFlagsBits.Administrator));}});
testar('backup persiste após reiniciar e não ignora arquivo corrompido',async contexto=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'bot-backup-'));
 contexto.after(()=>{verificar.equal(path.dirname(path.resolve(pasta)),path.resolve(os.tmpdir()));verificar.ok(path.basename(pasta).startsWith('bot-backup-'));fs.rmSync(pasta,{recursive:true});});
 const caminho=path.join(pasta,'dados.json');const dados=criarDadosBackup({caminho});const c=cenario();dados.salvar(copiarCanal(c.canal));verificar.equal(criarDadosBackup({caminho}).obter('10').permissoes[0].deny,'1024');fs.writeFileSync(caminho,'inválido');verificar.throws(()=>criarDadosBackup({caminho}),/Falha ao carregar/);
});
