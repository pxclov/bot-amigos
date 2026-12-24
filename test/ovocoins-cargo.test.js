import testar from 'node:test';
import verificar from 'node:assert/strict';
import { Collection, PermissionFlagsBits } from 'discord.js';
import { criarDadosOvocoins, contaOvocoins } from '../src/ovocoins-dados.js';
import { criarLojaCargos } from '../src/ovocoins-cargo.js';
import { criarComandosOvocoins, registrarComandosOvocoins } from '../src/ovocoins-comandos.js';

function cenario() {
  const dados = criarDadosOvocoins();
  dados.alterar(estado => { contaOvocoins(estado, 'a').saldo = 210; });
  const cargos = new Collection(), criacoes = [], atribuicoes = [], respostas = [];
  const bot = { permissions: { has: permissao => permissao === PermissionFlagsBits.ManageRoles }, roles: { highest: { position: 10 } } };
  const membro = { roles: { add: async id => atribuicoes.push(id) } };
  const servidor = { roles: { fetch: async () => cargos, create: async opcoes => {
    criacoes.push(opcoes);
    const cargo = { id: `cargo${criacoes.length}`, name: opcoes.name, permissions: { bitfield: opcoes.permissions }, editable: true, managed: false,
      edit: async novas => { cargo.name = novas.name; cargo.permissions.bitfield = novas.permissions; },
      delete: async () => cargos.delete(cargo.id),
    };
    cargos.set(cargo.id, cargo); return cargo;
  } }, members: { fetchMe: async () => bot, fetch: async () => membro } };
  const opcoes = { nome: 'Ovo dourado', cor: '#FFCC4D', cancelar: false };
  const interacao = { user: { id: 'a' }, guild: servidor,
    options: { getString: nome => opcoes[nome], getBoolean: nome => opcoes[nome] },
    editReply: async resposta => respostas.push(resposta),
  };
  return { dados, cargos, criacoes, atribuicoes, respostas, bot, membro, servidor, opcoes, interacao, comprar: criarLojaCargos({ dados }) };
}

testar('comandos de ovocoins registram saldo e cargo preservando os outros comandos', async () => {
  const registrados = [];
  await registrarComandosOvocoins({ guilds: { fetch: async () => ({ commands: { create: async comando => registrados.push(comando) } }) } }, { idServidor: 'servidor' });
  verificar.deepEqual(registrados.map(comando => comando.name), ['saldo', 'cargo']);
  verificar.deepEqual(registrados, criarComandosOvocoins().map(comando => comando.toJSON()));
  verificar.match(registrados[1].description, /200 ovocoins/);
});

testar('compra debita 200 uma única vez e cria cargo sem permissões nem promoção de hierarquia', async () => {
  const c = cenario(); await c.comprar(c.interacao);
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.equal(c.dados.conta('a').idCargo, 'cargo1');
  verificar.equal(c.dados.conta('a').compra, null);
  verificar.equal(c.criacoes[0].permissions, 0n);
  verificar.equal(c.criacoes[0].position, undefined);
  verificar.equal(c.criacoes[0].mentionable, false);
  verificar.equal(c.criacoes[0].hoist, false);
  verificar.equal(c.criacoes[0].colors.primaryColor, 0xffcc4d);
  verificar.equal(c.cargos.get('cargo1').name, 'Ovo dourado');
  verificar.deepEqual(c.atribuicoes, ['cargo1']);
  await c.comprar(c.interacao);
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.equal(c.criacoes.length, 1);
});

testar('saldo insuficiente, nome/cor inválidos e falta de permissão não debitam ou criam cargos', async () => {
  for (const tipo of ['saldo', 'nome', 'cor', 'permissao', 'posicao', 'nome-longo']) {
    const c = cenario();
    if (tipo === 'saldo') c.dados.alterar(estado => { estado.usuarios.a.saldo = 199; });
    if (tipo === 'nome') c.opcoes.nome = '  ';
    if (tipo === 'cor') c.opcoes.cor = '#GGHHII';
    if (tipo === 'nome-longo') c.opcoes.nome = 'a'.repeat(101);
    if (tipo === 'permissao') c.bot.permissions.has = () => false;
    if (tipo === 'posicao') c.bot.roles.highest.position = 1;
    const saldoAntes = c.dados.conta('a').saldo;
    await c.comprar(c.interacao);
    verificar.equal(c.dados.conta('a').saldo, saldoAntes);
    verificar.equal(c.criacoes.length, 0);
  }
});

testar('compra interrompida após criar cargo retoma sem criar outro nem cobrar novamente', async () => {
  const c = cenario();
  const adicionar = c.membro.roles.add;
  c.membro.roles.add = async () => { throw new Error('Sem acesso'); };
  await verificar.rejects(c.comprar(c.interacao), /Sem acesso/);
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.equal(c.dados.conta('a').compra.idCargo, 'cargo1');
  c.membro.roles.add = adicionar;
  c.opcoes.nome = null; c.opcoes.cor = null;
  await criarLojaCargos({ dados: c.dados })(c.interacao);
  verificar.equal(c.dados.conta('a').idCargo, 'cargo1');
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.equal(c.criacoes.length, 1);
});

testar('resposta de criação perdida recupera cargo pelo marcador persistido', async () => {
  const c = cenario(); const criar = c.servidor.roles.create;
  c.servidor.roles.create = async opcoes => { await criar(opcoes); throw new Error('Resposta perdida'); };
  await verificar.rejects(c.comprar(c.interacao), /Resposta perdida/);
  verificar.equal(c.dados.conta('a').compra.idCargo, null);
  c.servidor.roles.create = criar;
  await criarLojaCargos({ dados: c.dados })(c.interacao);
  verificar.equal(c.criacoes.length, 1);
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.equal(c.dados.conta('a').idCargo, 'cargo1');
});

testar('cancelar compra pendente exclui cargo e devolve a reserva uma única vez', async () => {
  const c = cenario();
  c.membro.roles.add = async () => { throw new Error('Falha de rede'); };
  await verificar.rejects(c.comprar(c.interacao));
  c.opcoes.cancelar = true;
  await c.comprar(c.interacao); await c.comprar(c.interacao);
  verificar.equal(c.cargos.size, 0);
  verificar.equal(c.dados.conta('a').saldo, 210);
  verificar.equal(c.dados.conta('a').compra, null);
});

testar('cancelamento não devolve moedas antes de remover o cargo e recusa reembolso de compra concluída', async () => {
  const c = cenario();
  c.membro.roles.add = async () => { throw new Error('Falha'); };
  await verificar.rejects(c.comprar(c.interacao));
  c.cargos.get('cargo1').delete = async () => { throw new Error('Sem permissão'); };
  c.opcoes.cancelar = true;
  await verificar.rejects(c.comprar(c.interacao));
  verificar.equal(c.dados.conta('a').saldo, 10);
  verificar.ok(c.dados.conta('a').compra);
  const concluido = cenario(); await concluido.comprar(concluido.interacao);
  concluido.opcoes.cancelar = true; await concluido.comprar(concluido.interacao);
  verificar.equal(concluido.dados.conta('a').saldo, 10);
  verificar.equal(concluido.cargos.size, 1);
});

testar('cargo pendente alterado pela staff não é atribuído, editado ou apagado automaticamente', async () => {
  const c = cenario();
  c.membro.roles.add = async () => { throw new Error('Falha'); };
  await verificar.rejects(c.comprar(c.interacao));
  c.cargos.get('cargo1').permissions.bitfield = PermissionFlagsBits.Administrator;
  for (const cancelar of [false, true]) {
    c.opcoes.cancelar = cancelar;
    await c.comprar(c.interacao);
    verificar.match(c.respostas.at(-1).content, /moderação/);
    verificar.equal(c.cargos.get('cargo1').permissions.bitfield, PermissionFlagsBits.Administrator);
  }
});

testar('compras simultâneas e falha de confirmação não criam cargo ou débito duplicados', async () => {
  const c = cenario();
  await Promise.all([c.comprar(c.interacao), c.comprar(c.interacao)]);
  verificar.equal(c.criacoes.length, 1); verificar.equal(c.dados.conta('a').saldo, 10);
  const outra = cenario();
  outra.interacao.editReply = async () => { throw new Error('Resposta perdida'); };
  await verificar.rejects(outra.comprar(outra.interacao));
  verificar.equal(outra.dados.conta('a').idCargo, 'cargo1');
  verificar.equal(outra.dados.conta('a').saldo, 10);
});
