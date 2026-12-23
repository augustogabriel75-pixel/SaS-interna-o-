import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { NUVEM, supabase } from './lib/supabase';

export type Papel = 'admin' | 'veterinario' | 'auxiliar' | 'recepcao';

export interface Perfil {
  id: string;
  email: string | null;
  nome: string;
  papel: Papel;
  funcao: string;
  crmv: string | null;
  especialidade: string | null;
  telefone: string | null;
  ativo: boolean;
  /** o que a pessoa pode fazer, marcado um a um; vazio = o padrão do nível de acesso */
  permissoes?: PermissoesMarcadas | null;
  criado_em?: string;
}

/** Permissões que o administrador liga e desliga em cada perfil */
export type Permissao = 'atender' | 'internar' | 'monitorar' | 'vender' | 'estoque' | 'financeiro' | 'cancelar' | 'excluir';
export type PermissoesMarcadas = Partial<Record<Permissao, boolean>>;
export const PERMISSOES: Record<Permissao, { r: string; desc: string }> = {
  vender: { r: 'Tickets e caixa', desc: 'Registrar e receber tickets, abrir o caixa, emitir notas, contas a receber e planos de saúde' },
  estoque: { r: 'Produtos e estoque', desc: 'Cadastrar produtos e serviços, mudar preços, compras e fornecedores' },
  atender: { r: 'Atendimento clínico', desc: 'Registrar consultas e emitir receitas e atestados' },
  internar: { r: 'Internação: conduzir', desc: 'Internar, prescrever, emitir boletim e dar alta' },
  monitorar: { r: 'Internação: acompanhar', desc: 'Checar medicações e registrar monitoramento' },
  financeiro: { r: 'Financeiro e metas', desc: 'Ver faturamento, lucro, metas, comissões e contas a pagar' },
  cancelar: { r: 'Cancelar tickets', desc: 'Cancelar ticket pago, desfazer recebimento e cancelar nota' },
  excluir: { r: 'Excluir cadastros', desc: 'Apagar clientes, animais, atendimentos e documentos' },
};

export const PAPEIS: Record<Papel, { r: string; desc: string }> = {
  admin: { r: 'Administrador', desc: 'Acesso total: usuários, configurações, financeiro, cancelamentos, internação e vendas.' },
  veterinario: { r: 'Médico-veterinário', desc: 'Atende, interna, prescreve, dá alta, vende e movimenta o estoque. Não vê o financeiro.' },
  auxiliar: { r: 'Auxiliar / Enfermagem', desc: 'Vê os pacientes, checa medicações e registra monitoramento e anotações. Não prescreve, não dá alta e não vende.' },
  recepcao: { r: 'Recepção / Caixa', desc: 'Agenda, clientes, vendas, caixa, estoque, notas e retornos. Só consulta prontuário e internação.' },
};

export interface Permissoes {
  internar: boolean;
  editarPaciente: boolean;
  prescrever: boolean;
  fluido: boolean;
  boletim: boolean;
  alta: boolean;
  aplicar: boolean;
  monitorar: boolean;
  evolucao: boolean;
  configurar: boolean;
  admin: boolean;
  excluirPaciente: boolean;
  /** registrar atendimento, receita e atestado */
  atender: boolean;
  /** tickets, caixa e notas */
  vender: boolean;
  /** produtos, serviços e compras */
  estoque: boolean;
  financeiro: boolean;
  cancelar: boolean;
  excluir: boolean;
}

/** O que cada nível de acesso faz quando nada foi marcado no perfil. A função pode() do banco segue a mesma tabela. */
export function permissoesPadrao(papel: Papel | 'local'): Record<Permissao, boolean> {
  const total = papel === 'admin' || papel === 'local';
  const clinico = total || papel === 'veterinario';
  return { atender: clinico, internar: clinico, monitorar: papel !== 'recepcao', vender: papel !== 'auxiliar', estoque: papel !== 'auxiliar', financeiro: total, cancelar: total, excluir: total };
}

export function permissoesDe(papel: Papel | 'local', marcadas?: PermissoesMarcadas | null): Permissoes {
  const total = papel === 'admin' || papel === 'local';
  const p = { ...permissoesPadrao(papel), ...(total ? {} : marcadas) };
  return {
    ...p,
    editarPaciente: p.internar,
    prescrever: p.internar,
    fluido: p.internar,
    boletim: p.internar,
    alta: p.internar,
    aplicar: p.monitorar,
    evolucao: p.monitorar,
    configurar: total,
    admin: papel === 'admin',
    excluirPaciente: total,
  };
}

const CHAVE_PERFIL = 'vetclin:perfil';

interface AuthCtx {
  carregando: boolean;
  sessao: Session | null;
  perfil: Perfil | null;
  recuperacao: boolean;
  pode: Permissoes;
  entrar: (email: string, senha: string) => Promise<string | null>;
  sair: () => Promise<void>;
  recarregarPerfil: () => Promise<void>;
  encerrarRecuperacao: () => void;
  /** demonstração: mostra o sistema como a pessoa escolhida no topo veria */
  verComo: (x: { papel: Papel; permissoes?: PermissoesMarcadas | null } | null) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

function perfilEmCache(): Perfil | null {
  try {
    const s = localStorage.getItem(CHAVE_PERFIL);
    return s ? (JSON.parse(s) as Perfil) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [carregando, setCarregando] = useState(NUVEM);
  const [sessao, setSessao] = useState<Session | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [recuperacao, setRecuperacao] = useState(false);
  const [local, setLocal] = useState<{ papel: Papel; permissoes?: PermissoesMarcadas | null } | null>(null);

  const buscarPerfil = useCallback(async (s: Session | null) => {
    if (!s) {
      setPerfil(null);
      return;
    }
    const { data, error } = await supabase.from('perfis').select('*').eq('id', s.user.id).maybeSingle();
    if (error) {
      // sem internet: usa o perfil salvo no aparelho
      const c = perfilEmCache();
      setPerfil(c && c.id === s.user.id ? c : null);
      return;
    }
    setPerfil(data as Perfil | null);
    try {
      if (data) localStorage.setItem(CHAVE_PERFIL, JSON.stringify(data));
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!NUVEM) return;
    let vivo = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!vivo) return;
      setSessao(data.session);
      await buscarPerfil(data.session);
      if (vivo) setCarregando(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperacao(true);
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED' || evento === 'PASSWORD_RECOVERY') {
        setSessao(s);
        // fora do callback para não travar o cliente de autenticação
        setTimeout(() => buscarPerfil(s), 0);
      } else if (evento === 'TOKEN_REFRESHED') {
        setSessao(s);
      }
    });
    return () => {
      vivo = false;
      sub.subscription.unsubscribe();
    };
  }, [buscarPerfil]);

  // Mudanças no próprio perfil (ex.: administrador desativou ou mudou o nível de acesso)
  useEffect(() => {
    if (!NUVEM || !sessao) return;
    const canal = supabase
      .channel('meu-perfil')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'perfis', filter: `id=eq.${sessao.user.id}` }, (p) => {
        const novo = p.new as Perfil;
        setPerfil(novo);
        try { localStorage.setItem(CHAVE_PERFIL, JSON.stringify(novo)); } catch { /* ignore */ }
      })
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [sessao?.user.id]);

  const entrar = useCallback(async (email: string, senha: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    if (!error) return null;
    if (/invalid login/i.test(error.message)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(error.message)) return 'Confirme o e-mail pelo link enviado para sua caixa de entrada.';
    if (/fetch|network/i.test(error.message)) return 'Sem conexão com a internet. O primeiro acesso em cada aparelho precisa de internet.';
    return error.message;
  }, []);

  const sair = useCallback(async () => {
    try { localStorage.removeItem(CHAVE_PERFIL); } catch { /* ignore */ }
    await supabase.auth.signOut();
    setPerfil(null);
    setSessao(null);
  }, []);

  const value = useMemo<AuthCtx>(() => ({
    carregando,
    sessao,
    perfil,
    recuperacao,
    pode: NUVEM ? permissoesDe(perfil?.ativo ? perfil.papel : 'auxiliar', perfil?.ativo ? perfil.permissoes : null) : permissoesDe(local?.papel ?? 'local', local?.permissoes),
    verComo: setLocal,
    entrar,
    sair,
    recarregarPerfil: () => buscarPerfil(sessao),
    encerrarRecuperacao: () => setRecuperacao(false),
  }), [carregando, sessao, perfil, recuperacao, local, entrar, sair, buscarPerfil]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider ausente');
  return c;
}

export const usePode = () => useAuth().pode;
