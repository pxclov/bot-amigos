import testar from 'node:test';
import verificar from 'node:assert/strict';
import {ChannelType,MessageFlags} from 'discord.js';
import {criarManipuladorFalar,ID_CRIADOR,criarComandoFalar} from '../src/falar.js';
function cenario(){
 const envios=[],respostas=[];
 const canal={id:'canal',guildId:'servidor',type:ChannelType.GuildText,permissionsFor:()=>({has:()=>true}),send:async dados=>{envios.push(dados);return {id:'mensagem'};}};
 const evento={id:'123456789012345678',user:{id:ID_CRIADOR},guildId:'servidor',guild:{channels:{fetch:async()=>canal},members:{fetchMe:async()=>({})}},commandName:'falar',isChatInputCommand:()=>true,options:{getString:()=> 'Olá @everyone',getChannel:()=>({id:'canal'})},reply:async dados=>respostas.push(dados),deferReply:async dados=>{evento.deferred=true;respostas.push(dados);},editReply:async dados=>respostas.push(dados)};
 return {envios,respostas,canal,evento,executar:criarManipuladorFalar({configuracao:{idServidor:'servidor'},registrarErro:()=>{}})};
}
testar('falar só permite o ID do criador, mesmo se outro usuário for administrador',async()=>{const c=cenario();c.evento.user.id='outro';c.evento.memberPermissions={has:()=>true};await c.executar(c.evento);verificar.equal(c.envios.length,0);verificar.equal(c.respostas[0].flags,MessageFlags.Ephemeral);});
testar('falar aceita a segunda conta autorizada',async()=>{const c=cenario();c.evento.user.id='682723079079854124';await c.executar(c.evento);verificar.equal(c.envios.length,1);});
testar('falar envia texto como bot sem pings e confirma o envio',async()=>{const c=cenario();await c.executar(c.evento);verificar.equal(c.envios[0].content,'Olá @everyone');verificar.deepEqual(c.envios[0].allowedMentions,{parse:[]});verificar.equal(c.respostas[0].flags,MessageFlags.Ephemeral);verificar.match(c.respostas.at(-1).content,/Mensagem enviada/);verificar.equal(criarComandoFalar().toJSON().options[1].max_length,2000);});
testar('falar recusa DM, outro servidor, destino inválido, texto vazio e falta de permissão',async()=>{for(const tipo of ['dm','servidor','destino','vazio','permissao']){const c=cenario();if(tipo==='dm')c.evento.guild=null;if(tipo==='servidor')c.evento.guildId='outro';if(tipo==='destino')c.canal.guildId='outro';if(tipo==='vazio')c.evento.options.getString=()=> ' ';if(tipo==='permissao')c.canal.permissionsFor=()=>({has:()=>false});await c.executar(c.evento);verificar.equal(c.envios.length,0);}});
testar('falha na confirmação não reenvia a mensagem',async()=>{const c=cenario();let tentativas=0;c.evento.editReply=async dados=>{if(++tentativas===1)throw new Error('rede');c.respostas.push(dados);};await c.executar(c.evento);verificar.equal(c.envios.length,1);verificar.match(c.respostas.at(-1).content,/^Mensagem enviada em <#canal>\.$/);});
