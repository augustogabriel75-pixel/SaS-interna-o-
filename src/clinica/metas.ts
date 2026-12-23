/** Metas de faturamento: cálculo da meta realista e do ritmo do mês. Coberto por metas.test.ts */
import { dia, r2, soma, somaDias, somaMeses, totalVenda } from './regras';
import type { ConfigGestao, Meta, Operacao, Venda } from './tipos';

export const mesDe = (d: string) => d.slice(0, 7);
export const somaMes = (mes: string, n: number) => mesDe(somaMeses(`${mes}-01`, n));
const fimDoMes = (mes: string) => somaDias(`${somaMes(mes, 1)}-01`, -1);
const prender = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const media = (l: number[]) => soma(l) / l.length;

export interface MesFaturado {
  sistema: number;
  fora: number;
  total: number;
  /** o mês todo está registrado: ou foi usado aqui desde o começo, ou alguém informou o que faltava */
  completo: boolean;
}

/** Tudo o que foi vendido em cada mês (com mensalidades), mais o que foi informado como vendido fora daqui */
export function faturamentoMensal(vendas: Venda[], metas: Meta[]) {
  const m = new Map<string, MesFaturado>();
  let inicio = '';
  const mes = (k: string) => { let x = m.get(k); if (!x) m.set(k, (x = { sistema: 0, fora: 0, total: 0, completo: false })); return x; };
  for (const v of vendas) {
    if (v.status !== 'finalizada') continue;
    const d = dia(v.data);
    mes(mesDe(d)).sistema += totalVenda(v);
    // mensalidade de plano pode ser de antes de a clínica usar o sistema
    if (!v.assinaturaId && (!inicio || d < inicio)) inicio = d;
  }
  metas.forEach((k) => { if (k.foraDoSistema) mes(k.id).fora = k.foraDoSistema; });
  m.forEach((x, k) => { x.sistema = r2(x.sistema); x.total = r2(x.sistema + x.fora); x.completo = x.fora > 0 || (!!inicio && inicio <= `${k}-07`); });
  return m;
}

/** Segunda a sábado, menos as datas bloqueadas na agenda */
export function diasAbertos(de: string, ate: string, bloqueios: ConfigGestao['bloqueios'] = []) {
  let n = 0;
  for (let d = de; d <= ate; d = somaDias(d, 1)) if (new Date(`${d}T12:00Z`).getUTCDay() !== 0 && !bloqueios.some((b) => d >= b.de && d <= b.ate)) n++;
  return n;
}

export interface Ritmo { faturado: number; diasTotal: number; diasPassados: number; diasRestantes: number; projecao: number }
/** Onde o mês está hoje e onde termina se continuar neste ritmo */
export function ritmoDoMes(mes: string, fat: Map<string, MesFaturado>, hoje: string, bloqueios: ConfigGestao['bloqueios'] = []): Ritmo {
  const de = `${mes}-01`;
  const ate = fimDoMes(mes);
  const faturado = fat.get(mes)?.total ?? 0;
  const diasTotal = diasAbertos(de, ate, bloqueios);
  const diasPassados = hoje < de ? 0 : diasAbertos(de, hoje > ate ? ate : hoje, bloqueios);
  const diasRestantes = hoje > ate ? 0 : diasAbertos(hoje < de ? de : hoje, ate, bloqueios);
  return { faturado, diasTotal, diasPassados, diasRestantes, projecao: hoje > ate || !diasPassados ? faturado : r2((faturado / diasPassados) * diasTotal) };
}

export interface Sugestao { valor: number; base: number; crescimento: number; sazonal: number; usados: { mes: string; valor: number; projetado: boolean }[] }
/**
 * Meta realista: média dos três últimos meses (o mais recente pesa mais), ajustada pela época do ano quando há
 * o mesmo mês do ano anterior, com crescimento de 3% a 10% conforme a clínica vem crescendo.
 * Nunca passa de 15% acima do melhor mês.
 */
export function sugerirMeta(mes: string, fat: Map<string, MesFaturado>, hoje: string, bloqueios: ConfigGestao['bloqueios'] = []): Sugestao | undefined {
  const atual = mesDe(hoje);
  const valorDe = (k: string): { mes: string; valor: number; projetado: boolean } | undefined => {
    const x = fat.get(k);
    if (!x?.completo || !(x.total > 0) || k > atual) return undefined;
    if (k < atual) return { mes: k, valor: x.total, projetado: false };
    // o mês em andamento só entra quando já dá para projetar o fechamento
    const r = ritmoDoMes(k, fat, hoje, bloqueios);
    return r.diasPassados >= r.diasTotal * 0.4 ? { mes: k, valor: r.projecao, projetado: true } : undefined;
  };
  const antes = (k: string, n: number) => Array.from({ length: n }, (_, i) => valorDe(somaMes(k, -i - 1))).filter((x) => x !== undefined);
  const seis = antes(mes, 6);
  const usados = seis.slice(0, 3);
  if (!usados.length) return undefined;
  const pesos = [3, 2, 1];
  const base = usados.reduce((s, x, i) => s + x.valor * pesos[i], 0) / usados.reduce((s, _, i) => s + pesos[i], 0);
  const anteriores = seis.slice(3);
  const tendencia = anteriores.length ? media(usados.map((x) => x.valor)) / media(anteriores.map((x) => x.valor)) - 1 : 0;
  const crescimento = prender(tendencia / 2, 0.03, 0.1);
  const anoPassado = valorDe(somaMes(mes, -12));
  const vizinhos = antes(somaMes(mes, -12), 3);
  const sazonal = anoPassado && vizinhos.length >= 2 ? prender(anoPassado.valor / media(vizinhos.map((x) => x.valor)), 0.8, 1.25) : 1;
  const melhor = Math.max(...[...fat.keys()].map((k) => valorDe(k)?.valor ?? 0));
  const bruto = Math.min(base * sazonal * (1 + crescimento), melhor * 1.15);
  const passo = bruto >= 5000 ? 100 : bruto >= 500 ? 50 : 10;
  return { valor: Math.max(passo, Math.round(bruto / passo) * passo), base: r2(base), crescimento, sazonal, usados };
}

/** No começo de cada mês fixa a meta calculada, para ela não mudar no meio do caminho. Não mexe em meta já definida. */
export function fixarMetaDoMes(metas: Map<string, Meta>, fat: Map<string, MesFaturado>, hoje: string, agora: string, bloqueios: ConfigGestao['bloqueios'] = []): Operacao[] {
  const mes = mesDe(hoje);
  const m = metas.get(mes);
  if (m?.valor) return [];
  const passados = new Map([...fat].filter(([k]) => k < mes));
  const s = sugerirMeta(mes, passados, hoje, bloqueios);
  return s ? [{ colecao: 'metas', dados: { ...m, id: mes, valor: s.valor, automatica: true, criadoEm: m?.criadoEm ?? agora } }] : [];
}
