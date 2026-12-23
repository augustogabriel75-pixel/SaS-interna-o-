import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { clear, createStore, delMany, entries, setMany, type UseStore } from 'idb-keyval';
import { NUVEM, supabase } from '../lib/supabase';
import { useAuth } from '../auth';
import { useStore } from '../store';
import { useToast } from '../components/ui';
import { Banco, type Guarda, type Linha, type LinhaServidor, type Lote, type Servidor } from './banco';
import { gestao } from './config';
import { carregarDemo } from './demo';
import { quitada, soma, totalItem } from './regras';
import type { Colecao, Colecoes, Nota, Operacao, Venda } from './tipos';

// ───────── Armazenamento no aparelho (IndexedDB)
function guardaIdb(nome: string): Guarda & { limpar: () => Promise<void> } {
  let store: UseStore | undefined;
  const s = () => (store ??= createStore(nome, 'kv'));
  return {
    async ler() {
      const linhas: Linha[] = [];
      const lotes: Lote[] = [];
      let cursor: string | undefined;
      for (const [k, v] of await entries<string, unknown>(s())) {
        if (k === 'cursor') cursor = v as string;
        else if (k.startsWith('f:')) lotes.push(v as Lote);
        else linhas.push(v as Linha);
      }
      return { linhas, lotes, cursor };
    },
    async salvar(linhas, removidas, lotes, feitos, cursor) {
      const itens: [string, unknown][] = [...linhas.map((l): [string, unknown] => [`l:${l.colecao}:${l.id}`, l]), ...lotes.map((l): [string, unknown] => [`f:${l.id}`, l])];
      if (cursor) itens.push(['cursor', cursor]);
      if (itens.length) await setMany(itens, s());
      const apagar = [...removidas.map((k) => `l:${k}`), ...feitos.map((k) => `f:${k}`)];
      if (apagar.length) await delMany(apagar, s());
    },
    limpar: () => clear(s()),
  };
}

// ───────── Servidor (Supabase)
const PAGINA = 1000;
/** Alguns lotes terminam de gravar fora de ordem: a busca volta um pouco no tempo e as versões repetidas são ignoradas */
const FOLGA_MS = 3 * 60_000;

const servidorSupabase: Servidor = {
  async enviar(ops) {
    const { data, error } = await supabase.rpc('gravar_lote', { operacoes: ops });
    if (error) {
      // sem conexão, sessão renovando ou disputa momentânea: tenta de novo depois
      if (!error.code || /^(PGRST30|23505|40|57|08|53)/.test(error.code) || /fetch|network|JWT/i.test(error.message)) return { tipo: 'rede' };
      return { tipo: 'recusado', motivo: error.message };
    }
    const r = data as { ok: boolean; registros?: LinhaServidor[]; conflitos?: LinhaServidor[] };
    return r.ok ? { tipo: 'ok', registros: r.registros ?? [] } : { tipo: 'conflito', registros: r.conflitos ?? [] };
  },
  async buscar(cursor, receber) {
    let desde = cursor ? new Date(new Date(cursor).getTime() - FOLGA_MS).toISOString() : '1970-01-01T00:00:00Z';
    let ultimo = cursor;
    let pular = 0;
    for (;;) {
      const { data, error } = await supabase.from('registros').select('colecao, id, versao, dados, excluido, atualizado_em')
        .gte('atualizado_em', desde).order('atualizado_em').order('colecao').order('id').range(pular, pular + PAGINA - 1);
      if (error) return false;
      const ls = data as LinhaServidor[];
      if (!ls.length) return true;
      const fim = ls[ls.length - 1].atualizado_em!;
      if (!ultimo || fim > ultimo) ultimo = fim;
      receber(ls, ultimo);
      if (ls.length < PAGINA) return true;
      if (fim === desde) pular += PAGINA;
      else { desde = fim; pular = 0; }
    }
  },
};

// ───────── Modo demonstração: numeração e nota fictícia
function completarLocal(fiscal: () => { ativo: boolean; autoProduto: boolean; autoServico: boolean }) {
  return (ops: Operacao[], banco: Banco): Operacao[] => {
    const extra: Operacao[] = [];
    let ultimo = Math.max(0, ...banco.lista('vendas').map((v) => v.numero ?? 0));
    const saida = ops.map((o) => {
      if (o.colecao !== 'vendas') return o;
      const v: Venda = { ...o.dados, numero: o.dados.numero ?? banco.mapa('vendas').get(o.dados.id)?.numero ?? ++ultimo };
      if (quitada(v) && fiscal().ativo) {
        if (fiscal().autoProduto) extra.push(...notaSimulada(v, 'nfce', banco));
        if (fiscal().autoServico) extra.push(...notaSimulada(v, 'nfse', banco));
      }
      if (v.status === 'cancelada') banco.lista('notas').filter((n) => n.vendaId === v.id).forEach((n) => extra.push({ colecao: 'notas', dados: { ...n, status: 'cancelada' } }));
      return { ...o, dados: v };
    });
    return [...saida, ...extra];
  };
}

export function notaSimulada(v: Venda, tipo: Nota['tipo'], banco: Banco): Operacao[] {
  const valor = soma(v.itens.filter((i) => i.tipo === (tipo === 'nfce' ? 'produto' : 'servico')).map(totalItem));
  const id = `${tipo}-${v.id}`;
  if (valor <= 0 || banco.mapa('notas').has(id)) return [];
  return [{ colecao: 'notas', dados: { id, tipo, vendaId: v.id, vendaNumero: v.numero, clienteId: v.clienteId, clienteNome: v.clienteNome, status: 'autorizada', tentativas: 1, criadaEm: new Date().toISOString(), autorizadaEm: new Date().toISOString(), valor, numero: String(banco.lista('notas').filter((n) => n.tipo === tipo).length + 1), serie: '1', ambiente: 'homologacao', simulada: true } }];
}

// ───────── Contexto
interface Ctx {
  banco: Banco;
  gravar: (ops: Operacao | Operacao[]) => void;
  pendentes: number;
  carregado: boolean;
  sincronizar: () => Promise<void>;
  processarNotas: () => Promise<string | null>;
  pedirNota: (v: Venda, tipo: Nota['tipo']) => Promise<string | null>;
  cancelarNota: (n: Nota, justificativa: string) => Promise<string | null>;
  apagarTudoLocal: () => Promise<void>;
}
const DadosCtx = createContext<Ctx | null>(null);

export function DadosProvider({ children }: { children: ReactNode }) {
  const { perfil, pode } = useAuth();
  const { db } = useStore();
  const toast = useToast();
  const [carregado, setCarregado] = useState(false);
  const cfgRef = useRef(db.config);
  cfgRef.current = db.config;
  const pacientesRef = useRef(db.pacientes);
  pacientesRef.current = db.pacientes;
  const processarRef = useRef<() => Promise<string | null>>(async () => null);
  const guarda = useMemo(() => guardaIdb(`vetclin-gestao-${perfil?.id ?? 'local'}`), [perfil?.id]);

  const banco = useMemo(() => {
    let timer: ReturnType<typeof setTimeout>;
    return new Banco(guarda, NUVEM ? servidorSupabase : null, {
      erro: (m) => toast(m, 'erro'),
      confirmado: (ops) => {
        if (!gestao(cfgRef.current).fiscal.ativo || !ops.some((o) => o.colecao === 'vendas' && ['finalizada', 'cancelada'].includes((o.dados as Venda).status))) return;
        clearTimeout(timer);
        timer = setTimeout(() => void processarRef.current(), 500);
      },
      completar: completarLocal(() => gestao(cfgRef.current).fiscal),
    });
  }, [guarda, toast]);

  useSyncExternalStore(banco.assinar, () => banco.versaoTela);

  useEffect(() => {
    let vivo = true;
    let canal: ReturnType<typeof supabase.channel> | undefined;
    (async () => {
      await banco.abrir();
      if (!vivo) return;
      if (!NUVEM) {
        // demonstração: enche o sistema de exemplos enquanto os internados também forem os de exemplo
        if (!banco.lista('clientes').length && !banco.lista('produtos').length && pacientesRef.current.some((p) => p.tutor.telefone === '(11) 98888-1111')) carregarDemo(banco);
        return setCarregado(true);
      }
      if (banco.lista('clientes').length || banco.lista('produtos').length) setCarregado(true);
      await banco.sincronizar();
      if (vivo) setCarregado(true);
    })();
    if (!NUVEM) return () => { vivo = false; };
    canal = supabase.channel('gestao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'registros' }, (p) => {
        const l = p.new as LinhaServidor;
        if (l?.dados) banco.receber([l]);
        else if (l?.id) void banco.sincronizar(); // documento grande demais para o tempo real
      })
      .subscribe((s) => { if (s === 'SUBSCRIBED') void banco.sincronizar(); });
    const online = () => void banco.sincronizar();
    window.addEventListener('online', online);
    const t = setInterval(() => navigator.onLine && void banco.sincronizar(), 60_000);
    return () => {
      vivo = false;
      if (canal) supabase.removeChannel(canal);
      window.removeEventListener('online', online);
      clearInterval(t);
    };
  }, [banco]);

  // o financeiro só fica no aparelho de quem pode ver; quando a permissão muda, busca de novo
  useEffect(() => {
    if (!NUVEM || !carregado || !perfil) return;
    const chave = `vetclin:acesso:${perfil.id}`;
    const agora = pode.financeiro ? 'financeiro' : 'basico';
    try { if (localStorage.getItem(chave) === agora) return; } catch { return; }
    void banco.mudarAcesso(pode.financeiro ? [] : ['lancamentos', 'metas', 'comissoes']).then((ok) => { if (ok) try { localStorage.setItem(chave, agora); } catch { /* sem armazenamento */ } });
  }, [banco, carregado, perfil?.id, pode.financeiro]);

  const processarNotas = useCallback(async () => {
    if (!NUVEM) return null;
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/notas', { method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
      const tipo = r.headers.get('content-type') ?? '';
      if (!tipo.includes('json')) return 'O emissor de notas não está publicado neste endereço (veja o guia de publicação).';
      const j = (await r.json()) as { erro?: string };
      await banco.sincronizar();
      return r.ok ? null : j.erro ?? 'Falha ao falar com o emissor de notas';
    } catch {
      return 'Sem conexão: a nota fica na fila e é emitida quando a internet voltar.';
    }
  }, [banco]);
  processarRef.current = processarNotas;

  const value: Ctx = {
    banco,
    gravar: useCallback((ops) => banco.gravar(Array.isArray(ops) ? ops : [ops]), [banco]),
    pendentes: banco.pendentes,
    carregado,
    sincronizar: async () => { await banco.sincronizar(); },
    processarNotas,
    pedirNota: async (v, tipo) => {
      if (!NUVEM) {
        const ops = notaSimulada(v, tipo, banco);
        banco.gravar(ops);
        return ops.length ? null : 'Nada a emitir para esta venda';
      }
      const { error } = await supabase.rpc('pedir_nota', { p_venda: v.id, p_tipo: tipo });
      return error ? error.message : processarNotas();
    },
    cancelarNota: async (n, justificativa) => {
      if (!NUVEM) { banco.gravar([{ colecao: 'notas', dados: { ...n, status: 'cancelada', justificativa } }]); return null; }
      const { error } = await supabase.rpc('pedir_cancelamento_nota', { p_nota: n.id, p_justificativa: justificativa });
      return error ? error.message : processarNotas();
    },
    apagarTudoLocal: () => guarda.limpar(),
  };
  return <DadosCtx.Provider value={value}>{children}</DadosCtx.Provider>;
}

export function useDados() {
  const c = useContext(DadosCtx);
  if (!c) throw new Error('DadosProvider ausente');
  return c;
}
export const useLista = <C extends Colecao>(c: C): Colecoes[C][] => useDados().banco.lista(c);
export const useMapa = <C extends Colecao>(c: C): Map<string, Colecoes[C]> => useDados().banco.mapa(c);
/** Configuração da gestão (com os padrões) */
export function useGestao() {
  const { db } = useStore();
  return useMemo(() => gestao(db.config), [db.config]);
}
