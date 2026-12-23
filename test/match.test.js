import testar from 'node:test';
import verificar from 'node:assert/strict';
import sharp from 'sharp';
import {calcularMatch,criarImagemMatch,criarManipuladorMatch,criarComandoMatch} from '../src/match.js';
testar('match é simétrico e estável no mesmo dia de São Paulo',()=>{const a=new Date('2026-12-07T12:00:00Z');verificar.equal(calcularMatch('s','a','b',a),calcularMatch('s','b','a',a));for(let i=0;i<200;i++){const n=calcularMatch('s','a',String(i),a);verificar.ok(n>=0&&n<=100);}verificar.equal(criarComandoMatch().toJSON().options[0].required,true);});
testar('imagem PNG suporta nomes com XML, avatares ausentes e extremos do medidor',async()=>{for(const porcentagem of [0,60,100]){const imagem=await criarImagemMatch({nomePrimeiro:'A<&"',nomeSegundo:'B',porcentagem});const meta=await sharp(imagem).metadata();verificar.equal(meta.format,'png');verificar.equal(meta.width,800);verificar.equal(meta.height,440);}});
testar('match publica imagem sem pings e bloqueia auto-match e bots',async()=>{for(const tipo of ['normal','mesmo','bot']){const respostas=[];const evento={guildId:'s',guild:{},user:{id:'a',username:'Ana'},commandName:'match',isChatInputCommand:()=>true,options:{getUser:()=>({id:tipo==='mesmo'?'a':'b',bot:tipo==='bot',username:'Bia'})},reply:async r=>respostas.push(r),deferReply:async()=>{evento.deferred=true;},editReply:async r=>respostas.push(r)};let geradas=0;await criarManipuladorMatch({configuracao:{idServidor:'s'},registrarErro:()=>{},obterAvatar:async()=>null,gerarImagem:async()=>{geradas++;return Buffer.from('imagem');}})(evento);verificar.equal(geradas,tipo==='normal'?1:0);if(tipo==='normal'){verificar.equal(respostas.at(-1).files.length,1);verificar.deepEqual(respostas[0].allowedMentions,{parse:[]});}}});
testar('match entrega resultado antes da imagem e preserva porcentagem se a geração travar',async()=>{
 const respostas=[];const evento={guildId:'s',guild:{},user:{id:'a',username:'Ana'},commandName:'match',isChatInputCommand:()=>true,options:{getUser:()=>({id:'b',username:'Bia'})},deferReply:async()=>{evento.deferred=true;},editReply:async r=>respostas.push(r)};
 await criarManipuladorMatch({configuracao:{idServidor:'s'},registrarErro:()=>{},obterAvatar:async()=>null,gerarImagem:()=>new Promise(()=>{}),prazoImagem:10})(evento);
 verificar.match(respostas[0].content,/Preparando a imagem/);
 verificar.match(respostas.at(-1).content,/não ficou disponível a tempo/);
 verificar.equal(respostas[0].content.match(/\*\*\d+%\*\*/)[0],respostas.at(-1).content.match(/\*\*\d+%\*\*/)[0]);
});

testar('par especial sempre recebe 1000% em ambas as ordens e em dias diferentes',async()=>{
 const ids=['530971580780511244','1338565354267607182'];
 for(const dia of ['2026-12-01','2027-01-01']){
  verificar.equal(calcularMatch('s',...ids,new Date(dia)),1000);
  verificar.equal(calcularMatch('s',...ids.toReversed(),new Date(dia)),1000);
  for(const id of ids)verificar.ok(calcularMatch('s',id,'outro',new Date(dia))<=100);
 }
 const imagem=await criarImagemMatch({nomePrimeiro:'A',nomeSegundo:'B',porcentagem:1000});
 const meta=await sharp(imagem).metadata();verificar.equal(meta.width,800);verificar.equal(meta.height,440);
 // A barra fica cheia, sem ultrapassar a moldura à direita.
 const borda=await sharp(imagem).extract({left:720,top:340,width:1,height:1}).removeAlpha().raw().toBuffer();
 verificar.ok(borda[0]<150);
 await verificar.rejects(criarImagemMatch({porcentagem:101}),/inválida/);
});
