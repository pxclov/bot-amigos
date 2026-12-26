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
testar('respostas de backup dizem só o resultado e quem fez',async()=>{
 const c=cenario();c.opcoes.canal=c.canal;c.opcoes.guardar=true;await c.backup.aoInteragir(c.evento);verificar.equal(c.respostas.at(-1).content,'☁️ Backup de <#10> ativado por <@autor>.');
 c.opcoes.guardar=false;await c.backup.aoInteragir(c.evento);verificar.equal(c.respostas.at(-1).content,'🗑️ Backup de **privado** removido por <@autor>.');
});
testar('recuperação conta os anexos perdidos e avisa quando o reenvio para no meio',async()=>{
 const recuperar=async restaurar=>{const c=cenario();c.dados.salvar(copiarCanal(c.canal));c.canais.clear();c.evento.commandName='recuperar';c.opcoes.id='10';
  const backup=criarBackup({dados:c.dados,configuracao:{idServidor:'s'},registrarErro:()=>{},mensagens:{ocupado:()=>false,restaurar}});
  await backup.aoInteragir(c.evento);await new Promise(setImmediate);return c.respostas.at(-1).content;};
 verificar.equal(await recuperar(async()=>({mensagens:5,falhas:0})),'🔄 Canal <#20> recuperado por <@autor>.');
 verificar.match(await recuperar(async()=>({mensagens:5,falhas:2})),/Não consegui reenviar 2 anexos/);
 verificar.match(await recuperar(async()=>{throw new Error('segredo');}),/<#20> foi recriado, mas o reenvio das mensagens parou no meio[^]*r!recuperar 10/);
});
testar('comandos limitam administração e tipos suportados',()=>{for(const comando of criarComandosBackup()){verificar.equal(comando.toJSON().default_member_permissions,String(PermissionFlagsBits.Administrator));}});
testar('backup persiste após reiniciar e não ignora arquivo corrompido',async contexto=>{
 const fs=await import('node:fs');const os=await import('node:os');const path=await import('node:path');
 const pasta=fs.mkdtempSync(path.join(os.tmpdir(),'bot-backup-'));
 contexto.after(()=>{verificar.equal(path.dirname(path.resolve(pasta)),path.resolve(os.tmpdir()));verificar.ok(path.basename(pasta).startsWith('bot-backup-'));fs.rmSync(pasta,{recursive:true});});
 const caminho=path.join(pasta,'dados.json');const dados=criarDadosBackup({caminho});const c=cenario();dados.salvar(copiarCanal(c.canal));verificar.equal(criarDadosBackup({caminho}).obter('10').permissoes[0].deny,'1024');fs.writeFileSync(caminho,'inválido');verificar.throws(()=>criarDadosBackup({caminho}),/Falha ao carregar/);
});
testar('backupgeral guarda a categoria e seus canais, sem incluir outra categoria ou canais inacessíveis',async()=>{
 const c=cenario();const id='123456789012345678';const categoria={...c.canal,id,type:ChannelType.GuildCategory,parentId:null,permissionsFor:()=>({has:()=>true})};
 c.canal.parentId=id;c.canal.permissionsFor=()=>({has:()=>true});c.canais.set(id,categoria);
 c.canais.set('11',{...c.canal,id:'11',type:ChannelType.GuildVoice});c.canais.set('12',{...c.canal,id:'12',parentId:'outra'});c.canais.set('13',{...c.canal,id:'13',permissionsFor:()=>({has:()=>false})});c.canais.set('14',{...c.canal,id:'14',type:ChannelType.GuildForum});
 c.evento.commandName='backupgeral';c.opcoes.categoria_id=id;const capturados=[];const backup=criarBackup({dados:c.dados,configuracao:{idServidor:'s'},registrarErro:()=>{},mensagens:{ocupado:()=>false,capturar:async canal=>capturados.push(canal.id)}});
 await backup.aoInteragir(c.evento);await Promise.resolve();verificar.deepEqual(c.dados.listar().map(r=>r.id).sort(),['10','11',id].sort());verificar.deepEqual(capturados,['10','11']);verificar.match(c.respostas.at(-1).content,/ativado por <@autor>, com 2 canais\.[^]*Ficaram de fora:\n<#13>[^\n]*\n<#14>[^\n]*$/);
});
testar('backupgeral recusa ID inválido, canal comum e usuário sem administrador',async()=>{
 for(const tipo of ['invalido','texto','admin']){const c=cenario();const id='123456789012345678';c.evento.commandName='backupgeral';c.opcoes.categoria_id=tipo==='invalido'?'abc':id;c.canais.set(id,{...c.canal,id,type:tipo==='texto'?ChannelType.GuildText:ChannelType.GuildCategory});if(tipo==='admin')c.semAdmin();await c.backup.aoInteragir(c.evento);verificar.equal(c.dados.listar().length,0);}
});

testar('recuperação segue várias substituições da categoria',async()=>{
 const c=cenario();const base={...copiarCanal(c.canal),tipo:ChannelType.GuildCategory,categoria:null};
 c.dados.salvar({...base,id:'1',restauradoId:'2'});c.dados.salvar({...base,id:'2',restauradoId:'3'});c.dados.salvar({...base,id:'3'});
 c.dados.salvar({...copiarCanal(c.canal),categoria:'1'});c.canais.clear();c.canais.set('3',{...c.canal,id:'3',type:ChannelType.GuildCategory});
 c.evento.commandName='recuperar';c.opcoes.id='10';await c.backup.aoInteragir(c.evento);
 verificar.equal(c.criados.length,1);verificar.equal(c.criados[0].parent,'3');
});

testar('cadeia de categorias cíclica ou de outro servidor não permite recuperação',async()=>{
 for(const outroServidor of [false,true]){
  const c=cenario();const base={...copiarCanal(c.canal),tipo:ChannelType.GuildCategory,categoria:null};
  c.dados.salvar({...base,id:'1',restauradoId:'2',idServidor:outroServidor?'outro':'s'});c.dados.salvar({...base,id:'2',restauradoId:'1'});
  c.dados.salvar({...copiarCanal(c.canal),categoria:'1'});c.canais.clear();
  if(outroServidor)c.canais.set('2',{...c.canal,id:'2',type:ChannelType.GuildCategory});
  c.evento.commandName='recuperar';c.opcoes.id='10';await c.backup.aoInteragir(c.evento);
  verificar.equal(c.criados.length,0);verificar.match(c.respostas.at(-1).content,/Recupere primeiro a categoria/);
 }
});
