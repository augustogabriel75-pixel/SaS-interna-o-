import { useEffect, useMemo, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Bird, Cat, Dog, MessageCircle, PawPrint, Plus, Rabbit, Search, UserPlus, X } from 'lucide-react';
import { useStore, nomesEquipe } from '../store';
import { Badge, Campo } from '../components/ui';
import { linkWhatsApp } from '../utils/format';
import { normalizar } from '../data/diagnosticos';
import { useDados, useLista, useMapa } from './dados';
import { agrupar, dia, grupoItem, moeda, numero, saldos, somaMeses, type GrupoItem, type SituacaoVenda } from './regras';
import type { Cliente, EspeciePet, FormaPagamento, Nota, Pet, Produto, StatusAgenda, TipoAgenda, TipoRetorno } from './tipos';
import { ClienteForm } from './Cadastros';

export { moeda };
type Tom = 'ok' | 'alerta' | 'perigo' | 'neutro' | 'info' | 'roxo';

export const ESPECIES: Record<EspeciePet, string> = { canina: 'Canino', felina: 'Felino', ave: 'Ave', roedor: 'Roedor / coelho', reptil: 'Réptil', equina: 'Equino', bovina: 'Bovino', outra: 'Outra' };
export const TIPOS_AGENDA: Record<TipoAgenda, { r: string; cor: string }> = {
  consulta: { r: 'Consulta', cor: '#0284c7' }, retorno: { r: 'Retorno', cor: '#0d9488' }, vacina: { r: 'Vacina', cor: '#059669' }, cirurgia: { r: 'Cirurgia', cor: '#dc2626' },
  exame: { r: 'Exame', cor: '#7c3aed' }, banho_tosa: { r: 'Banho e tosa', cor: '#db2777' }, outro: { r: 'Outro', cor: '#64748b' },
};
export const STATUS_AGENDA: Record<StatusAgenda, { r: string; tom: Tom }> = {
  agendado: { r: 'Agendado', tom: 'neutro' }, confirmado: { r: 'Confirmado', tom: 'info' }, chegou: { r: 'Chegou', tom: 'alerta' }, em_atendimento: { r: 'Em atendimento', tom: 'roxo' },
  concluido: { r: 'Concluído', tom: 'ok' }, faltou: { r: 'Faltou', tom: 'perigo' }, cancelado: { r: 'Cancelado', tom: 'neutro' },
};
export const TIPOS_RETORNO: Record<TipoRetorno, string> = { vacina: 'Vacina', vermifugo: 'Vermífugo', antiparasitario: 'Carrapaticida / antipulgas', medicamento: 'Medicamento contínuo', racao: 'Ração', banho: 'Banho e tosa', outro: 'Outro' };
export const FORMAS: Record<FormaPagamento, string> = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', crediario: 'A prazo (fiado)', boleto: 'Boleto', transferencia: 'Transferência' };
export const SITUACAO: Record<SituacaoVenda, { r: string; tom: Tom }> = {
  orcamento: { r: 'Orçamento', tom: 'neutro' }, aberta: { r: 'Pendente', tom: 'perigo' }, a_receber: { r: 'A prazo', tom: 'alerta' }, vencida: { r: 'Vencido', tom: 'perigo' }, paga: { r: 'Pago', tom: 'ok' }, cancelada: { r: 'Cancelado', tom: 'neutro' },
};
export const STATUS_NOTA: Record<Nota['status'], { r: string; tom: Tom }> = {
  pendente: { r: 'Na fila', tom: 'info' }, processando: { r: 'Processando', tom: 'info' }, autorizada: { r: 'Autorizada', tom: 'ok' }, erro: { r: 'Com erro', tom: 'perigo' }, cancelada: { r: 'Cancelada', tom: 'neutro' },
};

export const opcoes = <K extends string>(m: Record<K, string | { r: string }>) => (Object.entries(m) as [K, string | { r: string }][]).map(([v, x]) => ({ v, r: typeof x === 'string' ? x : x.r }));

export function IconePet({ especie, size = 18 }: { especie: string; size?: number }) {
  const I = especie === 'canina' ? Dog : especie === 'felina' ? Cat : especie === 'ave' ? Bird : especie === 'roedor' ? Rabbit : PawPrint;
  return <I size={size} />;
}
export const avatarDe = (e: string) => (e === 'felina' ? 'avatar-felina' : 'avatar-canina');

export function Cabecalho({ titulo, sub, children }: { titulo: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="pagina-cab">
      <div><h1>{titulo}</h1>{sub && <p className="sub">{sub}</p>}</div>
      {children && <div className="acoes">{children}</div>}
    </div>
  );
}

/** Número digitado com vírgula */
export function Num({ valor, onChange, casas, ...resto }: { valor: number | undefined; onChange: (n: number) => void; casas?: number } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  const formatar = (n: number | undefined) => (n === undefined ? '' : casas ? n.toFixed(casas).replace('.', ',') : String(n).replace('.', ','));
  const [t, setT] = useState(() => formatar(valor));
  const [foco, setFoco] = useState(false);
  useEffect(() => { if (!foco) setT(formatar(valor)); }, [valor, foco]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input inputMode="decimal" {...resto} value={t} onFocus={(e) => { setFoco(true); e.target.select(); }} onBlur={() => setFoco(false)} onChange={(e) => { setT(e.target.value); onChange(numero(e.target.value)); }} />;
}

export function SelProfissional({ valor, onChange, vazio = '—' }: { valor?: string; onChange: (v: string | undefined) => void; vazio?: string }) {
  const { db } = useStore();
  const nomes = nomesEquipe(db.config);
  return (
    <select value={valor ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      <option value="">{vazio}</option>
      {valor && !nomes.includes(valor) && <option>{valor}</option>}
      {nomes.map((n) => <option key={n}>{n}</option>)}
    </select>
  );
}

export function BotaoZap({ telefone, texto, onEnviar, rotulo, bloqueado }: { telefone?: string; texto: string; onEnviar?: () => void; rotulo?: string; bloqueado?: boolean }) {
  if (bloqueado) return <Badge>Não contatar</Badge>;
  if (!telefone) return <Badge>Sem telefone</Badge>;
  return <a className="btn btn-sm btn-whats" href={linkWhatsApp(telefone, texto)} target="_blank" rel="noreferrer" onClick={onEnviar} title="Enviar WhatsApp"><MessageCircle size={15} />{rotulo ?? 'WhatsApp'}</a>;
}

// ───────── Período
export interface Intervalo { de: string; ate: string }
export function mesAtual(hoje = dia()): Intervalo { const de = hoje.slice(0, 8) + '01'; return { de, ate: dia(new Date(new Date(somaMeses(de, 1) + 'T12:00').getTime() - 86400_000)) }; }
export function Periodo({ valor, onChange }: { valor: Intervalo; onChange: (v: Intervalo) => void }) {
  const hoje = dia();
  const atalhos: [string, Intervalo][] = [['Hoje', { de: hoje, ate: hoje }], ['Este mês', mesAtual()], ['Mês passado', mesAtual(somaMeses(hoje.slice(0, 8) + '01', -1))], ['Este ano', { de: hoje.slice(0, 4) + '-01-01', ate: hoje.slice(0, 4) + '-12-31' }]];
  return (
    <div className="periodo">
      <div className="chips">{atalhos.map(([r, v]) => <button type="button" key={r} className={`chip ${v.de === valor.de && v.ate === valor.ate ? 'ativo' : ''}`} onClick={() => onChange(v)}>{r}</button>)}</div>
      <input type="date" aria-label="De" value={valor.de} onChange={(e) => e.target.value && onChange({ ...valor, de: e.target.value })} />
      <input type="date" aria-label="Até" value={valor.ate} onChange={(e) => e.target.value && onChange({ ...valor, ate: e.target.value })} />
    </div>
  );
}

/** Barras de uma série só, com valor ao passar o mouse e tabela equivalente logo abaixo na tela */
export function Barras({ dados, titulo }: { dados: { rotulo: string; valor: number }[]; titulo: string }) {
  const max = Math.max(1, ...dados.map((d) => d.valor));
  return (
    <figure className="barras" aria-label={titulo}>
      <figcaption>{titulo}</figcaption>
      <div className="barras-area">
        {dados.map((d) => (
          <div key={d.rotulo} className="barras-col" tabIndex={0} aria-label={`${d.rotulo}: ${moeda(d.valor)}`}>
            <span className="barras-dica"><b>{moeda(d.valor)}</b>{d.rotulo}</span>
            <div className="barras-trilho"><div className="barras-barra" style={{ height: `${Math.max(0, (d.valor / max) * 100)}%` }} /></div>
            <small>{d.rotulo}</small>
          </div>
        ))}
      </div>
    </figure>
  );
}

// ───────── Lista longa: mostra aos poucos
export function useLimite<T>(lista: T[], passo = 80) {
  const [n, setN] = useState(passo);
  return { visiveis: lista.slice(0, n), mais: lista.length > n ? <button className="btn btn-secundario" onClick={() => setN(n + passo * 3)}>Mostrar mais ({lista.length - n})</button> : null };
}

export function CampoBusca({ valor, onChange, placeholder }: { valor: string; onChange: (s: string) => void; placeholder: string }) {
  return <div className="busca flex1"><Search size={16} /><input value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />{valor && <button type="button" className="btn-icone" onClick={() => onChange('')} aria-label="Limpar busca"><X size={15} /></button>}</div>;
}

/** Busca por nome, telefone, CPF ou nome do pet */
export function useBuscaClientes(q: string, limite = 8) {
  const clientes = useLista('clientes');
  const pets = useLista('pets');
  const indice = useMemo(() => {
    const porCliente = agrupar(pets, (p) => p.clienteId);
    return clientes.map((cliente) => {
      const meus = porCliente.get(cliente.id) ?? [];
      return { cliente, pets: meus, texto: normalizar(`${cliente.nome} ${meus.map((p) => p.nome).join(' ')} ${cliente.email ?? ''}`), num: `${cliente.telefone} ${cliente.telefone2 ?? ''} ${cliente.telefoneFixo ?? ''} ${cliente.cpfCnpj ?? ''} ${cliente.codigoAntigo ?? ''} ${meus.map((p) => `${p.microchip ?? ''} ${p.codigoAntigo ?? ''}`).join(' ')}`.replace(/[^\d ]/g, '') };
    }).sort((a, b) => a.cliente.nome.localeCompare(b.cliente.nome));
  }, [clientes, pets]);
  return useMemo(() => {
    const termos = normalizar(q).split(/\s+/).filter(Boolean);
    const dig = q.replace(/\D/g, '');
    return indice.filter((x) => !termos.length || termos.every((t) => x.texto.includes(t)) || (dig.length >= 3 && x.num.includes(dig))).slice(0, limite);
  }, [indice, q, limite]);
}

export function SeletorCliente({ clienteId, petId, onChange, semPet, autoFocus }: { clienteId?: string; petId?: string; onChange: (c?: Cliente, p?: Pet) => void; semPet?: boolean; autoFocus?: boolean }) {
  const clientes = useMapa('clientes');
  const todosPets = useLista('pets');
  const [q, setQ] = useState('');
  const [aberto, setAberto] = useState(false);
  const [novo, setNovo] = useState(false);
  const achados = useBuscaClientes(q);
  const cliente = clienteId ? clientes.get(clienteId) : undefined;
  const pets = todosPets.filter((p) => p.clienteId === clienteId && !p.obitoEm);
  const escolher = (c: Cliente, p?: Pet) => { onChange(c, p); setQ(''); setAberto(false); };
  const form = novo && <ClienteForm inicial={{ nome: /\d/.test(q) ? '' : q, telefone: /\d/.test(q) ? q : '' }} onFechar={() => setNovo(false)} onSalvo={(c, p) => { setNovo(false); escolher(c, p); }} />;

  if (cliente) {
    return (
      <div className="sel-cliente">
        <div className="sel-cliente-nome"><strong>{cliente.nome}</strong><small className="muted">{cliente.telefone}</small></div>
        {!semPet && (
          <div className="chips">
            {pets.map((p) => <button type="button" key={p.id} className={`chip ${petId === p.id ? 'ativo' : ''}`} onClick={() => onChange(cliente, petId === p.id ? undefined : p)}><IconePet especie={p.especie} size={14} /> {p.nome}</button>)}
            {!pets.length && <small className="muted">Cliente sem pet cadastrado</small>}
          </div>
        )}
        <button type="button" className="btn-icone" onClick={() => onChange(undefined, undefined)} aria-label="Trocar cliente" title="Trocar cliente"><X size={16} /></button>
      </div>
    );
  }
  return (
    <div className="combo">
      <div className="busca"><Search size={16} /><input autoFocus={autoFocus} value={q} placeholder="Tutor, pet, telefone ou CPF" aria-label="Buscar cliente" onFocus={() => setAberto(true)} onBlur={() => setAberto(false)} onChange={(e) => { setQ(e.target.value); setAberto(true); }} /></div>
      {aberto && (
        <div className="combo-lista" onMouseDown={(e) => e.preventDefault()}>
          {achados.map(({ cliente: c, pets: ps }) => {
            const vivos = ps.filter((p) => !p.obitoEm);
            return (
              <button type="button" key={c.id} className="combo-item" onClick={() => escolher(c, vivos.find((p) => q && normalizar(p.nome).startsWith(normalizar(q))) ?? (vivos.length === 1 ? vivos[0] : undefined))}>
                <strong>{c.nome}</strong><small>{[c.telefone, ps.map((p) => p.nome).join(', ')].filter(Boolean).join(' • ')}</small>
              </button>
            );
          })}
          <button type="button" className="combo-item combo-novo" onClick={() => setNovo(true)}><UserPlus size={15} /> Cadastrar novo cliente</button>
        </div>
      )}
      {form}
    </div>
  );
}

/** Busca de produto por nome, código ou leitor de código de barras (Enter escolhe o primeiro) */
export function BuscaProduto({ onEscolher, tipo, grupo, placeholder = 'Produto, serviço ou código de barras', autoFocus }: { onEscolher: (p: Produto) => void; tipo?: Produto['tipo']; grupo?: GrupoItem; placeholder?: string; autoFocus?: boolean }) {
  const produtos = useLista('produtos');
  const movimentos = useLista('movimentos');
  const sal = useMemo(() => saldos(movimentos), [movimentos]);
  const [q, setQ] = useState('');
  const [aberto, setAberto] = useState(false);
  const achados = useMemo(() => {
    const t = normalizar(q).split(/\s+/).filter(Boolean);
    const exato = q.trim() && produtos.find((p) => p.ativo && (!tipo || p.tipo === tipo) && (p.codigoBarras === q.trim() || p.codigo === q.trim()));
    if (exato) return [exato];
    const todos = produtos.filter((p) => p.ativo && (!tipo || p.tipo === tipo)).map((p) => [p, normalizar(p.nome + ' ' + p.categoria)] as const).filter(([, n]) => t.every((x) => n.includes(x)))
      .sort((a, b) => a[0].nome.localeCompare(b[0].nome)).map(([p]) => p);
    // se não há nada no grupo marcado, mostra o que existe nos outros
    const doGrupo = grupo ? todos.filter((p) => grupoItem(p) === grupo) : todos;
    return (doGrupo.length || !t.length ? doGrupo : todos).slice(0, 10);
  }, [produtos, q, tipo, grupo]);
  const escolher = (p: Produto) => { onEscolher(p); setQ(''); setAberto(false); };
  return (
    <div className="combo">
      <div className="busca"><Plus size={16} /><input autoFocus={autoFocus} value={q} placeholder={placeholder} aria-label={placeholder} onClick={() => setAberto(true)} onBlur={() => setAberto(false)} onChange={(e) => { setQ(e.target.value); setAberto(true); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (q && achados[0]) escolher(achados[0]); } }} /></div>
      {aberto && (
        <div className="combo-lista" onMouseDown={(e) => e.preventDefault()}>
          {achados.map((p) => (
            <button type="button" key={p.id} className="combo-item combo-prod" onClick={() => escolher(p)}>
              <span><strong>{p.nome}</strong><small>{p.categoria}{p.controlaEstoque ? ` • estoque ${(sal.get(p.id) ?? 0).toLocaleString('pt-BR')} ${p.unidade}` : ''}</small></span><b>{moeda(p.preco)}</b>
            </button>
          ))}
          {!achados.length && <div className="combo-item muted">Nada encontrado. Cadastre em Estoque.</div>}
        </div>
      )}
    </div>
  );
}

/** Quem está usando o sistema agora */
export function useUsuario() { return useStore().db.usuarioAtual || 'Equipe'; }

export function useCaixaAberto() {
  const caixas = useLista('caixas');
  return caixas.find((c) => !c.fechadoEm);
}

export function baixarArquivo(nome: string, conteudo: string, tipo: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
/** CSV que o Excel brasileiro abre direto */
export function baixarCsv(nome: string, linhas: (string | number | undefined)[][]) {
  const cel = (v: string | number | undefined) => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : v ?? '';
    if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = `'${s}`; // evita que o Excel execute o texto como fórmula
    return `"${s.replace(/"/g, '""')}"`;
  };
  baixarArquivo(nome, '\ufeff' + linhas.map((l) => l.map(cel).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
}

export function CarregandoDados({ children }: { children: ReactNode }) {
  const { carregado } = useDados();
  return carregado ? <>{children}</> : <div className="pagina"><p className="muted">Carregando os dados da clínica… No primeiro acesso deste aparelho pode levar alguns segundos.</p></div>;
}
export { Campo };
