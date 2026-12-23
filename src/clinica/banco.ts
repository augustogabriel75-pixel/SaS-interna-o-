/**
 * Banco local da gestão da clínica: guarda tudo no aparelho, funciona sem internet e envia em lotes.
 * Cada gravação é um lote indivisível (venda + estoque + retorno entram juntos ou não entram).
 * Quando outra pessoa altera o mesmo documento, as alterações pendentes são refeitas em cima da versão nova.
 */
import { mesclar } from '../lib/merge';
import { COLECOES, type Colecao, type Colecoes, type Meta, type Operacao } from './tipos';

export interface Linha { colecao: Colecao; id: string; versao: number; base?: unknown; dados: unknown; excluido?: boolean }
export interface LinhaServidor { colecao: Colecao; id: string; versao: number; dados: unknown; excluido: boolean; atualizado_em?: string }
interface OpFila { colecao: Colecao; id: string; dados: unknown; excluido: boolean }
export interface Lote { id: string; ops: OpFila[] }

export interface Guarda {
  ler: () => Promise<{ linhas: Linha[]; lotes: Lote[]; cursor?: string }>;
  salvar: (linhas: Linha[], removidas: string[], lotes: Lote[], lotesRemovidos: string[], cursor?: string) => Promise<void>;
}

export type RespostaEnvio =
  | { tipo: 'ok'; registros: LinhaServidor[] }
  | { tipo: 'conflito'; registros: LinhaServidor[] }
  | { tipo: 'rede' }
  | { tipo: 'recusado'; motivo: string };

export interface Servidor {
  enviar: (ops: (OpFila & { versao: number })[]) => Promise<RespostaEnvio>;
  /** devolve só o que mudou desde o cursor */
  buscar: (cursor: string | undefined, receber: (l: LinhaServidor[], cursor: string) => void) => Promise<boolean>;
}

const chave = (c: string, id: string) => `${c}:${id}`;
const copia = <T,>(x: T): T => (x === undefined ? x : (JSON.parse(JSON.stringify(x)) as T));

export class Banco {
  private linhas = new Map<string, Linha>();
  private lotes: Lote[] = [];
  private cursor?: string;
  private listas = new Map<Colecao, unknown[]>();
  private mapas = new Map<Colecao, Map<string, unknown>>();
  private ouvintes = new Set<() => void>();
  private sujas = new Set<string>();
  private lotesNovos = new Map<string, Lote>();
  private lotesFeitos = new Set<string>();
  private timer?: ReturnType<typeof setTimeout>;
  private enviando = false;
  versaoTela = 0;
  pronto = false;

  constructor(
    private guarda: Guarda,
    private servidor: Servidor | null,
    private avisos: {
      erro: (motivo: string) => void;
      /** chamado quando o servidor confirma um lote */
      confirmado?: (ops: { colecao: Colecao; dados: unknown }[]) => void;
      /** modo demonstração: faz o papel do servidor (número da venda, nota simulada) */
      completar?: (ops: Operacao[], banco: Banco) => Operacao[];
    },
  ) {}

  async abrir() {
    try {
      const { linhas, lotes, cursor } = await this.guarda.ler();
      linhas.forEach((l) => this.linhas.set(chave(l.colecao, l.id), l));
      this.lotes = lotes.sort((a, b) => a.id.localeCompare(b.id));
      this.cursor = cursor;
    } catch {
      /* aparelho sem armazenamento: segue só com a memória */
    }
    this.pronto = true;
    this.mudou(COLECOES);
  }

  // ───────── leitura
  lista<C extends Colecao>(c: C): Colecoes[C][] {
    let l = this.listas.get(c);
    if (!l) this.listas.set(c, (l = [...this.mapa(c).values()]));
    return l as Colecoes[C][];
  }
  mapa<C extends Colecao>(c: C): Map<string, Colecoes[C]> {
    if (!this.mapas.size) COLECOES.forEach((x) => this.mapas.set(x, new Map()));
    return this.mapas.get(c) as Map<string, Colecoes[C]>;
  }
  get pendentes() { return this.lotes.length; }
  assinar = (f: () => void) => { this.ouvintes.add(f); return () => { this.ouvintes.delete(f); }; };

  private mudou(cs: Iterable<Colecao>) {
    for (const c of new Set(cs)) {
      const m = new Map<string, unknown>();
      for (const l of this.linhas.values()) if (l.colecao === c && !l.excluido) m.set(l.id, l.dados);
      this.mapa(c);
      this.mapas.set(c, m);
      this.listas.delete(c);
    }
    this.versaoTela++;
    this.ouvintes.forEach((f) => f());
  }

  // ───────── gravação
  gravar(ops: Operacao[]) {
    if (!ops.length) return;
    if (!this.servidor && this.avisos.completar) ops = this.avisos.completar(ops, this);
    const lote: Lote = { id: `${Date.now().toString().padStart(15, '0')}-${crypto.randomUUID()}`, ops: ops.map((o) => ({ colecao: o.colecao, id: o.dados.id, dados: copia(o.dados), excluido: !!o.excluir })) };
    for (const o of lote.ops) {
      const k = chave(o.colecao, o.id);
      const l = this.linhas.get(k) ?? { colecao: o.colecao, id: o.id, versao: 0, dados: undefined };
      this.linhas.set(k, { ...l, dados: o.dados, excluido: o.excluido });
      this.sujas.add(k);
    }
    if (this.servidor) {
      this.lotes.push(lote);
      this.lotesNovos.set(lote.id, lote);
    }
    this.mudou(lote.ops.map((o) => o.colecao));
    this.salvarJa();
    void this.enviar();
  }

  /** Recebe uma versão do servidor e refaz por cima dela o que ainda não foi enviado */
  private aplicar(s: LinhaServidor, confirmado?: unknown) {
    const k = chave(s.colecao, s.id);
    const l = this.linhas.get(k);
    if (l && s.versao <= l.versao && confirmado === undefined) return false;
    const pendentes = this.lotes.flatMap((x) => x.ops).filter((o) => o.colecao === s.colecao && o.id === s.id);
    if (!l && s.excluido && !pendentes.length) return false;
    const maisNova = l && l.versao > s.versao ? { versao: l.versao, dados: l.base, excluido: l.excluido } : s;
    let antes = confirmado ?? l?.base;
    let atual = maisNova.dados;
    let excluido = !!maisNova.excluido;
    for (const o of pendentes) {
      // mensalidade criada em dois aparelhos: vale a que chegou primeiro, que já pode ter sido paga ou cancelada
      // o mesmo vale para a meta calculada, que não pode passar por cima da que alguém definiu
      const automatico = (o.colecao === 'vendas' && o.id.startsWith('mens-')) || (o.colecao === 'metas' && (o.dados as Meta).automatica);
      const refeito = antes === undefined && atual !== undefined && automatico ? atual : mesclar(antes, o.dados, atual);
      antes = o.dados;
      o.dados = refeito;
      atual = refeito;
      excluido = o.excluido;
    }
    this.linhas.set(k, { colecao: s.colecao, id: s.id, versao: maisNova.versao, base: maisNova.dados, dados: atual, excluido });
    this.sujas.add(k);
    if (pendentes.length) this.lotes.forEach((x) => x.ops.some((o) => pendentes.includes(o)) && this.lotesNovos.set(x.id, x));
    return true;
  }

  receber(ls: LinhaServidor[]) {
    const cs = ls.filter((l) => this.aplicar(l)).map((l) => l.colecao);
    if (!cs.length) return;
    this.mudou(cs);
    this.agendarSalvar();
  }

  private concluir(lote: Lote) {
    this.lotes = this.lotes.filter((x) => x !== lote);
    this.lotesNovos.delete(lote.id);
    this.lotesFeitos.add(lote.id);
  }

  async enviar() {
    if (!this.servidor || this.enviando || !this.pronto) return;
    this.enviando = true;
    try {
      let conflitos = 0;
      while (this.lotes.length) {
        const lote = this.lotes[0];
        const r = await this.servidor.enviar(lote.ops.map((o) => ({ ...o, versao: this.linhas.get(chave(o.colecao, o.id))?.versao ?? 0 })));
        if (r.tipo === 'rede') return;
        if (r.tipo === 'conflito') {
          r.registros.forEach((x) => this.aplicar(x));
          this.mudou(r.registros.map((x) => x.colecao));
          if (++conflitos > 20) return; // tenta de novo no próximo ciclo
          continue;
        }
        const enviados = new Map(lote.ops.map((o) => [chave(o.colecao, o.id), o.dados]));
        this.concluir(lote);
        if (r.tipo === 'ok') {
          conflitos = 0;
          r.registros.forEach((x) => this.aplicar(x, enviados.get(chave(x.colecao, x.id))));
          this.avisos.confirmado?.(r.registros);
        } else {
          // recusado (sem permissão, venda já fechada...): volta ao que está no servidor
          for (const o of lote.ops) this.desfazer(o);
          this.avisos.erro(r.motivo);
        }
        this.mudou(lote.ops.map((o) => o.colecao));
        this.agendarSalvar();
      }
    } finally {
      this.enviando = false;
    }
  }

  private desfazer(o: OpFila) {
    const k = chave(o.colecao, o.id);
    const l = this.linhas.get(k);
    if (!l) return;
    const pendente = this.lotes.some((x) => x.ops.some((y) => y.colecao === o.colecao && y.id === o.id));
    if (l.versao === 0 && !pendente) this.linhas.delete(k);
    else if (l.versao > 0) this.aplicar({ colecao: o.colecao, id: o.id, versao: l.versao, dados: l.base, excluido: false }, o.dados);
    this.sujas.add(k);
  }

  /** Mudou o que a pessoa pode ver: apaga do aparelho o que ela não vê mais e busca tudo de novo */
  async mudarAcesso(ocultas: Colecao[]) {
    if (!this.pronto) return false;
    for (const [k, l] of this.linhas) if (ocultas.includes(l.colecao)) { this.linhas.delete(k); this.sujas.add(k); }
    this.cursor = undefined;
    this.mudou(ocultas);
    this.salvarJa();
    return this.sincronizar();
  }

  async sincronizar() {
    if (!this.servidor || !this.pronto) return false;
    const ok = await this.servidor.buscar(this.cursor, (ls, cursor) => {
      this.cursor = cursor;
      this.receber(ls);
      this.agendarSalvar();
    });
    await this.enviar();
    return ok;
  }

  // ───────── cópia no aparelho
  private agendarSalvar() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.salvarJa(), 200);
  }
  private salvarJa() {
    clearTimeout(this.timer);
    const linhas: Linha[] = [];
    const removidas: string[] = [];
    this.sujas.forEach((k) => { const l = this.linhas.get(k); if (l) linhas.push(l); else removidas.push(k); });
    const novos = [...this.lotesNovos.values()];
    const feitos = [...this.lotesFeitos];
    this.sujas.clear();
    this.lotesNovos.clear();
    this.lotesFeitos.clear();
    this.guarda.salvar(linhas, removidas, novos, feitos, this.cursor).catch(() => {});
  }

  /** Todos os documentos, para backup */
  exportar(): { colecao: Colecao; dados: unknown }[] {
    return [...this.linhas.values()].filter((l) => !l.excluido).map((l) => ({ colecao: l.colecao, dados: l.dados }));
  }
}
