/** Regras de negócio puras (sem tela nem banco), cobertas por testes em regras.test.ts */
import { normalizar } from '../data/diagnosticos';
import type { Paciente } from '../types';
import type { Agendamento, Atendimento, Caixa, Cliente, ComissaoFuncionario, Compra, FaixaComissao, FormaPagamento, ItemVenda, Lancamento, Movimento, Operacao, Pacote, Pagamento, Pet, Preventivo, Produto, Venda } from './tipos';

export const r2 = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100;
export const soma = (l: number[]) => r2(l.reduce((s, n) => s + n, 0));
export const novoId = () => crypto.randomUUID();

// ───────── Datas (AAAA-MM-DD no fuso do aparelho)
export function dia(d: string | Date = new Date()) {
  if (typeof d === 'string' && d.length === 10) return d;
  const x = typeof d === 'string' ? new Date(d) : d;
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const deUtc = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const somaDias = (d: string, n: number) => deUtc(utc(d) + n * 86400_000);
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate) - utc(de)) / 86400_000);
export function somaMeses(d: string, n: number) {
  const [a, m, di] = d.split('-').map(Number);
  const fim = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return deUtc(Date.UTC(a, m - 1 + n, Math.min(di, fim)));
}
export const fmtDia = (d?: string) => (d ? dia(d).split('-').reverse().join('/') : '—');
const dentro = (d: string | undefined, de: string, ate: string) => !!d && dia(d) >= de && dia(d) <= ate;

export function idadeTexto(nascimento?: string, hoje = dia()) {
  if (!nascimento) return '';
  let meses = (+hoje.slice(0, 4) - +nascimento.slice(0, 4)) * 12 + (+hoje.slice(5, 7) - +nascimento.slice(5, 7));
  if (hoje.slice(8) < nascimento.slice(8)) meses--;
  if (meses < 0) return '';
  if (meses < 1) return `${diasEntre(nascimento, hoje)} dia(s)`;
  const a = Math.floor(meses / 12), m = meses % 12;
  return [a && `${a} ano${a > 1 ? 's' : ''}`, m && a < 5 && `${m} ${m > 1 ? 'meses' : 'mês'}`].filter(Boolean).join(' e ');
}

// ───────── Vendas
export const totalItem = (i: Pick<ItemVenda, 'qtd' | 'preco' | 'desconto'>) => r2(r2(i.qtd * i.preco) - (i.desconto || 0));
export const subtotal = (v: Pick<Venda, 'itens'>) => soma(v.itens.map(totalItem));
export const totalVenda = (v: Pick<Venda, 'itens' | 'desconto'>) => r2(subtotal(v) - (v.desconto || 0));
export const recebido = (v: Pick<Venda, 'pagamentos'>) => soma(v.pagamentos.filter((p) => p.recebido).map((p) => p.valor));
export const saldoVenda = (v: Venda) => r2(totalVenda(v) - recebido(v));
export const quitada = (v: Venda) => v.status === 'finalizada' && saldoVenda(v) <= 0.009;

/** Valor do item já com a parte dele no desconto geral da venda */
export function totalLiquidoItem(v: Venda, i: ItemVenda) {
  const s = subtotal(v);
  return s > 0 ? totalItem(i) * (totalVenda(v) / s) : 0;
}

export type SituacaoVenda = 'orcamento' | 'aberta' | 'a_receber' | 'vencida' | 'paga' | 'cancelada';
export function situacaoVenda(v: Venda, hoje = dia()): SituacaoVenda {
  if (v.status !== 'finalizada') return v.status;
  if (quitada(v)) return 'paga';
  return v.pagamentos.some((p) => !p.recebido && p.vencimento && p.vencimento < hoje) ? 'vencida' : 'a_receber';
}

export function parcelar(valor: number, n: number, primeiroVencimento: string, forma: FormaPagamento): Pagamento[] {
  const base = Math.floor((valor * 100) / n + 1e-6) / 100;
  return Array.from({ length: n }, (_, i) => ({
    id: novoId(), forma, recebido: false, vencimento: somaMeses(primeiroVencimento, i),
    valor: i === n - 1 ? r2(valor - base * (n - 1)) : base,
  }));
}

/** Atualiza a data de quitação conforme os pagamentos marcados como recebidos */
export function comQuitacao(v: Venda): Venda {
  const datas = v.pagamentos.filter((p) => p.recebido && p.recebidoEm).map((p) => p.recebidoEm!).sort();
  return { ...v, quitadaEm: quitada(v) ? datas[datas.length - 1] ?? v.data : undefined };
}

export function problemasVenda(v: Venda): string | null {
  if (!v.itens.length) return 'Adicione pelo menos um item';
  if (v.itens.some((i) => !(i.qtd > 0))) return 'Há item com quantidade zerada';
  if (v.itens.some((i) => totalItem(i) < 0) || totalVenda(v) < 0) return 'O desconto é maior que o valor';
  const lancado = soma(v.pagamentos.map((p) => p.valor));
  if (Math.abs(lancado - totalVenda(v)) > 0.009) return `Os pagamentos somam ${moeda(lancado)}, mas a venda é de ${moeda(totalVenda(v))}`;
  if (!v.clienteId && v.pagamentos.some((p) => !p.recebido)) return 'Para vender a prazo, identifique o cliente';
  return null;
}

/** Fecha a venda: baixa o estoque (lote que vence primeiro), cria os retornos dos itens recorrentes e os pacotes */
export function finalizarVenda(venda: Venda, produtos: Map<string, Produto>, movimentos: Movimento[], agora: string, por: string): Operacao[] {
  const v = comQuitacao({ ...venda, status: 'finalizada', data: agora });
  const ops: Operacao[] = [{ colecao: 'vendas', dados: v }];
  const lotes = saldosPorLote(movimentos);
  const hoje = dia(agora);
  for (const i of v.itens) {
    const p = produtos.get(i.produtoId);
    if (!p) continue;
    const chave = `v-${v.id}-${i.id}`;
    if (p.controlaEstoque) {
      retirarDosLotes(lotes.get(p.id) ?? [], i.qtd).forEach((l, n) => ops.push({
        colecao: 'movimentos',
        dados: { id: `${chave}-${n}`, produtoId: p.id, tipo: 'venda', data: agora, qtd: -l.qtd, custoUnit: i.custo, lote: l.lote, validade: l.validade, vendaId: v.id, por },
      }));
    }
    const petId = i.petId ?? v.petId;
    // item que nasceu de uma aplicação registrada na ficha: o aviso de retorno já existe
    if (p.recorrenciaDias && petId && v.clienteId && !i.origem?.startsWith('prev:')) {
      const vezes = p.tipo === 'produto' ? Math.max(1, Math.round(i.qtd)) : 1;
      const saida = ops.find((o) => o.colecao === 'movimentos' && o.dados.id === `${chave}-0`);
      const mov = saida?.dados as Movimento | undefined;
      ops.push({
        colecao: 'preventivos',
        dados: {
          id: chave, clienteId: v.clienteId, petId, tipo: p.tipoRetorno ?? 'outro', grupo: p.grupoRetorno || p.nome, nome: p.nome, data: hoje,
          proximaEm: somaDias(hoje, p.recorrenciaDias * vezes), produtoId: p.id, vendaId: v.id, lote: mov?.lote, validade: mov?.validade, aplicadoPor: i.profissional,
        },
      });
    }
    if (p.sessoesPacote && v.clienteId) {
      ops.push({ colecao: 'pacotes', dados: { id: chave, clienteId: v.clienteId, petId, produtoId: p.id, nome: p.nome, sessoes: p.sessoesPacote * Math.max(1, Math.round(i.qtd)), usos: [], vendaId: v.id, data: hoje } });
    }
  }
  return ops;
}

/** Junta os itens ao ticket pendente do pet, ou abre um novo */
export function lancarNoTicket(vendas: Venda[], cliente: { id: string; nome: string }, petId: string, itens: Venda['itens'], por: string, agora: string): Venda {
  const aberto = vendas.find((v) => v.status === 'aberta' && v.petId === petId && v.clienteId === cliente.id && !v.internacaoId);
  return { ...(aberto ?? { id: novoId(), clienteId: cliente.id, clienteNome: cliente.nome, petId, data: agora, status: 'aberta' as const, desconto: 0, pagamentos: [], atendente: por, criadoEm: agora }), itens: [...(aberto?.itens ?? []), ...itens] };
}

/** Desfaz a venda: devolve ao estoque, cancela retornos e pacotes gerados por ela */
export function cancelarVenda(v: Venda, movimentos: Movimento[], preventivos: Preventivo[], pacotes: Pacote[], agora: string, por: string, motivo: string): Operacao[] {
  return [
    { colecao: 'vendas', dados: { ...v, status: 'cancelada', canceladaEm: agora, motivoCancelamento: motivo } },
    ...movimentos.filter((m) => m.vendaId === v.id && m.tipo === 'venda').map((m): Operacao => ({
      colecao: 'movimentos', dados: { ...m, id: `e-${m.id}`, tipo: 'estorno', data: agora, qtd: -m.qtd, por, obs: motivo },
    })),
    ...preventivos.filter((x) => x.vendaId === v.id && !x.cancelado).map((x): Operacao => ({ colecao: 'preventivos', dados: { ...x, cancelado: true } })),
    ...pacotes.filter((x) => x.vendaId === v.id && !x.cancelado).map((x): Operacao => ({ colecao: 'pacotes', dados: { ...x, cancelado: true } })),
  ];
}

// ───────── Estoque: o saldo é sempre a soma das movimentações, nunca um número editado
export const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function saldos(movimentos: Movimento[]) {
  const m = new Map<string, number>();
  for (const x of movimentos) m.set(x.produtoId, r3((m.get(x.produtoId) ?? 0) + x.qtd));
  return m;
}

export interface SaldoLote { lote?: string; validade?: string; qtd: number }
/** Saldo por lote, o que vence primeiro na frente */
export function saldosPorLote(movimentos: Movimento[]) {
  const m = new Map<string, Map<string, SaldoLote>>();
  for (const x of movimentos) {
    let p = m.get(x.produtoId);
    if (!p) m.set(x.produtoId, (p = new Map()));
    const k = x.lote ?? '';
    const l = p.get(k) ?? { lote: x.lote, validade: x.validade, qtd: 0 };
    l.qtd = r3(l.qtd + x.qtd);
    l.validade = l.validade ?? x.validade;
    p.set(k, l);
  }
  return new Map([...m].map(([id, ls]) => [id, [...ls.values()].sort((a, b) => (a.validade ?? '9999').localeCompare(b.validade ?? '9999'))]));
}

/** Divide uma saída entre os lotes, começando pelo que vence primeiro. O que passar do saldo sai sem lote. */
export function retirarDosLotes(lotes: SaldoLote[], qtd: number): SaldoLote[] {
  const out: SaldoLote[] = [];
  let falta = qtd;
  for (const l of lotes) {
    if (falta <= 0) break;
    if (!l.lote || l.qtd <= 0) continue;
    const usa = Math.min(falta, l.qtd);
    l.qtd = r3(l.qtd - usa);
    falta = r3(falta - usa);
    out.push({ lote: l.lote, validade: l.validade, qtd: usa });
  }
  if (falta > 0) out.push({ qtd: falta });
  return out;
}

export function lotesVencendo(movimentos: Movimento[], hoje: string, dias: number) {
  const ate = somaDias(hoje, dias);
  return [...saldosPorLote(movimentos)].flatMap(([produtoId, ls]) => ls.filter((l) => l.qtd > 0 && l.validade && l.validade <= ate).map((l) => ({ produtoId, ...l, dias: diasEntre(hoje, l.validade!) })))
    .sort((a, b) => a.dias - b.dias);
}

/** Sugestão de compra: consumo dos últimos 90 dias projetado para `cobertura` dias, mais o mínimo, menos o que há */
export function sugestaoCompra(produtos: Produto[], movimentos: Movimento[], hoje: string, cobertura = 30) {
  const sal = saldos(movimentos);
  const de = somaDias(hoje, -90);
  const uso = new Map<string, number>();
  const primeiro = new Map<string, string>();
  for (const m of movimentos) {
    const d = dia(m.data);
    if (!primeiro.has(m.produtoId) || d < primeiro.get(m.produtoId)!) primeiro.set(m.produtoId, d);
    if (d >= de && ['venda', 'uso_interno', 'estorno'].includes(m.tipo)) uso.set(m.produtoId, (uso.get(m.produtoId) ?? 0) - m.qtd);
  }
  return produtos.filter((p) => p.ativo && p.controlaEstoque).map((p) => {
    const saldo = sal.get(p.id) ?? 0;
    const janela = Math.min(90, Math.max(30, diasEntre(primeiro.get(p.id) ?? hoje, hoje)));
    const porDia = Math.max(0, uso.get(p.id) ?? 0) / janela;
    return { produto: p, saldo, porDia, duraDias: porDia > 0 ? Math.max(0, Math.floor(saldo / porDia)) : undefined, comprar: Math.max(0, Math.ceil(porDia * cobertura + p.estoqueMinimo - saldo)) };
  }).filter((x) => x.comprar > 0 && (x.saldo <= x.produto.estoqueMinimo || (x.duraDias ?? 999) < cobertura))
    .sort((a, b) => (a.duraDias ?? 999) - (b.duraDias ?? 999));
}

// ───────── Retornos (vacina, vermífugo, carrapaticida, medicamento contínuo, ração, banho...)
export interface Retorno { prev: Preventivo; pet: Pet; cliente: Cliente; dias: number; ultimoContato?: string }

const chaveGrupo = (p: Preventivo) => `${p.petId}|${p.grupo.trim().toLowerCase()}`;

/** Só a aplicação mais recente de cada grupo conta: renovou, o aviso antigo some sozinho */
export function ultimosPorGrupo(preventivos: Preventivo[]) {
  const m = new Map<string, Preventivo>();
  for (const p of preventivos) {
    if (p.cancelado) continue;
    const a = m.get(chaveGrupo(p));
    if (!a || p.data > a.data || (p.data === a.data && (p.proximaEm ?? '') > (a.proximaEm ?? ''))) m.set(chaveGrupo(p), p);
  }
  return [...m.values()];
}

export function retornos(preventivos: Preventivo[], pets: Map<string, Pet>, clientes: Map<string, Cliente>, hoje: string): Retorno[] {
  const out: Retorno[] = [];
  for (const prev of ultimosPorGrupo(preventivos)) {
    if (!prev.proximaEm || prev.dispensado) continue;
    const pet = pets.get(prev.petId);
    const cliente = pet && clientes.get(pet.clienteId);
    if (!pet || !cliente || pet.obitoEm) continue;
    const contatos = prev.contatos ?? [];
    out.push({ prev, pet, cliente, dias: diasEntre(hoje, prev.proximaEm), ultimoContato: contatos[contatos.length - 1]?.data });
  }
  return out.sort((a, b) => a.dias - b.dias);
}

// ───────── Clientes que sumiram
export interface FontesVisita {
  vendas: Venda[];
  atendimentos: Atendimento[];
  agendamentos: Agendamento[];
  preventivos: Preventivo[];
  internacoes: { clienteId?: string; dataEntrada: string; alta?: { data: string }; status: string }[];
}

export function ultimasVisitas(clientes: Cliente[], f: FontesVisita) {
  const m = new Map<string, string>();
  const v = (id: string | undefined | null, d: string | undefined) => {
    if (id && d && dia(d) > (m.get(id) ?? '')) m.set(id, dia(d));
  };
  clientes.forEach((c) => v(c.id, c.ultimaVisitaAntiga));
  // mensalidade do plano não é visita
  f.vendas.forEach((x) => x.status === 'finalizada' && !x.assinaturaId && v(x.clienteId, x.data));
  f.atendimentos.forEach((x) => v(x.clienteId, x.data));
  f.agendamentos.forEach((x) => x.status === 'concluido' && v(x.clienteId, x.inicio));
  f.preventivos.forEach((x) => !x.cancelado && v(x.clienteId, x.data));
  f.internacoes.forEach((x) => v(x.clienteId, x.alta?.data ?? x.dataEntrada));
  return m;
}

export interface Sumido { cliente: Cliente; pets: Pet[]; ultima?: string; dias?: number; gasto: number; ultimoContato?: string }

/** Clientes sem visita há `limite` dias ou mais. Quem tem horário marcado, está internado ou só tem pets falecidos fica de fora. */
export function clientesSumidos(clientes: Cliente[], pets: Pet[], f: FontesVisita, limite: number, hoje: string): Sumido[] {
  const visitas = ultimasVisitas(clientes, f);
  const comHorario = new Set(f.agendamentos.filter((a) => ['agendado', 'confirmado', 'chegou', 'em_atendimento'].includes(a.status) && dia(a.inicio) >= hoje).map((a) => a.clienteId));
  f.internacoes.forEach((i) => i.status === 'internado' && i.clienteId && comHorario.add(i.clienteId));
  const petsDe = agrupar(pets, (p) => p.clienteId);
  const gasto = new Map<string, number>();
  f.vendas.forEach((v) => v.status === 'finalizada' && v.clienteId && gasto.set(v.clienteId, (gasto.get(v.clienteId) ?? 0) + totalVenda(v)));
  const out: Sumido[] = [];
  for (const cliente of clientes) {
    if (comHorario.has(cliente.id)) continue;
    const meus = petsDe.get(cliente.id) ?? [];
    if (meus.length && meus.every((p) => p.obitoEm)) continue;
    const ultima = visitas.get(cliente.id);
    const dias = diasEntre(ultima ?? dia(cliente.criadoEm), hoje);
    if (dias < limite) continue;
    const contatos = cliente.contatos ?? [];
    out.push({ cliente, pets: meus.filter((p) => !p.obitoEm), ultima, dias: ultima ? dias : undefined, gasto: r2(gasto.get(cliente.id) ?? 0), ultimoContato: contatos[contatos.length - 1]?.data });
  }
  return out.sort((a, b) => b.gasto - a.gasto || (b.dias ?? 0) - (a.dias ?? 0));
}

export function agrupar<T>(l: T[], chave: (x: T) => string | undefined) {
  const m = new Map<string, T[]>();
  for (const x of l) {
    const k = chave(x);
    if (k === undefined) continue;
    const g = m.get(k);
    if (g) g.push(x);
    else m.set(k, [x]);
  }
  return m;
}

// ───────── Internação
const fim8 = (t?: string) => { const d = (t ?? '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-8) : ''; };

/** Liga a internação ao cadastro da clínica: acha o cliente e o pet que já existem ou cria os que faltam */
export function cadastroDaInternacao(p: Paciente, clientes: Cliente[], pets: Pet[], agora: string): { ops: Operacao[]; clienteId: string; petId: string } {
  const ops: Operacao[] = [];
  const doc = (p.tutor.cpf ?? '').replace(/\D/g, '');
  const tel = fim8(p.tutor.telefone);
  const nome = normalizar(p.tutor.nome.trim());
  let c = clientes.find((x) => (doc.length >= 11 && x.cpfCnpj?.replace(/\D/g, '') === doc)
    || (tel && fim8(x.telefone) === tel && normalizar(x.nome).split(' ')[0] === nome.split(' ')[0])
    || (!tel && normalizar(x.nome.trim()) === nome));
  if (!c) {
    c = { id: novoId(), nome: p.tutor.nome.trim(), telefone: p.tutor.telefone, email: p.tutor.email || undefined, cpfCnpj: p.tutor.cpf || undefined, logradouro: p.tutor.endereco || undefined, criadoEm: agora };
    ops.push({ colecao: 'clientes', dados: c });
  }
  const dono = c.id;
  let pet = pets.find((x) => x.clienteId === dono && normalizar(x.nome.trim()) === normalizar(p.nome.trim()));
  const peso = { id: novoId(), data: p.dataEntrada, kg: p.peso };
  if (!pet) {
    pet = { id: novoId(), clienteId: dono, nome: p.nome, especie: p.especie, raca: p.raca, sexo: p.sexo, castrado: p.castrado, pelagem: p.pelagem || undefined, microchip: p.microchip || undefined, alergias: p.alergias || undefined, pesos: p.peso ? [peso] : [], criadoEm: agora, obitoEm: p.status === 'obito' && p.alta ? dia(p.alta.data) : undefined };
    ops.push({ colecao: 'pets', dados: pet });
  }
  return { ops, clienteId: dono, petId: pet.id };
}

/** Diárias até agora: cada 24 h começadas conta uma, com 1 h de tolerância */
export const diarias = (entrada: string, saida: string) => Math.max(1, Math.ceil((new Date(saida).getTime() - new Date(entrada).getTime() - 3600_000) / 86400_000));

// ───────── Caixa e financeiro
/** Dinheiro que deveria estar na gaveta */
export function caixaEsperado(c: Caixa, vendas: Venda[]) {
  const dinheiro = vendas.filter((v) => v.status === 'finalizada').flatMap((v) => v.pagamentos).filter((p) => p.recebido && p.caixaId === c.id && p.forma === 'dinheiro').map((p) => p.valor);
  return soma([c.valorInicial, ...dinheiro, ...c.movimentos.map((m) => (m.tipo === 'suprimento' ? m.valor : -m.valor))]);
}

export function recebidoNoCaixa(c: Caixa, vendas: Venda[]) {
  const m = new Map<FormaPagamento, number>();
  vendas.filter((v) => v.status === 'finalizada').flatMap((v) => v.pagamentos).forEach((p) => p.recebido && p.caixaId === c.id && m.set(p.forma, r2((m.get(p.forma) ?? 0) + p.valor)));
  return m;
}

export interface Recebimento { venda: Venda; pagamento: Pagamento }
export const pagamentosDe = (vendas: Venda[]): Recebimento[] => vendas.filter((v) => v.status === 'finalizada').flatMap((venda) => venda.pagamentos.map((pagamento) => ({ venda, pagamento })));
export const contasReceber = (vendas: Venda[]) => pagamentosDe(vendas).filter((x) => !x.pagamento.recebido).sort((a, b) => (a.pagamento.vencimento ?? '').localeCompare(b.pagamento.vencimento ?? ''));

export const taxaDe = (p: Pagamento) => r2((p.valor * (p.taxaPct ?? 0)) / 100);

/** Demonstrativo do período pela data da venda e pelo vencimento das despesas */
export function demonstrativo(vendas: Venda[], lancamentos: Lancamento[], de: string, ate: string) {
  const vs = vendas.filter((v) => v.status === 'finalizada' && dentro(v.data, de, ate));
  const porTipo = (t: 'produto' | 'servico') => soma(vs.flatMap((v) => v.itens.filter((i) => i.tipo === t).map((i) => totalLiquidoItem(v, i))));
  const produtos = porTipo('produto');
  const servicos = porTipo('servico');
  const cmv = soma(vs.flatMap((v) => v.itens.map((i) => i.custo * i.qtd)));
  const taxas = soma(vs.flatMap((v) => v.pagamentos.map(taxaDe)));
  const ls = lancamentos.filter((l) => dentro(l.vencimento, de, ate));
  const outras = soma(ls.filter((l) => l.tipo === 'receita').map((l) => l.valor));
  // a mercadoria comprada entra pelo custo do que foi vendido (CMV); o boleto dela não entra de novo como despesa
  const desp = ls.filter((l) => l.tipo === 'despesa' && !l.compraId);
  const despesas = [...agrupar(desp, (l) => l.categoria)].map(([categoria, x]) => ({ categoria, valor: soma(x.map((l) => l.valor)) })).sort((a, b) => b.valor - a.valor);
  const receita = r2(produtos + servicos + outras);
  const totalDespesas = soma(despesas.map((d) => d.valor));
  return { vendas: vs.length, produtos, servicos, outras, receita, cmv, taxas, margem: r2(receita - cmv - taxas), despesas, totalDespesas, resultado: r2(receita - cmv - taxas - totalDespesas) };
}

/** Entradas e saídas de dinheiro por dia (o que de fato foi recebido e pago) */
export function fluxoCaixa(vendas: Venda[], lancamentos: Lancamento[], de: string, ate: string) {
  const m = new Map<string, { entrou: number; saiu: number }>();
  const add = (d: string | undefined, k: 'entrou' | 'saiu', v: number) => {
    if (!dentro(d, de, ate)) return;
    const x = m.get(dia(d!)) ?? { entrou: 0, saiu: 0 };
    x[k] = r2(x[k] + v);
    m.set(dia(d!), x);
  };
  pagamentosDe(vendas).forEach(({ pagamento: p }) => p.recebido && add(p.recebidoEm, 'entrou', p.valor - taxaDe(p)));
  lancamentos.forEach((l) => l.pagoEm && add(l.pagoEm, l.tipo === 'receita' ? 'entrou' : 'saiu', l.valor));
  return [...m].map(([data, x]) => ({ data, ...x })).sort((a, b) => a.data.localeCompare(b.data));
}

/** Faixa que valia no dia da venda */
const faixaEm = (c: ComissaoFuncionario | undefined, d: string) => c?.faixas.filter((f) => f.desde <= d).sort((a, b) => b.desde.localeCompare(a.desde))[0];
/** % do funcionário para o tipo de serviço; sem ela, a % geral dele; sem ela, a do cadastro do item */
export function pctComissao(item: ItemVenda, categoria: string | undefined, c: ComissaoFuncionario | undefined, d: string) {
  const f = faixaEm(c, d);
  return (categoria !== undefined ? f?.categorias[categoria] : undefined) ?? f?.padrao ?? item.comissaoPct ?? 0;
}
/** Troca a comissão a partir de uma data. O que valia antes dela continua valendo para as vendas antigas. */
export function mudarComissao(c: ComissaoFuncionario | undefined, id: string, nomes: (string | undefined)[], f: FaixaComissao, agora: string): ComissaoFuncionario {
  return { id, criadoEm: c?.criadoEm ?? agora, nomes: [...new Set([...nomes, ...(c?.nomes ?? [])].filter((n): n is string => !!n))], faixas: [...(c?.faixas ?? []).filter((x) => x.desde < f.desde), f] };
}

/** Comissão é devida quando a venda é quitada, sobre o valor já com descontos */
export function comissoes(vendas: Venda[], de: string, ate: string, regras: ComissaoFuncionario[] = [], produtos: Map<string, Produto> = new Map()) {
  const porNome = new Map(regras.flatMap((c) => c.nomes.map((n) => [n, c] as const)));
  // quem usa o nome hoje vale mais que quem usou no passado
  regras.forEach((c) => porNome.set(c.nomes[0], c));
  const m = new Map<string, { profissional: string; base: number; comissao: number; itens: { venda: Venda; item: ItemVenda; pct: number; base: number; comissao: number }[] }>();
  for (const v of vendas) {
    if (!quitada(v) || !dentro(v.quitadaEm, de, ate)) continue;
    for (const item of v.itens) {
      if (!item.profissional) continue;
      const regra = porNome.get(item.profissional);
      const profissional = regra?.nomes[0] ?? item.profissional;
      const pct = pctComissao(item, produtos.get(item.produtoId)?.categoria, regra, dia(v.data));
      if (!pct) continue;
      const base = r2(totalLiquidoItem(v, item));
      const comissao = r2((base * pct) / 100);
      const x = m.get(profissional) ?? { profissional, base: 0, comissao: 0, itens: [] };
      x.base = r2(x.base + base);
      x.comissao = r2(x.comissao + comissao);
      x.itens.push({ venda: v, item, pct, base, comissao });
      m.set(profissional, x);
    }
  }
  return [...m.values()].sort((a, b) => b.comissao - a.comissao);
}

// ───────── Conferência do cadastro de pessoas
export function anosCompletos(nascimento: string, hoje = dia()) {
  return +hoje.slice(0, 4) - +nascimento.slice(0, 4) - (hoje.slice(5) < nascimento.slice(5) ? 1 : 0);
}
export const MAIORIDADE = 18;
export const menorDeIdade = (nascimento?: string, hoje = dia()) => !!nascimento && anosCompletos(nascimento, hoje) < MAIORIDADE;

export interface Conferencia { id: 'cpf' | 'repetido' | 'nascimento' | 'idade'; r: string; ok: boolean | undefined; erro?: string }
/** Lista de conferência do cadastro: ok = undefined enquanto falta informação */
export function conferirCadastro(f: Partial<Cliente>, clientes: Cliente[], id: string, hoje = dia()): Conferencia[] {
  const doc = (f.cpfCnpj ?? '').replace(/\D/g, '');
  const valido = doc.length === 11 && documentoValido(doc);
  const outro = valido ? clientes.find((c) => c.id !== id && (c.cpfCnpj ?? '').replace(/\D/g, '') === doc) : undefined;
  const nasc = f.nascimento || undefined;
  const dataOk = !!nasc && nasc <= hoje && anosCompletos(nasc, hoje) <= 120;
  const anos = dataOk ? anosCompletos(nasc, hoje) : 0;
  return [
    { id: 'cpf', r: 'CPF válido', ok: doc ? valido : undefined, erro: doc && !valido ? 'CPF inválido: confira os números' : 'Informe o CPF' },
    { id: 'repetido', r: outro ? `CPF já cadastrado: ${outro.nome}` : 'CPF ainda não cadastrado', ok: valido ? !outro : undefined, erro: outro && `Este CPF já está no cadastro de ${outro.nome}` },
    { id: 'nascimento', r: 'Data de nascimento', ok: nasc ? dataOk : undefined, erro: nasc ? 'Confira a data de nascimento' : 'Informe a data de nascimento' },
    { id: 'idade', r: dataOk ? (anos >= MAIORIDADE ? `Maior de idade (${anos} anos)` : `Menor de idade (${anos} anos): cadastro bloqueado`) : 'Maior de idade', ok: dataOk ? anos >= MAIORIDADE : undefined, erro: 'Cadastro bloqueado: o cliente é menor de idade. Cadastre o responsável.' },
  ];
}

/** Produtos e serviços mais vendidos com a classe ABC (A = 80% do faturamento, B = até 95%) */
export function rankingItens(vendas: Venda[], de: string, ate: string) {
  const m = new Map<string, { produtoId: string; nome: string; tipo: string; qtd: number; total: number; lucro: number }>();
  for (const v of vendas) {
    if (v.status !== 'finalizada' || !dentro(v.data, de, ate)) continue;
    for (const i of v.itens) {
      const x = m.get(i.produtoId) ?? { produtoId: i.produtoId, nome: i.nome, tipo: i.tipo, qtd: 0, total: 0, lucro: 0 };
      const t = totalLiquidoItem(v, i);
      x.qtd = r3(x.qtd + i.qtd);
      x.total += t;
      x.lucro += t - i.custo * i.qtd;
      m.set(i.produtoId, x);
    }
  }
  const l = [...m.values()].sort((a, b) => b.total - a.total);
  const tudo = l.reduce((s, x) => s + x.total, 0);
  let ac = 0;
  return l.map((x) => {
    const classe = tudo === 0 || ac / tudo < 0.8 ? 'A' : ac / tudo < 0.95 ? 'B' : 'C';
    ac += x.total;
    return { ...x, total: r2(x.total), lucro: r2(x.lucro), classe };
  });
}

/** Entrada de mercadoria: movimenta o estoque, atualiza o custo e gera as contas a pagar */
export function registrarCompra(c: Compra, produtos: Map<string, Produto>, parcelas: { vencimento: string; valor: number }[], agora: string): Operacao[] {
  const ops: Operacao[] = [{ colecao: 'compras', dados: c }];
  const custos = new Map<string, Produto>();
  c.itens.forEach((i, n) => {
    ops.push({ colecao: 'movimentos', dados: { id: `c-${c.id}-${n}`, produtoId: i.produtoId, tipo: 'entrada', data: agora, qtd: i.qtd, custoUnit: i.custoUnit, lote: i.lote, validade: i.validade, compraId: c.id, por: c.por } });
    const p = produtos.get(i.produtoId);
    if (p) custos.set(p.id, { ...p, custo: r2(i.custoUnit) });
  });
  custos.forEach((p) => ops.push({ colecao: 'produtos', dados: p }));
  parcelas.forEach((x, n) => ops.push({
    colecao: 'lancamentos',
    dados: { id: `c-${c.id}-${n}`, tipo: 'despesa', descricao: `${c.fornecedorNome}${c.numeroNota ? ` — NF ${c.numeroNota}` : ''}${parcelas.length > 1 ? ` (${n + 1}/${parcelas.length})` : ''}`, categoria: 'Fornecedores', valor: x.valor, vencimento: x.vencimento, fornecedorId: c.fornecedorId, compraId: c.id },
  }));
  return ops;
}

// ───────── Texto
export const moeda = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export function numero(s: string | number | undefined): number {
  if (typeof s === 'number') return s;
  const t = (s ?? '').replace(/[^\d,.-]/g, '');
  // vírgula decimal brasileira; ponto só é decimal quando não há vírgula e não parece separador de milhar
  const n = parseFloat(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
  return Number.isFinite(n) ? n : 0;
}

export function documentoValido(d: string) {
  const n = d.replace(/\D/g, '');
  if (/^(\d)\1+$/.test(n)) return false;
  const dv = (base: string, pesos: number[]) => {
    const r = [...base].reduce((s, c, i) => s + +c * pesos[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  if (n.length === 11) return dv(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) === +n[9] && dv(n.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === +n[10];
  if (n.length === 14) return dv(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === +n[12] && dv(n.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === +n[13];
  return false;
}

// ───────── Serviços da clínica, do pet shop e produtos
export type GrupoItem = 'clinica' | 'produto' | 'petshop';
export const GRUPOS_ITEM: Record<GrupoItem, string> = { clinica: 'Serviços clínica', produto: 'Produtos', petshop: 'Serviços pet shop' };
export function grupoItem(p: Pick<Produto, 'tipo' | 'categoria' | 'tipoRetorno'>): GrupoItem {
  if (p.tipo === 'produto') return 'produto';
  return p.tipoRetorno === 'banho' || /banho|tosa|pet ?shop|estetica|hotel|creche|taxi/.test(normalizar(p.categoria)) ? 'petshop' : 'clinica';
}

/** Quem mais gastou no período, pela data da venda */
export function clientesQueMaisGastaram(vendas: Venda[], de: string, ate: string) {
  const m = new Map<string, { clienteId: string; nome: string; tickets: number; total: number }>();
  for (const v of vendas) {
    if (v.status !== 'finalizada' || !v.clienteId || !dentro(v.data, de, ate)) continue;
    const x = m.get(v.clienteId) ?? { clienteId: v.clienteId, nome: v.clienteNome, tickets: 0, total: 0 };
    x.tickets++;
    x.total = r2(x.total + totalVenda(v));
    m.set(v.clienteId, x);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

/** Tickets fechados agrupados por mês (AAAA-MM) ou por dia, sem as mensalidades do plano */
export function ticketMedio(vendas: Venda[], de: string, ate: string, por: 'mes' | 'dia') {
  const m = new Map<string, { quando: string; tickets: number; total: number }>();
  for (const v of vendas) {
    if (v.status !== 'finalizada' || v.assinaturaId || !dentro(v.data, de, ate)) continue;
    const quando = por === 'mes' ? dia(v.data).slice(0, 7) : dia(v.data);
    const x = m.get(quando) ?? { quando, tickets: 0, total: 0 };
    x.tickets++;
    x.total = r2(x.total + totalVenda(v));
    m.set(quando, x);
  }
  return [...m.values()].map((x) => ({ ...x, medio: r2(x.total / x.tickets) })).sort((a, b) => b.quando.localeCompare(a.quando));
}

export const bloqueioDe = <B extends { de: string; ate: string }>(bloqueios: B[], d: string) => bloqueios.find((b) => d >= b.de && d <= b.ate);

/** Valor em reais escrito por extenso, para recibos */
export function porExtenso(valor: number): string {
  const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const ate999 = (n: number): string => {
    if (n === 100) return 'cem';
    const r = n % 100;
    return [C[Math.floor(n / 100)], r < 20 ? U[r] : [D[Math.floor(r / 10)], U[r % 10]].filter(Boolean).join(' e ')].filter(Boolean).join(' e ');
  };
  const inteiro = (n: number): string => {
    if (n < 1000) return ate999(n);
    if (n >= 1_000_000) { const mi = Math.floor(n / 1_000_000); const r = n % 1_000_000; return `${inteiro(mi)} ${mi === 1 ? 'milhão' : 'milhões'}${r ? `${r < 100 || (r < 1000 && r % 100 === 0) ? ' e' : ','} ${inteiro(r)}` : ' de'}`; }
    const mil = Math.floor(n / 1000);
    const r = n % 1000;
    return `${mil === 1 ? 'mil' : `${ate999(mil)} mil`}${r ? `${r < 100 || r % 100 === 0 ? ' e' : ''} ${ate999(r)}` : ''}`;
  };
  const cent = Math.round(Math.abs(valor) * 100);
  const [reais, c] = [Math.floor(cent / 100), cent % 100];
  const partes = [reais && `${inteiro(reais)} ${reais === 1 ? 'real' : 'reais'}`, c && `${ate999(c)} ${c === 1 ? 'centavo' : 'centavos'}`].filter(Boolean);
  return partes.join(' e ') || 'zero real';
}
