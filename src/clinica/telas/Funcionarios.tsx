import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Cloud, Pencil, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { NUVEM, clienteSemSessao, supabase } from '../../lib/supabase';
import { PERMISSOES, permissoesPadrao, useAuth, type Papel, type Perfil, type Permissao } from '../../auth';
import { useStore } from '../../store';
import { Abas, Badge, Campo, Modal, useConfirmar, useToast } from '../../components/ui';
import { Atividades, Sistema } from '../../pages/Admin';
import { uid } from '../../utils/format';
import type { Funcao } from '../../types';
import { gestao } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { Cabecalho } from '../comum';
import { CARGOS, nomeCargo, permissoesDoCargo } from '../equipe';
import { dia, fmtDia, mudarComissao, numero } from '../regras';
import type { ComissaoFuncionario, FaixaComissao } from '../tipos';

type Aba = 'pessoas' | 'atividades' | 'sistema';
const CHAVES = Object.keys(PERMISSOES) as Permissao[];
const DE_PRODUTO = new Set(['Medicamentos', 'Vacinas', 'Antiparasitários', 'Rações', 'Petiscos', 'Higiene', 'Acessórios', 'Material hospitalar']);

interface Pessoa { id: string; nome: string; email: string; cargo: string; papel: Papel; permissoes: Record<Permissao, boolean>; crmv: string; especialidade: string; telefone: string; ativo: boolean }
type Form = Omit<Pessoa, 'id'> & { id?: string; senha: string; desde: string; geral: string; categorias: Record<string, string> };

const cargoDe = (c: string | undefined, papel: Papel) => (c && CARGOS[c] && c !== 'outro' ? c : papel === 'admin' ? 'gerente' : papel === 'auxiliar' ? c === 'outro' ? 'outro' : 'auxiliar' : papel);
/** A internação só conhece as funções dela; os outros cargos aparecem lá como “Outro” */
const funcaoDe = (c: string) => (['veterinario', 'enfermeiro', 'auxiliar', 'estagiario', 'recepcao'].includes(c) ? c : 'outro') as Funcao;
const ultimaFaixa = (c?: ComissaoFuncionario): FaixaComissao | undefined => c?.faixas[c.faixas.length - 1];
const texto = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','));

export default function Funcionarios() {
  const [aba, setAba] = useState<Aba>('pessoas');
  return (
    <div className="pagina">
      <Cabecalho titulo="Funcionários e acessos" sub="Cargo, permissões, login e comissão de cada pessoa" />
      {NUVEM && <Abas<Aba> ativa={aba} onChange={setAba} abas={[{ id: 'pessoas', rotulo: 'Funcionários', icone: <Users size={16} /> }, { id: 'atividades', rotulo: 'Atividades', icone: <Activity size={16} /> }, { id: 'sistema', rotulo: 'Sincronização e backup', icone: <Cloud size={16} /> }]} />}
      {aba === 'pessoas' ? <Pessoas /> : aba === 'atividades' ? <Atividades /> : <Sistema />}
    </div>
  );
}

function Pessoas() {
  const { perfil: eu } = useAuth();
  const { db, atualizar } = useStore();
  const toast = useToast();
  const confirmar = useConfirmar();
  const comissoes = useMapa('comissoes');
  const [perfis, setPerfis] = useState<Perfil[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);

  const carregar = useCallback(async () => {
    if (!NUVEM) return;
    const { data, error } = await supabase.from('perfis').select('*').order('nome');
    if (error) toast(navigator.onLine ? error.message : 'Sem internet: a lista de funcionários precisa de conexão', 'erro');
    else setPerfis(data as Perfil[]);
  }, [toast]);
  useEffect(() => { void carregar(); }, [carregar]);

  const pessoas = useMemo<Pessoa[]>(() => {
    const l = NUVEM ? (perfis ?? []).map((p) => ({ ...p, email: p.email ?? '', cargo: p.funcao, crmv: p.crmv ?? '', especialidade: p.especialidade ?? '', telefone: p.telefone ?? '' }))
      : db.config.equipe.map((e) => ({ ...e, email: e.email ?? '', cargo: e.cargo && funcaoDe(e.cargo) === e.funcao ? e.cargo : e.funcao, papel: e.papel ?? ('admin' as Papel), crmv: e.crmv ?? '', especialidade: e.especialidade ?? '', telefone: e.telefone ?? '' }));
    return l.map((p) => ({ ...p, cargo: cargoDe(p.cargo, p.papel), permissoes: { ...permissoesPadrao(p.papel), ...(p.papel === 'admin' ? {} : p.permissoes) } }))
      .sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome));
  }, [perfis, db.config.equipe]);

  const abrir = (p?: Pessoa) => {
    const f = p && ultimaFaixa(comissoes.get(p.id));
    setForm({
      ...(p ?? { nome: '', email: '', cargo: 'recepcao', papel: 'recepcao' as Papel, permissoes: permissoesDoCargo('recepcao'), crmv: '', especialidade: '', telefone: '', ativo: true }), senha: '',
      desde: f ? dia() : dia().slice(0, 8) + '01', geral: texto(f?.padrao), categorias: Object.fromEntries(Object.entries(f?.categorias ?? {}).map(([k, n]) => [k, texto(n)])),
    });
  };
  const alternar = async (p: Pessoa) => {
    if (p.id === eu?.id) return toast('Você não pode bloquear a própria conta', 'erro');
    if (p.ativo && !(await confirmar({ titulo: `Bloquear ${p.nome}?`, texto: 'A pessoa deixa de entrar no sistema e some das listas. Tudo o que ela registrou continua guardado.', botao: 'Bloquear', perigo: true }))) return;
    if (NUVEM) {
      const { error } = await supabase.from('perfis').update({ ativo: !p.ativo }).eq('id', p.id);
      if (error) return toast(error.message, 'erro');
      void carregar();
    } else atualizar((d) => { d.config.equipe.find((e) => e.id === p.id)!.ativo = !p.ativo; if (p.ativo && d.usuarioAtual === p.nome) d.usuarioAtual = d.config.equipe.find((e) => e.ativo)?.nome ?? ''; });
    toast(p.ativo ? 'Acesso bloqueado' : 'Acesso liberado');
  };
  const resumo = (id: string) => {
    const f = ultimaFaixa(comissoes.get(id));
    const l = [...Object.entries(f?.categorias ?? {}).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${texto(n)}%`), f?.padrao ? `demais ${texto(f.padrao)}%` : ''].filter(Boolean);
    return l.length ? l.join(', ') : '—';
  };
  const bloqueados = pessoas.filter((p) => !p.ativo).length;

  return (
    <div className="aba-conteudo">
      <div className="linha-inline"><button className="btn btn-primario" onClick={() => abrir()}><UserPlus size={17} /> Novo funcionário</button></div>
      {!NUVEM && <div className="alerta-box info"><span>Esta é a demonstração, sem login. Para ver o sistema como cada pessoa vê, escolha o nome dela no canto de cima. No sistema publicado, cada um entra com o próprio e-mail e senha.</span></div>}
      {NUVEM && bloqueados > 0 && <div className="alerta-box info"><ShieldCheck size={16} /> <span>{bloqueados} conta(s) bloqueada(s) ou aguardando liberação.</span></div>}
      {NUVEM && !perfis ? <p className="muted">Carregando…</p> : (
        <div className="tabela-wrap"><table className="tabela tabela-taxi"><thead><tr><th>Funcionário</th><th>Cargo</th><th>O que pode fazer</th><th>Comissão</th><th>Situação</th><th>Gerenciar</th></tr></thead><tbody>
          {pessoas.map((p) => (
            <tr key={p.id}>
              <td><b>{p.nome}</b>{p.id === eu?.id && <> <Badge tom="info">você</Badge></>}<small className="bloco muted">{p.email || 'Sem e-mail'}</small></td>
              <td data-r="Cargo">{nomeCargo(p.cargo)}{p.crmv && <small className="bloco muted">{p.crmv}</small>}</td>
              <td data-r="O que pode fazer" className="cel-larga">{p.papel === 'admin' ? <b>Acesso total</b> : CHAVES.filter((k) => p.permissoes[k]).map((k) => PERMISSOES[k].r).join(', ') || 'Só o básico'}</td>
              <td data-r="Comissão" className="cel-larga">{resumo(p.id)}</td>
              <td data-r="Situação"><Badge tom={p.ativo ? 'ok' : 'alerta'}>{p.ativo ? 'Ativo' : 'Bloqueado'}</Badge></td>
              <td><div className="acoes-linha"><button className="btn btn-sm btn-primario" aria-label={`Editar ${p.nome}`} onClick={() => abrir(p)}><Pencil size={14} /> Editar</button>{p.id !== eu?.id && <button className={`btn btn-sm ${p.ativo ? 'btn-secundario' : 'btn-sucesso'}`} aria-label={`${p.ativo ? 'Bloquear' : 'Liberar'} ${p.nome}`} onClick={() => alternar(p)}>{p.ativo ? 'Bloquear' : 'Liberar'}</button>}</div></td>
            </tr>))}
        </tbody></table></div>)}
      <small className="muted">Todos os perfis já podem usar a agenda, os cadastros de clientes e animais, vacinas e retornos e o Taxi Dog.{NUVEM && ' Para trocar a senha, a própria pessoa usa “Esqueci minha senha” na tela de entrada.'}</small>
      {form && <PessoaForm inicial={form} pessoas={pessoas} onFechar={() => setForm(null)} onSalvo={() => { setForm(null); void carregar(); }} />}
    </div>
  );
}

function PessoaForm({ inicial, pessoas, onFechar, onSalvo }: { inicial: Form; pessoas: Pessoa[]; onFechar: () => void; onSalvo: () => void }) {
  const { perfil: eu } = useAuth();
  const { db, atualizar } = useStore();
  const { gravar } = useDados();
  const g = useGestao();
  const toast = useToast();
  const comissoes = useMapa('comissoes');
  const produtos = useLista('produtos');
  const [f, setF] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const set = (x: Partial<Form>) => setF((a) => ({ ...a, ...x }));
  const admin = f.papel === 'admin';
  const grupos = useMemo(() => {
    const todas = [...new Set([...g.categoriasProduto, ...produtos.map((p) => p.categoria), ...Object.keys(inicial.categorias)])].filter((c) => c && c !== 'Plano de saúde').sort((a, b) => a.localeCompare(b));
    const servico = new Set(produtos.filter((p) => p.tipo === 'servico').map((p) => p.categoria));
    const eProduto = (c: string) => !servico.has(c) && (DE_PRODUTO.has(c) || produtos.some((p) => p.categoria === c));
    return [['Serviços', todas.filter((c) => !eProduto(c))], ['Produtos', todas.filter(eProduto)]] as const;
  }, [g.categoriasProduto, produtos, inicial.categorias]);

  /** Guarda a comissão só se mudou, com a data em que passa a valer */
  const salvarComissao = (id: string, nome: string) => {
    const atual = comissoes.get(id);
    const lidas = Object.entries(f.categorias).filter(([, t]) => t.trim() !== '').map(([k, t]) => [k, numero(t)] as const);
    const nova: FaixaComissao = { desde: f.desde, categorias: Object.fromEntries(lidas), ...(f.geral.trim() !== '' && { padrao: numero(f.geral) }) };
    const antes = ultimaFaixa(atual);
    const igual = (x?: FaixaComissao) => JSON.stringify([x?.padrao, Object.entries(x?.categorias ?? {}).sort()]);
    const nomes = [nome, inicial.nome];
    const mudou = igual(antes) !== igual(nova);
    if (!mudou && (!atual || atual.nomes[0] === nome)) return;
    const doc = mudou ? mudarComissao(atual, id, nomes, nova, new Date().toISOString()) : { ...atual!, nomes: [...new Set([...nomes, ...atual!.nomes])] };
    gravar({ colecao: 'comissoes', dados: doc });
    const cats = new Set<string>();
    [...[...comissoes.values()].filter((c) => c.id !== id), doc].map(ultimaFaixa).forEach((x) => { if (x?.padrao) cats.add('*'); Object.entries(x?.categorias ?? {}).forEach(([k, n]) => n > 0 && cats.add(k)); });
    atualizar((d) => { const x = structuredClone(gestao(d.config)); x.categoriasComissao = [...cats].sort(); d.config.gestao = x; });
  };

  const salvar = async () => {
    const nome = f.nome.trim();
    if (!nome) return toast('Informe o nome', 'erro');
    if (pessoas.some((p) => p.id !== f.id && p.nome.toLowerCase() === nome.toLowerCase())) return toast('Já existe um funcionário com este nome', 'erro');
    if ([f.geral, ...Object.values(f.categorias)].some((t) => t.trim() !== '' && (!/^\d+([.,]\d+)?$/.test(t.trim()) || numero(t) > 100))) return toast('A comissão precisa ficar entre 0 e 100%', 'erro');
    if (!f.desde) return toast('Informe a partir de quando a comissão vale', 'erro');
    if (NUVEM && f.id === eu?.id && (!admin || !f.ativo)) return toast('Você não pode tirar o seu próprio acesso de administrador', 'erro');
    if (!admin && inicial.papel === 'admin' && inicial.id && !pessoas.some((p) => p.id !== f.id && p.ativo && p.papel === 'admin')) return toast('A clínica precisa de pelo menos um administrador', 'erro');
    setSalvando(true);
    try {
      let id = f.id;
      const permissoes = admin ? null : f.permissoes;
      if (NUVEM) {
        if (!id) {
          if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return toast('Informe um e-mail válido para o login', 'erro');
          if (f.senha.length < 6) return toast('A senha provisória precisa ter pelo menos 6 caracteres', 'erro');
          const { data, error } = await clienteSemSessao().auth.signUp({ email: f.email.trim(), password: f.senha, options: { data: { nome } } });
          if (error) return toast(/registered/i.test(error.message) ? 'Este e-mail já tem conta' : error.message, 'erro');
          if (!data.user || data.user.identities?.length === 0) return toast('Este e-mail já tem conta. Edite a pessoa na lista.', 'erro');
          id = data.user.id;
          set({ id });
        }
        const { data, error } = await supabase.from('perfis').update({ nome, papel: f.papel, funcao: f.cargo, permissoes, ativo: f.ativo, crmv: f.crmv.trim() || null, especialidade: f.especialidade.trim() || null, telefone: f.telefone.trim() || null }).eq('id', id).select('id');
        if (error) return toast(error.message, 'erro');
        if (!data?.length) return toast('O perfil não foi salvo. Confira se você ainda é administrador e tente de novo.', 'erro');
      } else {
        id ??= uid();
        const p = { id, nome, funcao: funcaoDe(f.cargo), cargo: f.cargo, papel: f.papel, permissoes, crmv: f.crmv.trim() || undefined, especialidade: f.especialidade.trim() || undefined, telefone: f.telefone.trim() || undefined, email: f.email.trim() || undefined, ativo: f.ativo };
        atualizar((d) => {
          const i = d.config.equipe.findIndex((e) => e.id === id);
          if (i < 0) d.config.equipe.push(p);
          else { if (d.usuarioAtual === d.config.equipe[i].nome) d.usuarioAtual = nome; d.config.equipe[i] = p; }
        });
      }
      salvarComissao(id, nome);
      toast(f.id ? 'Funcionário atualizado' : NUVEM ? `Conta de ${nome} criada. Passe o e-mail e a senha provisória para a pessoa.` : `${nome} cadastrado(a)`);
      onSalvo();
    } finally {
      setSalvando(false);
    }
  };
  const pct = (rotulo: string, v: string, onChange: (t: string) => void) => <label key={rotulo} className="linha-pct"><span>{rotulo}</span><input inputMode="decimal" aria-label={`Comissão em ${rotulo}`} value={v} placeholder="—" onChange={(e) => onChange(e.target.value)} /><span>%</span></label>;

  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? `Editar ${inicial.nome || f.nome}` : 'Novo funcionário'} rodape={<><label className="check flex1"><input type="checkbox" checked={f.ativo} onChange={(e) => set({ ativo: e.target.checked })} /> Acesso liberado</label><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-salvar-func" className="btn btn-primario" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      <div className="aba-conteudo">
        <div className="grade-form g3">
          <Campo rotulo="Nome completo *"><input id="fu-nome" value={f.nome} onChange={(e) => set({ nome: e.target.value })} /></Campo>
          <Campo rotulo="Cargo"><select id="fu-cargo" value={f.cargo} onChange={(e) => { const c = e.target.value; set({ cargo: c, papel: CARGOS[c].papel, permissoes: permissoesDoCargo(c) }); }}>{Object.entries(CARGOS).map(([k, c]) => <option key={k} value={k}>{c.r}</option>)}</select></Campo>
          <Campo rotulo="Telefone"><input id="fu-tel" inputMode="tel" value={f.telefone} onChange={(e) => set({ telefone: e.target.value })} /></Campo>
          <Campo rotulo={NUVEM && !f.id ? 'E-mail de login *' : 'E-mail de login'}><input id="fu-email" type="email" autoComplete="off" disabled={NUVEM && !!f.id} value={f.email} onChange={(e) => set({ email: e.target.value })} /></Campo>
          {NUVEM && !f.id && <Campo rotulo="Senha provisória *" dica="Mínimo 6 caracteres. A pessoa pode trocar depois."><input id="fu-senha" autoComplete="new-password" value={f.senha} onChange={(e) => set({ senha: e.target.value })} /></Campo>}
          {(f.cargo === 'veterinario' || f.cargo === 'gerente') && <><Campo rotulo="CRMV" dica="Sai nas receitas, no boletim e na alta"><input id="fu-crmv" value={f.crmv} onChange={(e) => set({ crmv: e.target.value })} /></Campo><Campo rotulo="Especialidade"><input value={f.especialidade} onChange={(e) => set({ especialidade: e.target.value })} /></Campo></>}
        </div>

        <h3>O que pode fazer</h3>
        <label className="check permissao"><input id="fu-admin" type="checkbox" checked={admin} onChange={(e) => set(e.target.checked ? { papel: 'admin' } : { papel: CARGOS[f.cargo].papel === 'admin' ? 'recepcao' : CARGOS[f.cargo].papel })} /><span><b>Administrador: acesso total</b><small>Inclui esta tela, as configurações e os planos de saúde</small></span></label>
        {!admin && <div className="permissoes">{CHAVES.map((k) => <label key={k} className="check permissao"><input type="checkbox" name={k} checked={f.permissoes[k]} onChange={(e) => set({ permissoes: { ...f.permissoes, [k]: e.target.checked } })} /><span><b>{PERMISSOES[k].r}</b><small>{PERMISSOES[k].desc}</small></span></label>)}</div>}

        <h3>Comissão por tipo de serviço</h3>
        <small className="muted">Conta sobre o que a pessoa fez ou vendeu (campo “Feito por” do ticket), depois que o cliente paga. Em branco, vale a % geral daqui e, sem ela, a do cadastro do item. Use 0 para não pagar.</small>
        <div className="grade-form g3">
          <Campo rotulo="% geral (demais serviços e produtos)"><input id="fu-geral" inputMode="decimal" value={f.geral} placeholder="Sem % geral" onChange={(e) => set({ geral: e.target.value })} /></Campo>
          <Campo rotulo="Vale para vendas a partir de" dica={f.id && comissoes.get(f.id) ? `Regra atual desde ${fmtDia(ultimaFaixa(comissoes.get(f.id))?.desde)}. As vendas anteriores não mudam.` : undefined}><input id="fu-desde" type="date" value={f.desde} onChange={(e) => set({ desde: e.target.value })} /></Campo>
        </div>
        {grupos.map(([r, cats]) => cats.length > 0 && <div key={r}><b>{r}</b><div className="grade-pct">{cats.map((c) => pct(c, f.categorias[c] ?? '', (t) => set({ categorias: { ...f.categorias, [c]: t } })))}</div></div>)}
        {!NUVEM && db.usuarioAtual === inicial.nome && !admin && <div className="alerta-box info"><span>Você está vendo o sistema como esta pessoa. Ao salvar, o que ela não pode fazer some da tela.</span></div>}
      </div>
    </Modal>
  );
}
