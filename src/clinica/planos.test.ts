import { describe, expect, it } from 'vitest';
import { aplicarPlano, gerarMensalidades, inicioPeriodo, moverTransporte, proximoStatus, salvarPlano, situacaoPlano, usado, type ContextoPlano } from './planos';
import { clientesSumidos, contasReceber, saldoVenda, ticketMedio, totalVenda } from './regras';
import type { Assinatura, Cliente, ItemVenda, Pet, Plano, Produto, Transporte, Venda } from './tipos';

const prod = (id: string, categoria: string, tipo: Produto['tipo'] = 'servico'): Produto => ({ id, tipo, nome: id, categoria, unidade: 'UN', custo: 0, preco: 100, controlaEstoque: false, estoqueMinimo: 0, fiscal: {}, ativo: true, criadoEm: '' });
const produtos = new Map([prod('consulta', 'Consultas'), prod('raiox', 'Exames'), prod('hemograma', 'Exames'), prod('banho', 'Banho e tosa'), prod('v10', 'Vacinas', 'produto'), prod('plano-pl', 'Plano de saúde')].map((p) => [p.id, p]));
const plano: Plano = { id: 'pl', nome: 'Essencial', valor: 50, toleranciaDias: 5, ativo: true, criadoEm: '', coberturas: [
  { id: 'c1', alvo: 'p:consulta', descontoPct: 100, limite: 2, periodo: 'ano' }, { id: 'c2', alvo: 'c:Exames', descontoPct: 30, periodo: 'ano', carenciaDias: 60 }, { id: 'c3', alvo: 'g:clinica', descontoPct: 10, periodo: 'mes' }, { id: 'c4', alvo: 'p:raiox', descontoPct: 50, limite: 1, periodo: 'mes' },
] };
const ass = (x: Partial<Assinatura> = {}): Assinatura => ({ id: 'a', planoId: 'pl', clienteId: 'c', petId: 'p', valor: 50, inicio: '2026-01-31', primeiroVencimento: '2026-01-31', status: 'ativa', criadoEm: '', ...x });
const item = (produtoId: string, x: Partial<ItemVenda> = {}): ItemVenda => ({ id: `i-${produtoId}`, produtoId, tipo: 'servico', nome: produtoId, unidade: 'UN', qtd: 1, preco: 100, desconto: 0, custo: 0, ...x });
const venda = (itens: ItemVenda[], x: Partial<Venda> = {}): Venda => ({ id: 'v', clienteId: 'c', clienteNome: 'Ana', petId: 'p', data: '2026-06-10T12:00:00Z', status: 'aberta', itens, desconto: 0, pagamentos: [], atendente: '', criadoEm: '', ...x });
const ctx = (x: Partial<ContextoPlano> = {}): ContextoPlano => ({ assinaturas: [ass()], planos: new Map([['pl', plano]]), produtos, vendas: [], hoje: '2026-06-10', ...x });
const descontos = (v: Venda) => v.itens.map((i) => i.desconto);

describe('plano de saúde no ticket', () => {
  it('usa o item antes da categoria e do grupo, e não cobre produto fora do plano', () => {
    expect(descontos(aplicarPlano(venda([item('consulta'), item('hemograma'), item('raiox'), item('banho'), item('v10')]), ctx()))).toEqual([100, 30, 50, 0, 0]);
  });
  it('respeita o limite, contando outros tickets e a parte coberta da quantidade', () => {
    const outra = aplicarPlano(venda([item('consulta')], { id: 'o', status: 'finalizada' }), ctx());
    const v = aplicarPlano(venda([item('consulta', { qtd: 3 })]), ctx({ vendas: [outra] }));
    expect(v.itens[0]).toMatchObject({ desconto: 100, plano: { qtd: 1 } });
    expect(totalVenda(v)).toBe(200);
    // esgotado o limite do item, vale o desconto do grupo
    expect(descontos(aplicarPlano(venda([item('consulta', { qtd: 2 }), item('consulta', { id: 'x' })]), ctx()))).toEqual([200, 10]);
    expect(usado(ass(), plano.coberturas[0], [outra, { ...outra, id: 'z', status: 'cancelada' }, { ...outra, id: 'w', status: 'orcamento' }], '2026-06-10')).toBe(1);
  });
  it('é estável: aplicar de novo não muda, e trocar o animal tira o desconto', () => {
    const v = aplicarPlano(venda([item('consulta')]), ctx());
    expect(aplicarPlano(v, ctx())).toEqual(v);
    const sem = aplicarPlano({ ...v, petId: 'outro' }, ctx());
    expect(sem.itens[0].desconto).toBe(0);
    expect(sem.itens[0].plano).toBeUndefined();
  });
  it('mantém desconto digitado e item marcado para não usar', () => {
    expect(descontos(aplicarPlano(venda([item('consulta', { desconto: 7 }), item('raiox', { semPlano: true })]), ctx()))).toEqual([7, 0]);
  });
  it('carência, suspensão e plano que ainda não começou não dão desconto', () => {
    expect(descontos(aplicarPlano(venda([item('hemograma')]), ctx({ assinaturas: [ass({ inicio: '2026-05-01' })] })))).toEqual([10]);
    for (const a of [ass({ status: 'suspensa' }), ass({ status: 'cancelada' }), ass({ inicio: '2026-07-01' })]) expect(descontos(aplicarPlano(venda([item('consulta')]), ctx({ assinaturas: [a] })))).toEqual([0]);
  });
  it('mensalidade vencida além da tolerância para o desconto, até liberar', () => {
    const mens = (vencimento: string, recebidoOk = false) => venda([], { id: 'm', assinaturaId: 'a', status: 'finalizada', pagamentos: [{ id: 'g', forma: 'pix', valor: 50, recebido: recebidoOk, vencimento }] });
    expect(situacaoPlano('p', ctx({ vendas: [mens('2026-06-05')] }))!.bloqueio).toBeUndefined();
    expect(situacaoPlano('p', ctx({ vendas: [mens('2026-06-04')] }))!.bloqueio).toBe('vencido');
    expect(situacaoPlano('p', ctx({ vendas: [mens('2026-06-04', true)] }))!.bloqueio).toBeUndefined();
    const x = ctx({ vendas: [mens('2026-06-04')] });
    expect(descontos(aplicarPlano(venda([item('consulta')]), x))).toEqual([0]);
    expect(descontos(aplicarPlano(venda([item('consulta')], { planoLiberado: true }), x))).toEqual([100]);
  });
  it('o ano conta da adesão', () => {
    expect(inicioPeriodo({ inicio: '2024-09-15' }, 'ano', '2026-06-10')).toBe('2025-09-15');
    expect(inicioPeriodo({ inicio: '2024-06-10' }, 'ano', '2026-06-10')).toBe('2026-06-10');
    expect(inicioPeriodo({ inicio: '2024-09-15' }, 'mes', '2026-06-10')).toBe('2026-06-01');
  });
});

describe('mensalidades', () => {
  const x = (vendas: Venda[] = [], pet: Partial<Pet> = {}) => ({ planos: new Map([['pl', plano]]), clientes: new Map([['c', { id: 'c', nome: 'Ana', telefone: '', criadoEm: '2026-01-01' } as Cliente]]), pets: new Map([['p', { id: 'p', clienteId: 'c', nome: 'Bob', ...pet } as Pet]]), vendas: new Map(vendas.map((v) => [v.id, v])) });
  const agora = '2026-04-22T15:00:00.000Z';
  const criar = (a: Assinatura, y = x()) => gerarMensalidades([a], y, agora).map((o) => o.dados as Venda);
  it('cria uma por mês até 10 dias à frente, no último dia dos meses curtos', () => {
    const l = criar(ass());
    expect(l.map((v) => v.pagamentos[0].vencimento)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(l.map((v) => v.competencia)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(l.every((v) => v.status === 'finalizada' && saldoVenda(v) === 50)).toBe(true);
    expect(contasReceber(l)).toHaveLength(4);
  });
  it('não repete, não volta a cancelada e não cobra suspensa nem falecido', () => {
    const l = criar(ass());
    expect(criar(ass(), x([l[0], { ...l[1], status: 'cancelada' }, l[2], l[3]]))).toEqual([]);
    expect(criar(ass({ status: 'suspensa' }))).toEqual([]);
    expect(criar(ass(), x([], { obitoEm: '2026-04-01' }))).toEqual([]);
    expect(criar(ass({ cobrarDesde: '2026-04-10' })).map((v) => v.competencia)).toEqual(['2026-04']);
  });
  it('não conta como visita nem entra no ticket médio', () => {
    const l = criar(ass());
    const c = { id: 'c', nome: 'Ana', telefone: '', criadoEm: '2025-01-01' } as Cliente;
    expect(clientesSumidos([c], [], { vendas: l, atendimentos: [], agendamentos: [], preventivos: [], internacoes: [] }, 90, '2026-04-22')).toHaveLength(1);
    expect(ticketMedio(l, '2026-01-01', '2026-12-31', 'mes')).toEqual([]);
  });
  it('reajuste só muda assinantes quando pedido, e o serviço mantém os dados fiscais', () => {
    const p = { ...plano, valor: 60 };
    expect(salvarPlano(p, undefined, [ass()], false, agora).map((o) => o.colecao)).toEqual(['planos', 'produtos']);
    const ops = salvarPlano(p, { ...prod('plano-pl', 'Plano de saúde'), fiscal: { codigoServico: '999' } }, [ass(), ass({ id: 'b', status: 'cancelada' })], true, agora);
    expect(ops.filter((o) => o.colecao === 'assinaturas').map((o) => o.dados)).toMatchObject([{ id: 'a', valor: 60 }]);
    expect(ops[1].dados).toMatchObject({ preco: 60, fiscal: { codigoServico: '999' } });
  });
});

describe('Taxi Dog', () => {
  const t: Transporte = { id: 't', clienteId: 'c', data: '2026-06-10', tipo: 'ida_volta', horaBusca: '09:20', horaEntrega: '11:00', endereco: 'x', valor: 20, status: 'agendado', criadoEm: '' };
  it('segue os passos de cada tipo de viagem', () => {
    const passos = (tipo: Transporte['tipo']) => { const l: string[] = []; let s: Transporte['status'] | undefined = 'agendado'; while ((s = proximoStatus({ ...t, tipo, status: s }))) l.push(s); return l; };
    expect(passos('ida_volta')).toEqual(['buscando', 'na_clinica', 'levando', 'concluido']);
    expect(passos('buscar')).toEqual(['buscando', 'concluido']);
    expect(passos('levar')).toEqual(['levando', 'concluido']);
  });
  it('acompanha o horário remarcado, menos se já saiu', () => {
    const [de, para] = [new Date('2026-06-10T10:00').toISOString(), new Date('2026-06-12T11:30').toISOString()];
    expect(moverTransporte(t, de, para)).toMatchObject({ data: '2026-06-12', horaBusca: '10:50', horaEntrega: '12:30' });
    expect(moverTransporte({ ...t, status: 'buscando' }, de, para).data).toBe('2026-06-10');
  });
});
