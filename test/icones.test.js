import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, EmbedBuilder } from 'discord.js';
import sharp from 'sharp';
import { prepararIconesBot, mensagemComIcone, logComIcone } from '../src/icones.js';

testar('ícones reutilizam emojis existentes, toleram falhas e preservam conteúdo e limites', async () => {
 const existentes = new Collection([['1', {id:'1',name:'amigos_entrada_v1'}]]);
 const criados=[],erros=[];
 const cliente={application:{emojis:{fetch:async()=>existentes,create:async dados=>{
  criados.push(dados);if(dados.name==='amigos_aviso_v1')throw new Error('limite');
  const imagem=await sharp(dados.attachment).metadata();verificar.equal(imagem.width,128);verificar.equal(imagem.hasAlpha,true);
  return {id:String(criados.length+1),name:dados.name};
 }}}};
 await prepararIconesBot(cliente,(...erro)=>erros.push(erro));
 verificar.equal(criados.length,10);verificar.equal(erros.length,1);
 verificar.match(mensagemComIcone('Backup ativado','backup'),/^<:amigos_backup_v1:/);
 verificar.equal(mensagemComIcone('Falha','aviso'),'⚠️ Falha');
 const texto='x'.repeat(2000);verificar.equal(mensagemComIcone(texto,'backup'),texto);
 const dados={title:'Membro entrou no servidor',color:123,fields:[{name:'Membro',value:'teste'}]};
 const log=logComIcone(dados,'entrada');
 verificar.equal(log.author.name,dados.title);verificar.match(log.author.icon_url,/\/1.png$/);
 verificar.deepEqual(log.fields,dados.fields);verificar.equal(dados.title,'Membro entrou no servidor');
 verificar.doesNotThrow(()=>new EmbedBuilder(log).toJSON());
 verificar.match(logComIcone({title:'Bot offline'},'status').author.icon_url,/\.png$/);
 await prepararIconesBot(cliente,(...erro)=>erros.push(erro));verificar.equal(criados.filter(c=>c.name==='amigos_entrada_v1').length,0);
 await prepararIconesBot({application:{emojis:{fetch:async()=>{throw new Error('offline');}}}},()=>{});
 verificar.equal(mensagemComIcone('Backup','backup'),'☁️ Backup');
 verificar.match(logComIcone(dados,'entrada').title,/^📥 /);
});
