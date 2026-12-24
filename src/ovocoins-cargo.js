import { randomBytes } from 'node:crypto';
import { PermissionFlagsBits } from 'discord.js';
import { contaOvocoins, PRECO_CARGO } from './ovocoins-dados.js';
import { nomeCoin } from './ovocoins-nome.js';

export function criarLojaCargos({ dados }) {
  const emAndamento = new Set();

  return async function comprarCargo(interacao) {
    const id = interacao.user.id;
    const responder = content => interacao.editReply({ content, allowedMentions: { parse: [] } });
    if (emAndamento.has(id)) { await responder('Sua compra já está sendo processada.'); return; }
    emAndamento.add(id);
    try {
      const servidor = interacao.guild;
      const cancelar = interacao.options.getBoolean('cancelar') === true;
      let conta = dados.conta(id);
      if (cancelar && !conta.compra) { await responder('Você não tem uma compra pendente para cancelar.'); return; }
      if (conta.idCargo) {
        await responder(`Você já comprou seu cargo personalizado: <@&${conta.idCargo}>. Se ele foi removido, procure a moderação.`);
        return;
      }
      let nome = interacao.options.getString('nome')?.trim();
      const corTexto = interacao.options.getString('cor')?.trim();
      if (!conta.compra && (!nome || !/^#?[a-f0-9]{6}$/i.test(corTexto ?? '') || nome.length > 100 || /[\r\n\x00-\x1f]/.test(nome))) {
        await responder(`O cargo custa **${PRECO_CARGO} ${nomeCoin()}**. Use /cargo nome:Seu nome cor:#E1306C. A cor deve ter 6 dígitos hexadecimais.`);
        return;
      }
      if (!conta.compra && conta.saldo < PRECO_CARGO) {
        await responder(`Você tem **${conta.saldo} ${nomeCoin()}**. Faltam **${PRECO_CARGO - conta.saldo}** para o cargo.`);
        return;
      }
      const cargos = await servidor.roles.fetch();
      const bot = await servidor.members.fetchMe({ force: true });
      if (!bot.permissions.has(PermissionFlagsBits.ManageRoles) || bot.roles.highest.position <= 1) {
        await responder('O bot precisa de Gerenciar Cargos e de um cargo acima da última posição para entregar a compra.');
        return;
      }
      const membro = await servidor.members.fetch({ user: id, force: true });
      if (!conta.compra) {
        if (cargos.size >= 250) { await responder('O servidor atingiu o limite de cargos. Procure a moderação.'); return; }
        dados.alterar(estado => {
          const atual = contaOvocoins(estado, id);
          if (atual.saldo < PRECO_CARGO || atual.compra || atual.idCargo) throw new Error('Conta mudou durante a compra');
          atual.saldo -= PRECO_CARGO;
          atual.compra = { preco: PRECO_CARGO, nome, cor: parseInt(corTexto.replace(/^#/, ''), 16),
            marcador: `ovo-${randomBytes(12).toString('hex')}`, idCargo: null };
        });
        conta = dados.conta(id);
      }
      const compra = conta.compra;
      // O nome temporário permite recuperar um cargo criado antes de uma queda do processo.
      const encontrados = compra.idCargo ? [cargos.get(compra.idCargo)].filter(Boolean)
        : [...cargos.values()].filter(cargo => cargo.name === compra.marcador);
      if (encontrados.length > 1) throw new Error('Mais de um cargo corresponde à compra pendente');
      let cargo = encontrados[0];
      if (cargo && (cargo.managed || !cargo.editable || cargo.permissions.bitfield !== 0n)) {
        await responder('O cargo da compra foi alterado pela moderação. Peça à equipe para revisar antes de continuar.');
        return;
      }
      if (cancelar) {
        if (cargo) await cargo.delete(`Cancelamento de compra com ${nomeCoin()} por ${id}`);
        dados.alterar(estado => {
          const atual = contaOvocoins(estado, id);
          atual.saldo += atual.compra.preco;
          atual.compra = null;
        });
        await responder(`Compra cancelada. **${PRECO_CARGO} ${nomeCoin()}** de volta ao seu saldo.`);
        return;
      }
      if (!cargo) {
        if (compra.idCargo) {
          await responder('O cargo da compra foi excluído. Use /cargo cancelar:true para recuperar suas moedas.');
          return;
        }
        cargo = await servidor.roles.create({ name: compra.marcador, permissions: 0n, hoist: false,
          mentionable: false, colors: { primaryColor: compra.cor }, reason: `Compra de cargo com ${nomeCoin()} por ${id}` });
        dados.alterar(estado => { contaOvocoins(estado, id).compra.idCargo = cargo.id; });
      } else if (!compra.idCargo) dados.alterar(estado => { contaOvocoins(estado, id).compra.idCargo = cargo.id; });
      await cargo.edit({ name: compra.nome, colors: { primaryColor: compra.cor }, permissions: 0n,
        hoist: false, mentionable: false, reason: `Personalização do cargo comprado por ${id}` });
      await membro.roles.add(cargo.id, `Compra por ${PRECO_CARGO} ${nomeCoin()}`);
      dados.alterar(estado => {
        const atual = contaOvocoins(estado, id);
        atual.idCargo = cargo.id;
        atual.compra = null;
      });
      await responder(`Seu cargo <@&${cargo.id}> foi entregue por **${PRECO_CARGO} ${nomeCoin()}**!`);
    } finally { emAndamento.delete(id); }
  };
}
