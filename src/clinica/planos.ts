/** Regras puras do plano de saúde da clínica e do Taxi Dog, cobertas por testes em planos.test.ts */
import { dia, diasEntre, fmtDia, grupoItem, GRUPOS_ITEM, novoId, r2, somaDias, somaMeses, totalItem, type GrupoItem } from './regras';
import type { Assinatura, Cliente, Cobertura, ItemVenda, Operacao, Pet, Plano, Produto, Transporte, Venda } from './tipos';

/** Mensalidades são lançadas em Contas a receber com esta antecedência */
export const DIAS_ANTES = 10;

// ───────── Coberturas
/** o serviço que representa a mensalidade nunca é coberto pelo próprio plano */
export const servicoDoPlano = (planoId: string) => `plano-${planoId}`;
export function cobre(c: Cobertura, p: Produto) {
  if (p.id.startsWith('plano-')) return false;
  const v = c.alvo.slice(2);
  return c.alvo.startsWith('p:') ? p.id === v : c.alvo.startsWith('c:') ? p.categoria === v : grupoItem(p) === v;
}
/** item específico vale mais que categoria, que vale mais que grupo inteiro; empate: maior desconto */
const peso = (c: Cobertura) => ({ p: 2, c: 1, g: 0 })[c.alvo[0]] ?? 0;

export function nomeAlvo(alvo: string, produtos: Map<string, Produto>) {
  const v = alvo.slice(2);
  return alvo.startsWith('p:') ? produtos.get(v)?.nome ?? 'Item excluído' : alvo.startsWith('c:') ? `Tudo em ${v}` : GRUPOS_ITEM[v as GrupoItem] ?? v;
}
export function textoCobertura(c: Cobertura, produtos: Map<string, Produto>) {
  return `${nomeAlvo(c.alvo, produtos)}: ${c.descontoPct >= 100 ? 'grátis' : `${c.descontoPct.toLocaleString('pt-BR')}% de desconto`}${c.limite ? `, ${c.limite.toLocaleString('pt-BR')} por ${c.periodo === 'mes' ? 'mês' : 'ano'}` : ''}${c.carenciaDias ? `, carência de ${c.carenciaDias} dias` : ''}`;
}

/** Mês: do dia 1º. Ano: conta do aniversário da adesão. */
export function inicioPeriodo(a: Pick<Assinatura, 'inicio'>, periodo: Cobertura['periodo'], hoje: string) {
  if (periodo === 'mes') return hoje.slice(0, 8) + '01';
  let n = Math.max(0, +hoje.slice(0, 4) - +a.inicio.slice(0, 4));
  while (n > 0 && somaMeses(a.inicio, n * 12) > hoje) n--;
  return somaMeses(a.inicio, n * 12);
}

/** Quanto da cobertura já foi usado no período. Orçamento e ticket cancelado não contam. */
export function usado(a: Assinatura, c: Cobertura, vendas: Venda[], hoje: string, menosVenda?: string) {
  const de = inicioPeriodo(a, c.periodo, hoje);
  let n = 0;
  for (const v of vendas) {
    if (v.id === menosVenda || (v.status !== 'aberta' && v.status !== 'finalizada') || dia(v.data) < de) continue;
    for (const i of v.itens) if (i.plano?.assinaturaId === a.id && i.plano.coberturaId === c.id) n += i.plano.qtd;
  }
  return Math.round(n * 1000) / 1000;
}

export const assinaturaDoPet = (assinaturas: Assinatura[], petId?: string) => (petId ? assinaturas.find((a) => a.petId === petId && a.status !== 'cancelada') : undefined);

/** Mensalidades deste animal vencidas além da tolerância do plano */
export function mensalidadesVencidas(a: Assinatura, vendas: Venda[], hoje: string, tolerancia = 0) {
  const limite = somaDias(hoje, -tolerancia);
  return vendas.filter((v) => v.assinaturaId === a.id && v.status === 'finalizada' && v.pagamentos.some((p) => !p.recebido && (p.vencimento ?? hoje) < limite));
}

export interface ContextoPlano { assinaturas: Assinatura[]; planos: Map<string, Plano>; produtos: Map<string, Produto>; vendas: Venda[]; hoje: string }
export type SituacaoPlano = { a: Assinatura; plano: Plano; bloqueio?: 'suspenso' | 'vencido' | 'futuro' };

export function situacaoPlano(petId: string | undefined, x: ContextoPlano): SituacaoPlano | undefined {
  const a = assinaturaDoPet(x.assinaturas, petId);
  const plano = a && x.planos.get(a.planoId);
  if (!a || !plano) return undefined;
  const bloqueio = a.status === 'suspensa' ? 'suspenso' as const : a.inicio > x.hoje ? 'futuro' as const : mensalidadesVencidas(a, x.vendas, x.hoje, plano.toleranciaDias).length ? 'vencido' as const : undefined;
  return { a, plano, bloqueio };
}

/**
 * Põe nos itens do ticket o desconto do plano de cada animal, respeitando limite, carência e mensalidade em dia.
 * Desconto digitado à mão e item marcado para não usar o plano ficam como estão.
 */
export function aplicarPlano(v: Venda, x: ContextoPlano): Venda {
  if (v.assinaturaId) return v;
  const gasto = new Map<string, number>();
  const situacoes = new Map<string, SituacaoPlano | undefined>();
  const itens = v.itens.map((i): ItemVenda => {
    if (i.semPlano || (i.desconto && !i.plano)) return i;
    const petId = i.petId ?? v.petId;
    const limpo: ItemVenda = i.plano ? { ...i, desconto: 0, plano: undefined } : i;
    const p = x.produtos.get(i.produtoId);
    if (!petId || !p) return limpo;
    if (!situacoes.has(petId)) situacoes.set(petId, situacaoPlano(petId, x));
    const s = situacoes.get(petId);
    if (!s || (s.bloqueio && !(s.bloqueio === 'vencido' && v.planoLiberado))) return limpo;
    const candidatas = s.plano.coberturas.filter((c) => cobre(c, p) && diasEntre(s.a.inicio, x.hoje) >= (c.carenciaDias ?? 0)).sort((a, b) => peso(b) - peso(a) || b.descontoPct - a.descontoPct);
    for (const c of candidatas) {
      const chave = `${s.a.id}|${c.id}`;
      if (!gasto.has(chave)) gasto.set(chave, c.limite ? usado(s.a, c, x.vendas, x.hoje, v.id) : 0);
      const qtd = c.limite ? Math.min(i.qtd, Math.max(0, c.limite - gasto.get(chave)!)) : i.qtd;
      if (!(qtd > 0)) continue;
      const desconto = Math.min(r2(qtd * i.preco * Math.min(100, c.descontoPct) / 100), totalItem({ ...i, desconto: 0 }));
      if (!(desconto > 0)) continue;
      gasto.set(chave, gasto.get(chave)! + qtd);
      return { ...i, desconto, plano: { assinaturaId: s.a.id, coberturaId: c.id, nome: s.plano.nome, qtd } };
    }
    return limpo;
  });
  return { ...v, itens };
}

// ───────── Mensalidades
/**
 * Cria as mensalidades que faltam até daqui a alguns dias. O número de cada uma sai da adesão e do mês,
 * então dois aparelhos nunca cobram o mesmo mês duas vezes, e a que foi cancelada não volta.
 */
export function gerarMensalidades(assinaturas: Assinatura[], x: { planos: Map<string, Plano>; clientes: Map<string, Cliente>; pets: Map<string, Pet>; vendas: Map<string, Venda> }, agora: string): Operacao[] {
  const hoje = dia(agora);
  const ate = somaDias(hoje, DIAS_ANTES);
  const ops: Operacao[] = [];
  for (const a of assinaturas) {
    const cliente = x.clientes.get(a.clienteId);
    const pet = x.pets.get(a.petId);
    if (a.status !== 'ativa' || !(a.valor > 0) || !cliente || !pet || pet.obitoEm) continue;
    for (let k = 0; k < 600; k++) {
      const venc = somaMeses(a.primeiroVencimento, k);
      if (venc > ate) break;
      const mes = venc.slice(0, 7);
      const id = `mens-${a.id}-${mes}`;
      if ((a.cobrarDesde && venc < a.cobrarDesde) || x.vendas.has(id)) continue;
      ops.push({ colecao: 'vendas', dados: {
        id, clienteId: a.clienteId, clienteNome: cliente.nome, petId: a.petId, assinaturaId: a.id, competencia: mes, data: venc < hoje ? new Date(`${venc}T12:00`).toISOString() : agora, status: 'finalizada', desconto: 0, atendente: 'Plano de saúde', criadoEm: agora,
        itens: [{ id: `${id}-i`, produtoId: servicoDoPlano(a.planoId), tipo: 'servico', nome: `Mensalidade ${x.planos.get(a.planoId)?.nome ?? 'do plano'} (${mes.slice(5)}/${mes.slice(0, 4)})`, unidade: 'UN', qtd: 1, preco: a.valor, desconto: 0, custo: 0 }],
        pagamentos: [{ id: `${id}-p`, forma: 'crediario', valor: a.valor, recebido: false, vencimento: venc }],
      } });
    }
  }
  return ops;
}

/** Grava o plano junto com o serviço usado nas mensalidades (nome, preço e código para a nota) */
export function salvarPlano(p: Plano, atual: Produto | undefined, assinaturas: Assinatura[], reajustar: boolean, agora: string): Operacao[] {
  const id = servicoDoPlano(p.id);
  const base: Produto = atual ?? { id, tipo: 'servico', nome: '', categoria: 'Plano de saúde', unidade: 'UN', custo: 0, preco: 0, controlaEstoque: false, estoqueMinimo: 0, fiscal: { codigoServico: '050901' }, ativo: true, criadoEm: agora };
  return [
    { colecao: 'planos', dados: p },
    { colecao: 'produtos', dados: { ...base, nome: `Mensalidade ${p.nome}`, preco: p.valor, ativo: p.ativo } },
    ...(reajustar ? assinaturas.filter((a) => a.planoId === p.id && a.status !== 'cancelada' && a.valor !== p.valor).map((a): Operacao => ({ colecao: 'assinaturas', dados: { ...a, valor: p.valor } })) : []),
  ];
}

// ───────── Taxi Dog
export const enderecoDe = (c?: Cliente) => (c ? [[c.logradouro, c.numero].filter(Boolean).join(', '), c.complemento, c.bairro, c.logradouro && c.cidade].filter(Boolean).join(' - ') : '');

/** Soma minutos a HH:MM sem sair do dia */
export function somaMinutos(h: string, min: number) {
  const t = Math.max(0, Math.min(1439, +h.slice(0, 2) * 60 + +h.slice(3, 5) + min));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}
export const horaDe = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Remarcou o horário na agenda: a viagem ainda não começada vai junto */
export function moverTransporte(t: Transporte, antes: string, depois: string): Transporte {
  if (t.status !== 'agendado') return t;
  const dif = (+horaDe(depois).slice(0, 2) * 60 + +horaDe(depois).slice(3)) - (+horaDe(antes).slice(0, 2) * 60 + +horaDe(antes).slice(3));
  return { ...t, data: dia(depois), horaBusca: t.horaBusca && somaMinutos(t.horaBusca, dif), horaEntrega: t.horaEntrega && somaMinutos(t.horaEntrega, dif) };
}

/** Próximo passo da viagem; levar para casa não passa pela busca */
export function proximoStatus(t: Transporte): Transporte['status'] | undefined {
  if (t.status === 'agendado') return t.tipo === 'levar' ? 'levando' : 'buscando';
  if (t.status === 'buscando') return t.tipo === 'buscar' ? 'concluido' : 'na_clinica';
  if (t.status === 'na_clinica') return 'levando';
  if (t.status === 'levando') return 'concluido';
  return undefined;
}
export const horaTransporte = (t: Transporte) => (['na_clinica', 'levando'].includes(t.status) ? t.horaEntrega ?? t.horaBusca : t.horaBusca ?? t.horaEntrega) ?? '';

export const SERVICO_TAXI = 'taxi-dog';
/** Serviço cobrado: o que a clínica já tem com "taxi" no nome, ou um novo */
export function servicoTaxi(produtos: Produto[], agora: string): { produto: Produto; novo: boolean } {
  const achado = produtos.find((p) => p.id === SERVICO_TAXI) ?? produtos.filter((p) => p.ativo && p.tipo === 'servico' && /t[aá]xi/i.test(`${p.nome} ${p.categoria}`)).sort((a, b) => a.nome.localeCompare(b.nome))[0];
  return achado ? { produto: achado, novo: false } : { novo: true, produto: { id: SERVICO_TAXI, tipo: 'servico', nome: 'Taxi Dog', categoria: 'Taxi Dog', unidade: 'UN', custo: 0, preco: 0, controlaEstoque: false, estoqueMinimo: 0, fiscal: {}, ativo: true, criadoEm: agora } };
}
export const origemTaxi = (id: string) => `taxi:${id}`;
export const cobrancaTaxi = (id: string, vendas: Venda[]) => vendas.find((v) => (v.status === 'aberta' || v.status === 'finalizada') && v.itens.some((i) => i.origem === origemTaxi(id)));

export function novoTransporte(x: Partial<Transporte> & Pick<Transporte, 'clienteId' | 'data' | 'tipo'>, agora: string): Transporte {
  return { id: novoId(), endereco: '', valor: 0, status: 'agendado', criadoEm: agora, ...x };
}
export const resumoMensalidade = (v: Venda) => fmtDia(v.pagamentos.find((p) => !p.recebido)?.vencimento ?? v.pagamentos[0]?.vencimento);
