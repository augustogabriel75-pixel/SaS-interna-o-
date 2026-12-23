/** Monta o conteúdo das notas para a API da Focus NFe a partir da venda. Sem acesso a rede ou banco. */
import { documentoValido, totalItem, r2 } from '../../src/clinica/regras';
import type { Cliente, ConfigFiscal, FormaPagamento, Produto, Venda } from '../../src/clinica/tipos';

export class ErroNota extends Error {}

/** Reparte um valor em centavos proporcionalmente aos pesos, sem perder nem sobrar centavo */
export function repartir(total: number, pesos: number[]): number[] {
  const cent = Math.round(total * 100);
  const s = pesos.reduce((a, b) => a + b, 0);
  if (!s) return pesos.map(() => 0);
  const exato = pesos.map((p) => (cent * p) / s);
  const out = exato.map(Math.floor);
  let falta = cent - out.reduce((a, b) => a + b, 0);
  const ordem = exato.map((e, i) => [e - out[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of ordem) { if (falta-- <= 0) break; out[i]++; }
  return out.map((c) => c / 100);
}

/** Pix '20' = chave ou QR fixo da clínica, conferido no caixa ('17' é o QR gerado por integração bancária) */
const FORMA: Record<FormaPagamento, string> = { dinheiro: '01', credito: '03', debito: '04', crediario: '05', boleto: '15', pix: '20', transferencia: '18' };
const digitos = (s?: string) => (s ?? '').replace(/\D/g, '');
const AVISO_TESTE = 'NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL';

/** Data-hora de Brasília: a SEFAZ recusa emissão com diferença maior que 5 minutos */
export const dataEmissao = (d = new Date()) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 19) + '-03:00';

function gtinValido(c: string) {
  if (![8, 12, 13, 14].includes(c.length)) return false;
  const n = [...c].map(Number).reverse();
  return n[0] === (10 - (n.slice(1).reduce((s, x, i) => s + x * (i % 2 ? 1 : 3), 0) % 10)) % 10;
}

function extras(json: string, campo: string): Record<string, unknown> {
  if (!json.trim()) return {};
  try { return JSON.parse(json) as Record<string, unknown>; } catch { throw new ErroNota(`Configurações → Nota fiscal: "${campo}" não é um JSON válido`); }
}

function partes(v: Venda, tipo: 'produto' | 'servico') {
  const itens = v.itens.filter((i) => i.tipo === tipo);
  const descontos = repartir(v.desconto || 0, v.itens.map(totalItem));
  return itens.map((i) => {
    const desconto = r2((i.desconto || 0) + descontos[v.itens.indexOf(i)]);
    const bruto = r2(i.qtd * i.preco);
    return { item: i, bruto, desconto, liquido: r2(bruto - desconto) };
  }).filter((p) => p.liquido > 0);
}
const somar = (l: number[]) => r2(l.reduce((a, b) => a + b, 0));

function documento(v: Venda, c?: Cliente) {
  const d = digitos(v.documentoNota || c?.cpfCnpj);
  return documentoValido(d) ? d : undefined;
}

export function montarNfce(v: Venda, cliente: Cliente | undefined, produtos: Map<string, Produto>, f: ConfigFiscal, agora = new Date()) {
  const cnpj = digitos(f.cnpj);
  if (cnpj.length !== 14) throw new ErroNota('Preencha o CNPJ da clínica em Configurações → Nota fiscal');
  const ps = partes(v, 'produto');
  if (!ps.length) throw new ErroNota('Venda sem produtos com valor para a nota');
  const semNcm = ps.filter((p) => digitos(produtos.get(p.item.produtoId)?.fiscal.ncm).length !== 8).map((p) => p.item.nome);
  if (semNcm.length) throw new ErroNota(`Preencha o NCM (8 dígitos) no cadastro de: ${[...new Set(semNcm)].join(', ')}`);
  const teste = f.ambiente === 'homologacao';
  const adicionais = extras(f.extrasItem, 'Campos extras por item');

  const items = ps.map((p, n) => {
    const prod = produtos.get(p.item.produtoId)!;
    const x = prod.fiscal;
    const csosn = x.csosn || f.csosnPadrao;
    const unidade = (p.item.unidade || 'UN').toUpperCase().slice(0, 6);
    const gtin = digitos(prod.codigoBarras);
    const pisCofins = f.pisCofinsPadrao;
    const cst = x.cstIbsCbs || f.cstIbsCbsPadrao;
    const classe = x.classTrib || f.classTribPadrao;
    return {
      numero_item: n + 1,
      codigo_produto: prod.codigo || prod.id.slice(0, 20),
      descricao: teste && n === 0 ? AVISO_TESTE : p.item.nome.slice(0, 120),
      codigo_ncm: digitos(x.ncm),
      ...(x.cest && { cest: digitos(x.cest) }),
      cfop: x.cfop || (csosn === '500' ? '5405' : f.cfopPadrao),
      unidade_comercial: unidade, quantidade_comercial: p.item.qtd, valor_unitario_comercial: p.item.preco,
      unidade_tributavel: unidade, quantidade_tributavel: p.item.qtd, valor_unitario_tributavel: p.item.preco,
      valor_bruto: p.bruto,
      ...(p.desconto > 0 && { valor_desconto: p.desconto }),
      ...(gtinValido(gtin) && { codigo_barras_comercial: gtin, codigo_barras_tributavel: gtin }),
      icms_origem: x.origem || '0',
      icms_situacao_tributaria: csosn,
      ...(pisCofins && { pis_situacao_tributaria: pisCofins, cofins_situacao_tributaria: pisCofins }),
      ...(cst && { ibs_cbs_situacao_tributaria: cst }),
      ...(classe && { ibs_cbs_classificacao_tributaria: classe }),
      ...adicionais,
    };
  });

  const total = somar(ps.map((p) => p.liquido));
  // venda com produto e serviço: a nota de produto leva só a parte proporcional de cada pagamento
  const porForma = new Map<string, number>();
  v.pagamentos.forEach((p) => porForma.set(FORMA[p.forma], (porForma.get(FORMA[p.forma]) ?? 0) + p.valor));
  const formas = [...porForma.keys()];
  const valores = repartir(total, [...porForma.values()]);
  const doc = documento(v, cliente);

  return {
    valor: total,
    corpo: {
      natureza_operacao: 'VENDA AO CONSUMIDOR',
      data_emissao: dataEmissao(agora),
      cnpj_emitente: cnpj,
      presenca_comprador: '1',
      modalidade_frete: '9',
      local_destino: '1',
      ...(doc && {
        [doc.length === 11 ? 'cpf_destinatario' : 'cnpj_destinatario']: doc,
        nome_destinatario: teste ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : (cliente?.nome || v.clienteNome).slice(0, 60),
        indicador_inscricao_estadual_destinatario: '9',
      }),
      informacoes_adicionais_contribuinte: `Venda ${v.numero ?? ''}`.trim(),
      items,
      formas_pagamento: formas.map((forma, i) => ({
        forma_pagamento: forma,
        valor_pagamento: valores[i],
        ...(['03', '04'].includes(forma) && { tipo_integracao: '2' }),
      })).filter((x) => x.valor_pagamento > 0),
    },
  };
}

/** Códigos de serviço presentes na venda: cada código vira uma nota de serviço separada */
export function codigosServico(v: Venda, produtos: Map<string, Produto>, f: ConfigFiscal) {
  return [...new Set(partes(v, 'servico').map((p) => digitos(produtos.get(p.item.produtoId)?.fiscal.codigoServico) || digitos(f.codigoServicoPadrao)))];
}

export function montarNfse(v: Venda, cliente: Cliente | undefined, produtos: Map<string, Produto>, f: ConfigFiscal, codigo: string, agora = new Date()) {
  const cnpj = digitos(f.cnpj);
  if (cnpj.length !== 14) throw new ErroNota('Preencha o CNPJ da clínica em Configurações → Nota fiscal');
  if (digitos(f.codigoMunicipio).length !== 7) throw new ErroNota('Preencha o código IBGE do município (7 dígitos) em Configurações → Nota fiscal');
  if (codigo.length !== 6) throw new ErroNota('O código de tributação do serviço precisa ter 6 dígitos (ex.: 050101)');
  const ps = partes(v, 'servico').filter((p) => (digitos(produtos.get(p.item.produtoId)?.fiscal.codigoServico) || digitos(f.codigoServicoPadrao)) === codigo);
  if (!ps.length) throw new ErroNota('Venda sem serviços com valor para a nota');
  const valor = somar(ps.map((p) => p.liquido));
  const doc = documento(v, cliente);
  const municipio = Number(digitos(f.codigoMunicipio));
  return {
    valor,
    corpo: {
      data_emissao: dataEmissao(agora),
      data_competencia: dataEmissao(agora).slice(0, 10),
      codigo_municipio_emissora: municipio,
      cnpj_prestador: cnpj,
      ...(f.inscricaoMunicipal && { inscricao_municipal_prestador: digitos(f.inscricaoMunicipal) }),
      codigo_opcao_simples_nacional: Number(f.opcaoSimples),
      ...(f.opcaoSimples === '3' && { regime_tributario_simples_nacional: 1 }),
      regime_especial_tributacao: 0,
      ...(doc && { [doc.length === 11 ? 'cpf_tomador' : 'cnpj_tomador']: doc, razao_social_tomador: cliente?.nome || v.clienteNome }),
      ...(doc && cliente?.email && { email_tomador: cliente.email }),
      codigo_municipio_prestacao: municipio,
      codigo_tributacao_nacional_iss: codigo,
      descricao_servico: ps.map((p) => `${p.item.qtd !== 1 ? `${p.item.qtd}x ` : ''}${p.item.nome}`).join('; ').slice(0, 1000),
      valor_servico: valor,
      tributacao_iss: 1,
      tipo_retencao_iss: 1,
      ...extras(f.extrasServico, 'Campos extras da nota de serviço'),
    },
  };
}
