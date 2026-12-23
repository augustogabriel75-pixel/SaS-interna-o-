/** Leitura do XML da NF-e de compra enviado pelo fornecedor */
export interface ItemNFe {
  codigo: string; ean?: string; nome: string; ncm?: string; cest?: string; unidade: string; qtd: number;
  /** custo do item inteiro: produto − desconto + frete, seguro, outras despesas, ST e IPI */
  custo: number;
  lotes: { lote: string; validade?: string; qtd: number }[];
}
export interface NFe { chave: string; numero: string; emissao: string; cnpj: string; fornecedor: string; telefone?: string; total: number; itens: ItemNFe[]; duplicatas: { vencimento: string; valor: number }[] }

export function lerNFe(xml: string): NFe {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const todos = (pai: Element | Document, nome: string) => [...pai.getElementsByTagNameNS('*', nome)];
  const inf = todos(doc, 'infNFe')[0];
  if (todos(doc, 'parsererror').length || !inf) throw new Error('Este arquivo não é o XML de uma NF-e. Peça ao fornecedor o arquivo .xml da nota (não o PDF).');
  const t = (pai: Element | undefined, nome: string) => (pai && todos(pai, nome)[0]?.textContent?.trim()) || '';
  const n = (pai: Element | undefined, nome: string) => parseFloat(t(pai, nome)) || 0;
  const um = (nome: string) => todos(inf, nome)[0] as Element | undefined;
  const emit = um('emit');
  return {
    chave: (inf.getAttribute('Id') ?? '').replace(/\D/g, ''),
    numero: t(um('ide'), 'nNF'),
    emissao: (t(um('ide'), 'dhEmi') || t(um('ide'), 'dEmi')).slice(0, 10),
    cnpj: t(emit, 'CNPJ') || t(emit, 'CPF'),
    fornecedor: t(emit, 'xFant') || t(emit, 'xNome'),
    telefone: t(emit, 'fone') || undefined,
    total: n(um('ICMSTot'), 'vNF'),
    itens: todos(inf, 'det').map((det) => {
      const p = todos(det, 'prod')[0];
      const ean = t(p, 'cEAN');
      return {
        codigo: t(p, 'cProd'), ean: /^\d{8,14}$/.test(ean) ? ean : undefined, nome: t(p, 'xProd'), ncm: t(p, 'NCM') || undefined, cest: t(p, 'CEST') || undefined,
        unidade: t(p, 'uCom') || 'UN', qtd: n(p, 'qCom'),
        custo: n(p, 'vProd') - n(p, 'vDesc') + n(p, 'vFrete') + n(p, 'vSeg') + n(p, 'vOutro') + n(todos(det, 'imposto')[0], 'vICMSST') + n(todos(det, 'imposto')[0], 'vIPI'),
        lotes: todos(p, 'rastro').map((r) => ({ lote: t(r, 'nLote'), validade: t(r, 'dVal') || undefined, qtd: n(r, 'qLote') })),
      };
    }),
    duplicatas: todos(inf, 'dup').map((d) => ({ vencimento: t(d, 'dVenc'), valor: n(d, 'vDup') })).filter((d) => d.vencimento && d.valor > 0),
  };
}
