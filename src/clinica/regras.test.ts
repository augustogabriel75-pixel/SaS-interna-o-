import { describe, expect, it } from 'vitest';
import {
  cancelarVenda, caixaEsperado, clientesSumidos, comissoes, comQuitacao, demonstrativo, documentoValido, finalizarVenda, idadeTexto, lancarNoTicket, lotesVencendo, numero, parcelar, problemasVenda, quitada,
  rankingItens, retornos, saldos, saldosPorLote, somaDias, somaMeses, sugestaoCompra, totalLiquidoItem, totalVenda, type FontesVisita,
  bloqueioDe, clientesQueMaisGastaram, grupoItem, porExtenso, ticketMedio,
} from './regras';
import type { Cliente, Colecoes, ItemVenda, Movimento, Operacao, Pet, Preventivo, Produto, Venda } from './tipos';

const AGORA = '2026-12-23T15:00:00.000Z';
const HOJE = '2026-12-23';
const prod = (p: Partial<Produto>): Produto => ({ id: 'p', tipo: 'produto', nome: 'P', categoria: '', unidade: 'UN', custo: 0, preco: 0, controlaEstoque: true, estoqueMinimo: 0, fiscal: {}, ativo: true, criadoEm: AGORA, ...p });
const item = (i: Partial<ItemVenda>): ItemVenda => ({ id: 'i', produtoId: 'p', tipo: 'produto', nome: 'P', unidade: 'UN', qtd: 1, preco: 10, desconto: 0, custo: 4, ...i });
const venda = (v: Partial<Venda>): Venda => ({ id: 'v', clienteId: 'c', clienteNome: 'Ana', petId: 'a', data: AGORA, status: 'finalizada', itens: [item({})], desconto: 0, pagamentos: [], atendente: 'x', criadoEm: AGORA, ...v });
const cli = (c: Partial<Cliente>): Cliente => ({ id: 'c', nome: 'Ana', telefone: '', criadoEm: '2020-01-01T12:00:00Z', ...c });
const pet = (p: Partial<Pet>): Pet => ({ id: 'a', clienteId: 'c', nome: 'Rex', especie: 'canina', raca: '', sexo: 'macho', castrado: false, pesos: [], criadoEm: AGORA, ...p });
const prev = (p: Partial<Preventivo>): Preventivo => ({ id: 'x', clienteId: 'c', petId: 'a', tipo: 'antiparasitario', grupo: 'Antipulgas e carrapatos', nome: 'NexGard', data: '2026-11-20', proximaEm: '2026-12-20', ...p });
const mov = (m: Partial<Movimento>): Movimento => ({ id: 'm', produtoId: 'p', tipo: 'entrada', data: AGORA, qtd: 1, por: '', ...m });
const de = <C extends Operacao['colecao']>(ops: Operacao[], c: C) => ops.filter((o) => o.colecao === c).map((o) => o.dados as Colecoes[C]);
const vazio: FontesVisita = { vendas: [], atendimentos: [], agendamentos: [], preventivos: [], internacoes: [] };

describe('datas e texto', () => {
  it('soma meses respeitando o fim do mês e a virada do ano', () => {
    expect(somaMeses('2027-01-31', 1)).toBe('2027-02-28');
    expect(somaMeses('2026-12-23', 1)).toBe('2027-01-23');
    expect(somaDias('2026-12-23', 30)).toBe('2027-01-22');
  });
  it('lê números no formato brasileiro', () => {
    expect([numero('1.234,56'), numero('R$ 12,5'), numero('12.5'), numero('1.500'), numero(''), numero('-3,2')]).toEqual([1234.56, 12.5, 12.5, 1500, 0, -3.2]);
  });
  it('valida CPF e CNPJ', () => {
    expect([documentoValido('529.982.247-25'), documentoValido('111.111.111-11'), documentoValido('11.222.333/0001-81'), documentoValido('11.222.333/0001-82')]).toEqual([true, false, true, false]);
  });
  it('calcula idade', () => {
    expect(idadeTexto('2024-10-23', HOJE)).toBe('2 anos e 2 meses');
    expect(idadeTexto('2026-12-01', HOJE)).toBe('22 dia(s)');
  });
});

describe('ticket', () => {
  const dono = { id: 'c', nome: 'Ana' };
  it('junta no ticket pendente do mesmo animal e não mexe em orçamento, venda fechada ou conta de internação', () => {
    const outros = [venda({ id: 'orc', status: 'orcamento' }), venda({ id: 'fim' }), venda({ id: 'int', status: 'aberta', internacaoId: 'p1' }), venda({ id: 'b', status: 'aberta', petId: 'b' })];
    const novo = lancarNoTicket(outros, dono, 'a', [item({ id: 'n' })], 'Vet', AGORA);
    expect([novo.status, novo.petId, novo.itens.length, outros.some((v) => v.id === novo.id)]).toEqual(['aberta', 'a', 1, false]);
    const junto = lancarNoTicket([...outros, venda({ id: 'ab', status: 'aberta', desconto: 5 })], dono, 'a', [item({ id: 'n' })], 'Vet', AGORA);
    expect([junto.id, junto.itens.map((i) => i.id), junto.desconto]).toEqual(['ab', ['i', 'n'], 5]);
  });
  it('vacina já registrada na ficha baixa o estoque sem criar outro aviso', () => {
    const p = new Map([['p', prod({ recorrenciaDias: 365 })]]);
    const ops = finalizarVenda(venda({ itens: [item({ origem: 'prev:x' })] }), p, [mov({ qtd: 3 })], AGORA, 'eu');
    expect([de(ops, 'movimentos').length, de(ops, 'preventivos').length]).toEqual([1, 0]);
  });
});

describe('venda', () => {
  it('parcelas fecham exatamente o total', () => {
    const p = parcelar(100, 3, HOJE, 'crediario');
    expect(p.map((x) => x.valor)).toEqual([33.33, 33.33, 33.34]);
    expect(p[2].vencimento).toBe('2027-02-23');
    expect(parcelar(0.3, 3, HOJE, 'boleto').map((x) => x.valor)).toEqual([0.1, 0.1, 0.1]);
  });
  it('só fica quitada com tudo recebido', () => {
    const v = venda({ pagamentos: [{ id: '1', forma: 'pix', valor: 4, recebido: true, recebidoEm: AGORA }, { id: '2', forma: 'crediario', valor: 6, recebido: false }] });
    expect(quitada(v)).toBe(false);
    v.pagamentos[1] = { ...v.pagamentos[1], recebido: true, recebidoEm: '2027-01-10T12:00:00Z' };
    expect(quitada(v)).toBe(true);
    expect(comQuitacao(v).quitadaEm).toBe('2027-01-10T12:00:00Z');
  });
  it('barra pagamento diferente do total, desconto maior que o valor e fiado sem cliente', () => {
    expect(problemasVenda(venda({}))).toMatch(/pagamentos somam/);
    expect(problemasVenda(venda({ desconto: 11 }))).toMatch(/desconto/);
    expect(problemasVenda(venda({ clienteId: undefined, pagamentos: [{ id: '1', forma: 'crediario', valor: 10, recebido: false }] }))).toMatch(/identifique/);
    expect(problemasVenda(venda({ pagamentos: [{ id: '1', forma: 'pix', valor: 10, recebido: true }] }))).toBeNull();
  });
  it('baixa primeiro o lote que vence antes e ignora lote já zerado', () => {
    const movs = [mov({ id: '1', qtd: 5, lote: 'B', validade: '2027-06-01' }), mov({ id: '2', qtd: 2, lote: 'A', validade: '2027-01-01' }), mov({ id: '3', qtd: 1, lote: 'Z', validade: '2026-12-30' }), mov({ id: '4', qtd: -1, lote: 'Z' })];
    const ops = finalizarVenda(venda({ status: 'aberta', itens: [item({ qtd: 4 })] }), new Map([['p', prod({})]]), movs, AGORA, 'x');
    expect(de(ops, 'movimentos').map((m) => [m.lote, m.qtd])).toEqual([['A', -2], ['B', -2]]);
    expect(saldos([...movs, ...de(ops, 'movimentos')]).get('p')).toBe(3);
  });
  it('dois itens do mesmo produto não usam o mesmo saldo de lote duas vezes', () => {
    const ops = finalizarVenda(venda({ status: 'aberta', itens: [item({ id: '1', qtd: 2 }), item({ id: '2', qtd: 2 })] }), new Map([['p', prod({})]]), [mov({ qtd: 3, lote: 'A' })], AGORA, 'x');
    expect(de(ops, 'movimentos').map((m) => [m.lote, m.qtd])).toEqual([['A', -2], ['A', -1], [undefined, -1]]);
  });
  it('cria retorno pelo número de unidades e pacote de sessões', () => {
    const ps = new Map([['p', prod({ recorrenciaDias: 30, grupoRetorno: 'Antipulgas', tipoRetorno: 'antiparasitario' })], ['b', prod({ id: 'b', tipo: 'servico', controlaEstoque: false, sessoesPacote: 4 })]]);
    const ops = finalizarVenda(venda({ status: 'aberta', itens: [item({ qtd: 3 }), item({ id: 'j', produtoId: 'b', tipo: 'servico' })] }), ps, [], AGORA, 'x');
    expect(de(ops, 'preventivos')[0]).toMatchObject({ petId: 'a', grupo: 'Antipulgas', proximaEm: '2027-03-23' });
    expect(de(ops, 'pacotes')[0].sessoes).toBe(4);
  });
  it('cancelar devolve o estoque e cancela o retorno', () => {
    const ps = new Map([['p', prod({ recorrenciaDias: 30 })]]);
    const ops = finalizarVenda(venda({ status: 'aberta', itens: [item({ qtd: 2 })] }), ps, [mov({ qtd: 2, lote: 'A' })], AGORA, 'x');
    const movs = [mov({ qtd: 2, lote: 'A' }), ...de(ops, 'movimentos')];
    const c = cancelarVenda(de(ops, 'vendas')[0], movs, de(ops, 'preventivos'), [], AGORA, 'x', 'troca');
    expect(saldosPorLote([...movs, ...de(c, 'movimentos')]).get('p')![0]).toMatchObject({ lote: 'A', qtd: 2 });
    expect(de(c, 'preventivos')[0].cancelado).toBe(true);
  });
  it('distribui o desconto geral entre os itens', () => {
    const v = venda({ itens: [item({ id: '1', preco: 30 }), item({ id: '2', preco: 70 })], desconto: 10 });
    expect(totalVenda(v)).toBe(90);
    expect(v.itens.map((i) => totalLiquidoItem(v, i))).toEqual([27, 63]);
  });
});

describe('retornos', () => {
  const pets = new Map([['a', pet({})]]), clientes = new Map([['c', cli({})]]);
  it('lista o vencido e some quando compra outro do mesmo grupo', () => {
    expect(retornos([prev({})], pets, clientes, HOJE).map((r) => r.dias)).toEqual([-3]);
    const novo = prev({ id: 'y', nome: 'Bravecto', grupo: 'antipulgas e carrapatos ', data: '2026-12-22', proximaEm: '2027-03-22' });
    expect(retornos([prev({}), novo], pets, clientes, HOJE).map((r) => [r.prev.nome, r.dias])).toEqual([['Bravecto', 89]]);
  });
  it('venda cancelada volta o aviso anterior; óbito e dispensa tiram da lista', () => {
    const novo = prev({ id: 'y', data: '2026-12-22', proximaEm: '2027-03-22', cancelado: true });
    expect(retornos([prev({}), novo], pets, clientes, HOJE)).toHaveLength(1);
    expect(retornos([prev({ dispensado: true })], pets, clientes, HOJE)).toHaveLength(0);
    expect(retornos([prev({})], new Map([['a', pet({ obitoEm: '2026-12-01' })]]), clientes, HOJE)).toHaveLength(0);
  });
});

describe('clientes sumidos', () => {
  it('usa a visita mais recente de qualquer origem', () => {
    const cs = [cli({ id: '1' }), cli({ id: '2' }), cli({ id: '3', ultimaVisitaAntiga: '2026-01-10' }), cli({ id: '4', criadoEm: AGORA })];
    const f = { ...vazio, vendas: [venda({ clienteId: '1', data: '2026-12-01T12:00:00Z' }), venda({ clienteId: '2', data: '2025-12-01T12:00:00Z' }), venda({ clienteId: '3', status: 'cancelada' })] };
    expect(clientesSumidos(cs, [], f, 180, HOJE).map((s) => [s.cliente.id, s.gasto])).toEqual([['2', 10], ['3', 0]]);
  });
  it('não cobra quem tem horário marcado, está internado ou perdeu o pet', () => {
    const ag = { id: 'g', clienteId: '1', tipo: 'consulta' as const, inicio: '2026-12-30T12:00:00Z', duracaoMin: 30, status: 'agendado' as const, criadoEm: AGORA };
    const cs = ['1', '2', '3', '4'].map((id) => cli({ id }));
    const f = { ...vazio, agendamentos: [ag], internacoes: [{ clienteId: '2', dataEntrada: '2025-01-01', status: 'internado' }] };
    expect(clientesSumidos(cs, [pet({ clienteId: '3', obitoEm: '2025-01-01' })], f, 180, HOJE).map((s) => s.cliente.id)).toEqual(['4']);
  });
});

describe('estoque', () => {
  it('avisa lotes vencidos e a vencer só com saldo', () => {
    const l = lotesVencendo([mov({ id: '1', lote: 'A', validade: '2026-12-20', qtd: 1 }), mov({ id: '2', lote: 'B', validade: '2027-01-10', qtd: 1 }), mov({ id: '3', lote: 'B', qtd: -1 }), mov({ id: '4', lote: 'C', validade: '2028-01-01' })], HOJE, 60);
    expect(l.map((x) => [x.lote, x.dias])).toEqual([['A', -3]]);
  });
  it('sugere compra pelo consumo', () => {
    const s = sugestaoCompra([prod({ estoqueMinimo: 2 }), prod({ id: 'q' })], [mov({ data: '2026-09-01T12:00:00Z', qtd: 100 }), mov({ id: '2', tipo: 'venda', qtd: -90, data: '2026-12-01T12:00:00Z' })], HOJE);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ saldo: 10, porDia: 1, duraDias: 10, comprar: 22 });
  });
});

describe('financeiro', () => {
  const pg = (v: Partial<Venda['pagamentos'][0]>) => ({ id: '1', forma: 'dinheiro' as const, valor: 10, recebido: true, recebidoEm: AGORA, caixaId: 'cx', ...v });
  it('caixa: dinheiro + suprimento − sangria, sem contar pix nem venda cancelada', () => {
    const cx = { id: 'cx', abertoEm: AGORA, abertoPor: '', valorInicial: 100, movimentos: [{ id: '1', tipo: 'sangria' as const, valor: 30, motivo: '', data: AGORA, por: '' }] };
    expect(caixaEsperado(cx, [venda({ pagamentos: [pg({})] }), venda({ pagamentos: [pg({ forma: 'pix' })] }), venda({ status: 'cancelada', pagamentos: [pg({})] })])).toBe(80);
  });
  it('comissão sai quando a venda é quitada, sobre o valor com desconto', () => {
    const v = comQuitacao(venda({ itens: [item({ preco: 100, comissaoPct: 10, profissional: 'Dra. Ana' })], desconto: 20, pagamentos: [pg({ valor: 80, recebidoEm: '2027-01-05T12:00:00Z' })] }));
    expect(comissoes([v], '2026-12-01', '2026-12-31')).toEqual([]);
    expect(comissoes([v], '2027-01-01', '2027-01-31')[0]).toMatchObject({ profissional: 'Dra. Ana', base: 80, comissao: 8 });
  });
  it('demonstrativo não conta a mercadoria duas vezes', () => {
    const d = demonstrativo([venda({ pagamentos: [pg({ forma: 'credito', taxaPct: 3 })] })], [
      { id: '1', tipo: 'despesa', descricao: '', categoria: 'Aluguel', valor: 2, vencimento: HOJE },
      { id: '2', tipo: 'despesa', descricao: '', categoria: 'Fornecedores', valor: 500, vencimento: HOJE, compraId: 'c' },
    ], '2026-12-01', '2026-12-31');
    expect(d).toMatchObject({ receita: 10, cmv: 4, taxas: 0.3, totalDespesas: 2, resultado: 3.7 });
  });
  it('curva ABC', () => {
    const v = venda({ itens: [item({ produtoId: 'a', preco: 85 }), item({ produtoId: 'b', preco: 11 }), item({ produtoId: 'c', preco: 4 })] });
    expect(rankingItens([v], HOJE, HOJE).map((x) => x.classe)).toEqual(['A', 'B', 'C']);
  });
});

describe('grupos, ticket médio, bloqueios e recibo', () => {
  const venda = (id: string, data: string, total: number, clienteId?: string, status: Venda['status'] = 'finalizada') => ({ id, data, status, clienteId, clienteNome: clienteId ?? 'Consumidor', desconto: 0, pagamentos: [], itens: [{ id: `${id}-i`, produtoId: 'p', tipo: 'produto', nome: 'x', unidade: 'UN', qtd: 1, preco: total, desconto: 0, custo: 0 }], atendente: '', criadoEm: data }) as Venda;
  const vendas = [venda('1', '2026-12-01T12:00:00Z', 100, 'a'), venda('2', '2026-12-01T13:00:00Z', 50, 'b'), venda('3', '2026-11-10T12:00:00Z', 30, 'a'), venda('4', '2026-12-02T12:00:00Z', 999, 'b', 'aberta'), venda('5', '2026-12-03T12:00:00Z', 20)];
  it('separa clínica, pet shop e produto', () => {
    expect(grupoItem({ tipo: 'produto', categoria: 'Banho e tosa' })).toBe('produto');
    expect(grupoItem({ tipo: 'servico', categoria: 'Banho e tosa' })).toBe('petshop');
    expect(grupoItem({ tipo: 'servico', categoria: 'Estética' })).toBe('petshop');
    expect(grupoItem({ tipo: 'servico', categoria: 'Consultas' })).toBe('clinica');
  });
  it('soma só tickets fechados com cliente em quem mais gastou', () => {
    expect(clientesQueMaisGastaram(vendas, '2026-12-01', '2026-12-31').map((x) => [x.clienteId, x.tickets, x.total])).toEqual([['a', 1, 100], ['b', 1, 50]]);
  });
  it('calcula o ticket médio por dia e por mês', () => {
    expect(ticketMedio(vendas, '2026-11-01', '2026-12-31', 'mes')).toEqual([{ quando: '2026-12', tickets: 3, total: 170, medio: 56.67 }, { quando: '2026-11', tickets: 1, total: 30, medio: 30 }]);
    expect(ticketMedio(vendas, '2026-12-01', '2026-12-01', 'dia')[0].medio).toBe(75);
  });
  it('acha o bloqueio incluindo as pontas', () => {
    const b = [{ de: '2026-12-24', ate: '2026-12-25' }];
    expect(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => !!bloqueioDe(b, d))).toEqual([false, true, true, false]);
  });
  it('escreve valores por extenso', () => {
    const casos: [number, string][] = [[0, 'zero real'], [1, 'um real'], [0.01, 'um centavo'], [77.9, 'setenta e sete reais e noventa centavos'], [100, 'cem reais'], [485.8, 'quatrocentos e oitenta e cinco reais e oitenta centavos'], [1000, 'mil reais'], [1302.36, 'mil trezentos e dois reais e trinta e seis centavos'], [2100, 'dois mil e cem reais'], [21015, 'vinte e um mil e quinze reais'], [1000000, 'um milhão de reais']];
    for (const [n, t] of casos) expect(porExtenso(n)).toBe(t);
  });
});
