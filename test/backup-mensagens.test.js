import testar from 'node:test';
import verificar from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {Collection,ChannelType} from 'discord.js';
import {criarDadosBackup} from '../src/backup.js';
import {criarBackupMensagens,baixarArquivoBackup} from '../src/backup-mensagens.js';
async function cenario(contexto){
 const pasta=await mkdtemp(join(tmpdir(),'bot-arquivo-'));
 contexto.after(async()=>{verificar.equal(dirname(resolve(pasta)),resolve(tmpdir()));verificar.ok(basename(pasta).startsWith('bot-arquivo-'));await rm(pasta,{recursive:true,force:true});});
 const dados=criarDadosBackup();dados.salvar({id:'10',idServidor:'s',tipo:ChannelType.GuildText,nome:'chat',permissoes:[]});
 const erros=[];let downloads=0;
 const dependencias={pasta,dados,idServidor:'s',registrarErro:(...args)=>erros.push(args),baixar:async(url,caminho)=>{downloads++;await writeFile(caminho,'foto');}};
 const arquivo=criarBackupMensagens(dependencias);
 const mensagem={id:'100',guildId:'s',channelId:'10',createdTimestamp:1000,editedTimestamp:null,content:'olá @everyone',author:{id:'1',username:'ana'},client:{user:{id:'99'}},embeds:[],attachments:new Collection([['200',{id:'200',name:'foto.png',size:4,url:'https://cdn.discordapp.com/attachments/foto'}]])};
 const envios=[];const canal={id:'20',send:async dados=>{envios.push(dados);return {id:'500'};}};
 return {pasta,dados,erros,dependencias,arquivo,mensagem,canal,envios,downloads:()=>downloads};
}
testar('guarda texto e bytes, mantém após reiniciar e não baixa novamente anexos salvos',async contexto=>{
 const c=await cenario(contexto);await c.arquivo.guardar(c.mensagem);await c.arquivo.guardar(c.mensagem);
 verificar.equal(c.downloads(),1);verificar.equal(await readFile(join(c.pasta,'10','200.bin'),'utf8'),'foto');
 const reiniciado=criarBackupMensagens(c.dependencias);verificar.deepEqual(await reiniciado.resumo('10'),{mensagens:1,arquivos:1,falhas:0,capturando:false});
 await reiniciado.restaurar('10',c.canal);verificar.equal(c.envios.length,2);verificar.match(c.envios[0].content,/ana \(1\)/);verificar.match(c.envios[0].content,/olá @everyone/);verificar.deepEqual(c.envios[0].allowedMentions,{parse:[]});verificar.equal(c.envios[1].files[0].name,'foto.png');
 await reiniciado.restaurar('10',c.canal);verificar.equal(c.envios.length,2);verificar.equal((await reiniciado.resumo('20')).mensagens,1);
});
testar('não guarda canais não selecionados nem outro servidor; histórico velho não sobrescreve edição nova',async contexto=>{
 const c=await cenario(contexto);await c.arquivo.guardar({...c.mensagem,channelId:'11'});await c.arquivo.guardar({...c.mensagem,guildId:'outro'});verificar.equal(c.downloads(),0);
 await c.arquivo.guardar({...c.mensagem,content:'editado',editedTimestamp:2000});await c.arquivo.guardar(c.mensagem);
 verificar.equal(JSON.parse(await readFile(join(c.pasta,'10','100.json'),'utf8')).texto,'editado');
});
testar('falha no anexo preserva texto e aparece no resumo; arquivo grande é mantido localmente',async contexto=>{
 const c=await cenario(contexto);const arquivo=criarBackupMensagens({...c.dependencias,baixar:async()=>{throw new Error('rede');}});await arquivo.guardar(c.mensagem);verificar.equal((await arquivo.resumo('10')).falhas,1);
 await c.arquivo.guardar(c.mensagem);await c.arquivo.restaurar('10',c.canal,1);verificar.match(c.envios[1].content,/acima do limite/);verificar.equal(await readFile(join(c.pasta,'10','200.bin'),'utf8'),'foto');
});
testar('histórico é paginado e republicado cronologicamente',async contexto=>{
 const c=await cenario(contexto);const chamadas=[];const canal={id:'10',messages:{fetch:async opcoes=>{chamadas.push(opcoes);return chamadas.length===1?new Collection([['101',{...c.mensagem,id:'101',createdTimestamp:2000,attachments:new Collection()}],['100',c.mensagem]]):new Collection();}}};
 await c.arquivo.capturar(canal);verificar.equal(chamadas[1].before,'100');await c.arquivo.restaurar('10',c.canal);verificar.match(c.envios[0].content,/1970-01-01T00:00:01/);verificar.match(c.envios.at(-1).content,/1970-01-01T00:00:02/);
});
testar('timeout de envio deixa checkpoint incerto para não duplicar após reinício',async contexto=>{
 const c=await cenario(contexto);await c.arquivo.guardar(c.mensagem);let chamadas=0;c.canal.send=async()=>{chamadas++;throw new Error('timeout');};await verificar.rejects(c.arquivo.restaurar('10',c.canal));await verificar.rejects(criarBackupMensagens(c.dependencias).restaurar('10',c.canal),/incerto/);verificar.equal(chamadas,1);
});
testar('desativar remove os arquivos e rejeita caminhos fora da pasta',async contexto=>{
 const c=await cenario(contexto);await c.arquivo.guardar(c.mensagem);c.dados.remover('10');await c.arquivo.remover('10');await verificar.rejects(stat(join(c.pasta,'10')));await verificar.rejects(c.arquivo.remover('../fora'),/inválido/);
});
testar('download recusa origens externas e protocolos locais antes de acessar a rede',async()=>{
 for(const url of ['file:///etc/passwd','https://example.com/a','http://cdn.discordapp.com/a'])await verificar.rejects(baixarArquivoBackup(url,'arquivo',10),/Origem/);
});
testar('download salva bytes completos por streaming e descarta arquivo incompleto',async contexto=>{
 const c=await cenario(contexto);contexto.mock.method(globalThis,'fetch',async()=>new Response('foto'));
 const destino=join(c.pasta,'arquivo.bin');await baixarArquivoBackup('https://cdn.discordapp.com/attachments/teste',destino,4);verificar.equal(await readFile(destino,'utf8'),'foto');
 const incompleto=join(c.pasta,'incompleto.bin');await verificar.rejects(baixarArquivoBackup('https://cdn.discordapp.com/attachments/teste',incompleto,20),/esperado=20 bytes; recebido=4 bytes; HTTP=200/);await verificar.rejects(stat(incompleto));await verificar.rejects(stat(incompleto+'.tmp'));
});

testar('recuperação aguarda anexos em andamento e mensagens aceitas na fila',async contexto=>{
 const c=await cenario(contexto);let liberar,iniciou;
 const inicio=new Promise(r=>iniciou=r),espera=new Promise(r=>liberar=r);
 const arquivo=criarBackupMensagens({...c.dependencias,baixar:async(url,destino)=>{iniciou();await espera;await writeFile(destino,'foto');}});
 const primeira=arquivo.guardar(c.mensagem);await inicio;
 const edicao=arquivo.guardar({...c.mensagem,content:'edição na fila',editedTimestamp:2000});
 c.dados.salvar({...c.dados.obter('10'),restauradoId:'20'});
 const recuperacao=arquivo.restaurar('10',c.canal);
 liberar();await Promise.all([primeira,edicao,recuperacao]);
 verificar.equal((await arquivo.resumo('10')).falhas,0);
 verificar.equal((await arquivo.resumo('20')).arquivos,1);
 verificar.equal(c.envios.filter(e=>e.files).length,1);
 verificar.match(c.envios[0].content,/edição na fila/);
 verificar.equal(await readFile(c.envios[1].files[0].attachment,'utf8'),'foto');
});

testar('remoção durante download não recria arquivos nem mantém o backup',async contexto=>{
 const c=await cenario(contexto);let liberar,iniciou;
 const inicio=new Promise(r=>iniciou=r),espera=new Promise(r=>liberar=r);
 const arquivo=criarBackupMensagens({...c.dependencias,baixar:async(url,destino)=>{iniciou();await espera;await writeFile(destino,'foto');}});
 const gravacao=arquivo.guardar(c.mensagem);await inicio;c.dados.remover('10');
 const remocao=arquivo.remover('10');liberar();await Promise.all([gravacao,remocao]);
 await verificar.rejects(stat(join(c.pasta,'10')), {code:'ENOENT'});
});

testar('edição fora do cache passa pelo cliente e atualiza o backup',async contexto=>{
 const {criarCliente}=await import('../src/cliente.js');
 const cliente=criarCliente();contexto.after(()=>cliente.destroy());
 const c=await cenario(contexto);await c.arquivo.guardar(c.mensagem);
 const servidor=cliente.guilds._add({id:'123456789012345678',name:'teste',unavailable:false});
 const canal=cliente.channels._add({id:'10',guild_id:servidor.id,type:ChannelType.GuildText,name:'chat'},servidor);
 verificar.equal(canal.messages.cache.has('100'),false);
 const {updated}=cliente.actions.MessageUpdate.handle({id:'100',channel_id:'10',guild_id:servidor.id,content:'editado'});
 verificar.ok(updated);verificar.equal(updated.partial,true);
 updated.fetch=async()=>({...c.mensagem,content:'editado',editedTimestamp:2000});
 const arquivo=criarBackupMensagens({...c.dependencias,idServidor:servidor.id});
 c.dados.salvar({...c.dados.obter('10'),idServidor:servidor.id});
 await arquivo.guardar(updated);
 verificar.equal(JSON.parse(await readFile(join(c.pasta,'10','100.json'),'utf8')).texto,'editado');
});
