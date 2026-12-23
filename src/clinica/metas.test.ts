import { describe, expect, it } from 'vitest';
import { diasAbertos, faturamentoMensal, fixarMetaDoMes, ritmoDoMes, somaMes, sugerirMeta } from './metas';
import { comissoes, conferirCadastro, menorDeIdade, mudarComissao, pctComissao } from './regras';
import { permissoesDe, permissoesPadrao } from '../auth';
import { CARGOS, permissoesDoCargo } from './equipe';
import type { Cliente, ItemVenda, Meta, Produto, Venda } from './tipos';

const item = (x: Partial<ItemVenda> = {}): ItemVenda => ({ id: 'i', produtoId: 'p', nome: 'Consulta', tipo: 'servico', qtd: 1, preco: 100, desconto: 0, custo: 0, ...x } as ItemVenda);
const venda = (data: string, valor: number, x: Partial<Venda> = {}): Venda => ({ id: data + valor, clienteNome: 'A', data: `${data}T15:00:00.000Z`, status: 'finalizada', desconto: 0, itens: [item({ preco: valor })], pagamentos: [], quitadaEm: `${data}T15:00:00.000Z`, atendente: 'R', criadoEm: '', ...x } as Venda);
const fora = (l: Record<string, number>) => faturamentoMensal([], Object.entries(l).map(([id, foraDoSistema]): Meta => ({ id, foraDoSistema, criadoEm: '' })));

describe('metas de faturamento', () => {
  it('soma o vendido aqui com o informado de fora e ignora ticket cancelado e orçamento', () => {
    const f = faturamentoMensal([venda('2026-11-03', 200), venda('2026-11-20', 50, { desconto: 10 }), venda('2026-11-21', 999, { status: 'cancelada' }), venda('2026-11-22', 999, { status: 'orcamento' })], [{ id: '2026-11', foraDoSistema: 1000, criadoEm: '' }]);
    expect(f.get('2026-11')).toEqual({ sistema: 240, fora: 1000, total: 1240, completo: true });
  });
  it('conta dias de trabalho sem domingos nem datas bloqueadas', () => {
    expect(diasAbertos('2026-12-01', '2026-12-31')).toBe(27);
    expect(diasAbertos('2026-12-01', '2026-12-31', [{ de: '2026-12-24', ate: '2026-12-26' } as never])).toBe(24);
    expect(somaMes('2026-12', 1)).toBe('2027-01');
  });
  it('sem histórico não inventa meta', () => { expect(sugerirMeta('2026-12', fora({}), '2026-12-01')).toBeUndefined(); });
  it('pesa mais o mês recente e pede ao menos 3%', () => {
    const s = sugerirMeta('2026-12', fora({ '2026-09': 20000, '2026-10': 20000, '2026-11': 20000 }), '2026-12-01')!;
    expect(s).toMatchObject({ base: 20000, crescimento: 0.03, sazonal: 1, valor: 20600 });
    expect(sugerirMeta('2026-12', fora({ '2026-09': 14000, '2026-10': 20000, '2026-11': 26000 }), '2026-12-01')!.base).toBe(22000);
  });
  it('crescimento forte não passa de 10% e a meta não passa de 15% do melhor mês', () => {
    const s = sugerirMeta('2026-12', fora({ '2026-06': 10000, '2026-07': 10000, '2026-08': 10000, '2026-09': 20000, '2026-10': 20000, '2026-11': 20000 }), '2026-12-01')!;
    expect(s.crescimento).toBe(0.1);
    expect(s.valor).toBe(22000);
  });
  it('queda no movimento baixa a meta junto', () => {
    expect(sugerirMeta('2026-12', fora({ '2026-06': 30000, '2026-07': 30000, '2026-08': 30000, '2026-09': 20000, '2026-10': 18000, '2026-11': 16000 }), '2026-12-01')!.valor).toBeLessThan(18500);
  });
  it('usa a época do ano quando há o ano anterior', () => {
    const s = sugerirMeta('2026-12', fora({ '2025-09': 10000, '2025-10': 10000, '2025-11': 10000, '2025-12': 12000, '2026-09': 20000, '2026-10': 20000, '2026-11': 20000 }), '2026-12-01')!;
    expect(s.sazonal).toBeCloseTo(1.2);
    expect(s.valor).toBe(23000);
  });
  it('mês em andamento só entra com a previsão, depois de 40% dos dias; mês começado pela metade não conta', () => {
    const f = fora({ '2026-11': 20000, '2026-12': 4000 });
    expect(sugerirMeta('2027-01', f, '2026-12-05')!.usados.map((x) => x.mes)).toEqual(['2026-11']);
    expect(sugerirMeta('2027-01', f, '2026-12-23')!.usados[0]).toMatchObject({ mes: '2026-12', projetado: true });
    expect(sugerirMeta('2026-12', faturamentoMensal([venda('2026-11-20', 500)], []), '2026-12-01')).toBeUndefined();
    // mensalidades de antes do sistema não são o faturamento daqueles meses
    const mens = ['2026-09-01', '2026-10-01', '2026-11-01'].map((d) => venda(d, 80, { assinaturaId: 'a' }));
    expect(sugerirMeta('2026-12', faturamentoMensal([...mens, venda('2026-11-20', 500)], []), '2026-12-01')).toBeUndefined();
    expect(sugerirMeta('2027-01', faturamentoMensal([...mens, venda('2026-11-20', 500), venda('2026-12-10', 9000)], []), '2027-01-01')!.usados.map((x) => x.mes)).toEqual(['2026-12']);
  });
  it('ritmo do mês: previsão, dias que restam', () => {
    const r = ritmoDoMes('2026-12', fora({ '2026-12': 10000 }), '2026-12-12');
    expect(r).toMatchObject({ faturado: 10000, diasTotal: 27, diasPassados: 11, diasRestantes: 17 });
    expect(r.projecao).toBeCloseTo(24545.45, 1);
  });
  it('fixa a meta uma vez e não mexe na que alguém definiu', () => {
    const f = fora({ '2026-10': 20000, '2026-11': 20000 });
    const [o] = fixarMetaDoMes(new Map(), f, '2026-12-01', 'x');
    expect(o.dados).toMatchObject({ id: '2026-12', automatica: true, valor: 20600 });
    expect(fixarMetaDoMes(new Map([['2026-12', { id: '2026-12', valor: 5, criadoEm: '' }]]), f, '2026-12-01', 'x')).toEqual([]);
    const soFora = fixarMetaDoMes(new Map([['2026-12', { id: '2026-12', foraDoSistema: 3, criadoEm: 'a' }]]), f, '2026-12-01', 'x');
    expect(soFora[0].dados).toMatchObject({ foraDoSistema: 3, valor: 20600, criadoEm: 'a' });
  });
});

describe('comissão por funcionário', () => {
  const c = mudarComissao(undefined, 'f1', ['Ana'], { desde: '2026-11-01', padrao: 5, categorias: { Consultas: 30, Banho: 0 } }, 'x');
  it('categoria da pessoa, depois a geral dela, depois a do item', () => {
    const it = item({ comissaoPct: 12 });
    expect(pctComissao(it, 'Consultas', c, '2026-11-10')).toBe(30);
    expect(pctComissao(it, 'Banho', c, '2026-11-10')).toBe(0);
    expect(pctComissao(it, 'Exames', c, '2026-11-10')).toBe(5);
    expect(pctComissao(it, 'Consultas', c, '2026-10-31')).toBe(12);
    expect(pctComissao(it, 'Consultas', undefined, '2026-11-10')).toBe(12);
  });
  it('mudar a % não altera venda antiga, e trocar o nome não perde a comissão', () => {
    const n = mudarComissao(c, 'f1', ['Ana Lima', 'Ana'], { desde: '2026-12-01', categorias: { Consultas: 40 } }, 'y');
    expect(n.nomes).toEqual(['Ana Lima', 'Ana']);
    const prod = new Map([['p', { id: 'p', categoria: 'Consultas' } as Produto]]);
    const v = (d: string, profissional: string) => venda(d, 100, { itens: [item({ profissional })], pagamentos: [{ id: 'g', forma: 'pix', valor: 100, recebido: true, recebidoEm: `${d}T15:00:00.000Z` }] });
    const l = comissoes([v('2026-11-10', 'Ana'), v('2026-12-10', 'Ana Lima')], '2026-11-01', '2026-12-31', [n], prod);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ profissional: 'Ana Lima', comissao: 70 });
    expect(l[0].itens.map((x) => x.pct)).toEqual([30, 40]);
  });
});

describe('conferência do cadastro', () => {
  const hoje = '2026-12-23';
  const ok = (f: Partial<Cliente>, l: Cliente[] = []) => Object.fromEntries(conferirCadastro(f, l, 'novo', hoje).map((x) => [x.id, x.ok]));
  it('maioridade no dia do aniversário', () => {
    expect(menorDeIdade('2008-12-23', hoje)).toBe(false);
    expect(menorDeIdade('2008-12-24', hoje)).toBe(true);
    expect(menorDeIdade(undefined, hoje)).toBe(false);
  });
  it('lista: válido, repetido, nascimento e idade', () => {
    expect(ok({})).toEqual({ cpf: undefined, repetido: undefined, nascimento: undefined, idade: undefined });
    expect(ok({ cpfCnpj: '529.982.247-25', nascimento: '1990-01-01' })).toEqual({ cpf: true, repetido: true, nascimento: true, idade: true });
    expect(ok({ cpfCnpj: '529.982.247-26', nascimento: '2012-01-01' })).toMatchObject({ cpf: false, idade: false });
    expect(ok({ cpfCnpj: '52998224725' }, [{ id: 'z', nome: 'B', telefone: '', cpfCnpj: '529.982.247-25', criadoEm: '' }]).repetido).toBe(false);
    expect(ok({ nascimento: '2030-01-01' })).toMatchObject({ nascimento: false, idade: undefined });
  });
});

describe('permissões', () => {
  it('o administrador sempre pode tudo; os outros seguem o que foi marcado', () => {
    expect(permissoesDe('admin', { vender: false }).vender).toBe(true);
    expect(permissoesDe('recepcao', { financeiro: true, vender: false })).toMatchObject({ financeiro: true, vender: false, configurar: false, internar: false });
    expect(permissoesDe('auxiliar', { internar: true })).toMatchObject({ prescrever: true, alta: true });
  });
  it('sem nada marcado, fica como sempre foi', () => {
    expect(permissoesPadrao('recepcao')).toEqual({ atender: false, internar: false, monitorar: false, vender: true, estoque: true, financeiro: false, cancelar: false, excluir: false });
    expect(permissoesDoCargo('atendente')).toMatchObject({ vender: true, estoque: false });
    expect(Object.values(CARGOS).filter((c) => c.papel === 'admin')).toHaveLength(1);
  });
});
