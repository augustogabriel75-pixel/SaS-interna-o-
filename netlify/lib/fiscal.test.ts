import { describe, expect, it } from 'vitest';
import { GESTAO_PADRAO } from '../../src/clinica/config';
import type { Cliente, ConfigFiscal, ItemVenda, Produto, Venda } from '../../src/clinica/tipos';
import { codigosServico, dataEmissao, montarNfce, montarNfse, repartir } from './fiscal';

const f: ConfigFiscal = { ...GESTAO_PADRAO.fiscal, ativo: true, ambiente: 'producao', cnpj: '11.222.333/0001-81' };
const prod = (id: string, fiscal: Produto['fiscal'], x: Partial<Produto> = {}): [string, Produto] => [id, { id, tipo: 'produto', nome: id, categoria: '', unidade: 'un', custo: 0, preco: 0, controlaEstoque: true, estoqueMinimo: 0, ativo: true, criadoEm: '', fiscal, ...x }];
const produtos = new Map([
  prod('racao', { ncm: '2309.10.00' }, { codigoBarras: '7891000315507' }),
  prod('coleira', { ncm: '38089199', csosn: '500', cest: '01.002.00' }, { codigoBarras: '123' }),
  prod('consulta', {}, { tipo: 'servico' }),
  prod('banho', { codigoServico: '05.08.01' }, { tipo: 'servico' }),
]);
const item = (produtoId: string, preco: number, x: Partial<ItemVenda> = {}): ItemVenda => ({ id: produtoId, produtoId, tipo: produtos.get(produtoId)!.tipo, nome: produtoId, unidade: 'un', qtd: 1, preco, desconto: 0, custo: 0, ...x });
const venda = (x: Partial<Venda>): Venda => ({ id: 'v', numero: 7, clienteNome: 'Ana', data: '', status: 'finalizada', itens: [], desconto: 0, pagamentos: [], atendente: '', criadoEm: '', ...x });
const pago = (forma: Venda['pagamentos'][0]['forma'], valor: number) => ({ id: forma, forma, valor, recebido: true });
const ana: Cliente = { id: 'c', nome: 'Ana Souza', telefone: '', cpfCnpj: '529.982.247-25', criadoEm: '' };
const soma = (l: { [k: string]: unknown }[], k: string) => Math.round(l.reduce((s, x) => s + ((x[k] as number) ?? 0), 0) * 100) / 100;

describe('NFC-e', () => {
  it('leva só os produtos, com desconto e pagamentos proporcionais que fecham no centavo', () => {
    const v = venda({ itens: [item('racao', 33.33, { qtd: 3 }), item('coleira', 50), item('consulta', 150)], desconto: 29.99, pagamentos: [pago('pix', 100), pago('credito', 170)] });
    const { valor, corpo } = montarNfce(v, ana, produtos, f);
    expect(corpo.items).toHaveLength(2);
    expect(Math.round((soma(corpo.items, 'valor_bruto') - soma(corpo.items, 'valor_desconto')) * 100) / 100).toBe(valor);
    expect(soma(corpo.formas_pagamento, 'valor_pagamento')).toBe(valor);
    expect(corpo).toMatchObject({ cnpj_emitente: '11222333000181', cpf_destinatario: '52998224725', nome_destinatario: 'Ana Souza' });
    expect(corpo.items[0]).toMatchObject({ codigo_ncm: '23091000', cfop: '5102', icms_situacao_tributaria: '102', codigo_barras_comercial: '7891000315507' });
    expect(corpo.items[1]).toMatchObject({ cfop: '5405', icms_situacao_tributaria: '500', cest: '0100200' });
    expect(corpo.items[1]).not.toHaveProperty('codigo_barras_comercial');
    expect(corpo.formas_pagamento).toEqual([expect.objectContaining({ forma_pagamento: '20' }), expect.objectContaining({ forma_pagamento: '03', tipo_integracao: '2' })]);
  });
  it('explica o que falta em vez de mandar uma nota errada', () => {
    const v = venda({ itens: [item('racao', 10)], pagamentos: [pago('pix', 10)] });
    expect(() => montarNfce(v, ana, new Map([prod('racao', {})]), f)).toThrow(/NCM.*racao/);
    expect(() => montarNfce(v, ana, produtos, { ...f, cnpj: '' })).toThrow(/CNPJ/);
    expect(() => montarNfce(v, ana, produtos, { ...f, extrasItem: '{x' })).toThrow(/JSON/);
  });
  it('sem CPF válido sai como consumidor não identificado; em teste leva o aviso sem valor fiscal', () => {
    const v = venda({ itens: [item('racao', 10)], pagamentos: [pago('dinheiro', 10)] });
    const c = montarNfce(v, { ...ana, cpfCnpj: '111.111.111-11' }, produtos, { ...f, ambiente: 'homologacao', cstIbsCbsPadrao: '000', extrasItem: '{"novo_campo":"1"}' }).corpo;
    expect(c).not.toHaveProperty('cpf_destinatario');
    expect(c.items[0]).toMatchObject({ descricao: expect.stringContaining('SEM VALOR FISCAL'), ibs_cbs_situacao_tributaria: '000', novo_campo: '1' });
  });
  it('reparte sem perder centavo', () => {
    expect(repartir(10, [1, 1, 1])).toEqual([3.34, 3.33, 3.33]);
    expect(repartir(0.01, [5, 5])).toEqual([0.01, 0]);
    expect(dataEmissao(new Date('2026-12-23T02:10:00Z'))).toBe('2026-12-22T23:10:00-03:00');
  });
});

describe('NFS-e', () => {
  it('separa por código de serviço', () => {
    const v = venda({ itens: [item('consulta', 150), item('banho', 60), item('racao', 10)], pagamentos: [] });
    expect(codigosServico(v, produtos, f)).toEqual(['050101', '050801']);
    expect(montarNfse(v, ana, produtos, f, '050101')).toMatchObject({ valor: 150, corpo: { descricao_servico: 'consulta', cpf_tomador: '52998224725', codigo_municipio_emissora: 1718204 } });
    expect(montarNfse(v, ana, produtos, f, '050801').valor).toBe(60);
  });
});
