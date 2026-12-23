import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Pencil, ShoppingCart, Stethoscope } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo, Chips, Modal, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtHora } from '../../utils/format';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { BotaoZap, Cabecalho, opcoes, SeletorCliente, SelProfissional, STATUS_AGENDA, TIPOS_AGENDA } from '../comum';
import { agrupar, dia, fmtDia, novoId, somaDias, somaMeses } from '../regras';
import type { Agendamento, Operacao, StatusAgenda, TipoAgenda } from '../tipos';

const PX_HORA = 80;
const minutos = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const fimDe = (a: Pick<Agendamento, 'inicio' | 'duracaoMin'>) => new Date(new Date(a.inicio).getTime() + a.duracaoMin * 60_000).toISOString();

/** Põe lado a lado os horários que se sobrepõem */
function faixas(l: Agendamento[]) {
  const ord = [...l].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const out: { a: Agendamento; col: number; de: number }[] = [];
  let grupo: typeof out = [];
  let fim = '';
  const fechar = () => { const n = Math.max(0, ...grupo.map((g) => g.col)) + 1; grupo.forEach((g) => { g.de = n; }); grupo = []; };
  for (const a of ord) {
    if (a.inicio >= fim) fechar();
    let col = 0;
    while (grupo.some((g) => g.col === col && fimDe(g.a) > a.inicio)) col++;
    const x = { a, col, de: 1 };
    grupo.push(x); out.push(x);
    if (fimDe(a) > fim) fim = fimDe(a);
  }
  fechar();
  return out;
}

export default function AgendaClinica() {
  const g = useGestao();
  const { db, agora } = useStore();
  const lista = useLista('agendamentos');
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const [data, setData] = useState(dia());
  const [modo, setModo] = useState<'dia' | 'semana'>('dia');
  const [tipo, setTipo] = useState<TipoAgenda>();
  const [form, setForm] = useState<Partial<Agendamento> | null>(null);
  const [verId, setVerId] = useState<string | null>(null);
  const hoje = dia(agora);
  const segunda = somaDias(data, -((new Date(data + 'T12:00').getDay() + 6) % 7));
  const dias = modo === 'dia' ? [data] : Array.from({ length: 7 }, (_, i) => somaDias(segunda, i));
  const doPeriodo = useMemo(() => lista.filter((a) => a.status !== 'cancelado' && dias.includes(dia(a.inicio)) && (!tipo || a.tipo === tipo)), [lista, dias.join(), tipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const colunas = modo === 'semana'
    ? dias.map((d) => ({ id: d, titulo: new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }), itens: doPeriodo.filter((a) => dia(a.inicio) === d), data: d, prof: undefined as string | undefined }))
    : (() => {
      const porProf = agrupar(doPeriodo, (a) => a.profissional ?? '');
      const nomes = [...new Set([...db.config.equipe.filter((e) => e.ativo && e.funcao === 'veterinario').map((e) => e.nome), ...porProf.keys()])].filter(Boolean);
      const cs = nomes.map((n) => ({ id: n, titulo: n, itens: porProf.get(n) ?? [], data, prof: n as string | undefined }));
      if (porProf.has('') || !cs.length) cs.push({ id: '', titulo: 'Sem profissional definido', itens: porProf.get('') ?? [], data, prof: undefined });
      return cs;
    })();
  const abre = Math.min(g.horaAbre, ...doPeriodo.map((a) => Math.floor(minutos(a.inicio) / 60)));
  const fecha = Math.max(g.horaFecha, ...doPeriodo.map((a) => Math.min(24, Math.ceil((minutos(a.inicio) + a.duracaoMin) / 60))));
  const horas = Array.from({ length: fecha - abre }, (_, i) => abre + i);
  const passo = modo === 'dia' ? 1 : 7;
  const ver = lista.find((a) => a.id === verId);

  return (
    <div className="pagina">
      <Cabecalho titulo="Agenda" sub={modo === 'dia' ? new Date(data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : `${fmtDia(dias[0])} a ${fmtDia(dias[6])}`}>
        <div className="nav-dia"><button className="btn-icone" aria-label="Anterior" onClick={() => setData(somaDias(data, -passo))}><ChevronLeft size={18} /></button><button className="btn btn-sm btn-fantasma" onClick={() => setData(hoje)}>Hoje</button><button className="btn-icone" aria-label="Próximo" onClick={() => setData(somaDias(data, passo))}><ChevronRight size={18} /></button></div>
        <input type="date" className="input-data" aria-label="Ir para a data" value={data} onChange={(e) => e.target.value && setData(e.target.value)} />
        <div className="seg"><button className={modo === 'dia' ? 'ativo' : ''} onClick={() => setModo('dia')}>Dia</button><button className={modo === 'semana' ? 'ativo' : ''} onClick={() => setModo('semana')}>Semana</button></div>
        <button className="btn btn-primario" onClick={() => setForm({ inicio: new Date(`${data}T${String(g.horaAbre).padStart(2, '0')}:00`).toISOString() })}><Plus size={18} /> Agendar</button>
      </Cabecalho>
      <Chips<TipoAgenda> valor={tipo} onChange={setTipo} opcoes={opcoes(TIPOS_AGENDA)} />
      <div className="cartao ag-wrap">
        <div className="ag-grade" style={{ gridTemplateColumns: `52px repeat(${colunas.length}, minmax(${modo === 'dia' ? 190 : 130}px, 1fr))` }}>
          <div className="ag-canto" />
          {colunas.map((c) => <div key={c.id} className={`ag-titulo ${modo === 'semana' && c.data === hoje ? 'ag-hoje' : ''}`}>{c.titulo}<small>{c.itens.length || ''}</small></div>)}
          <div className="ag-horas">{horas.map((h) => <div key={h} style={{ height: PX_HORA }}>{String(h).padStart(2, '0')}:00</div>)}</div>
          {colunas.map((c) => (
            <div key={c.id} className="ag-coluna" style={{ height: horas.length * PX_HORA }}>
              {horas.flatMap((h) => [0, 30].map((m) => { const hh = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; return <button key={hh} className="ag-vaga" style={{ height: PX_HORA / 2 }} aria-label={`Agendar ${c.titulo} às ${hh}`} onClick={() => setForm({ inicio: new Date(`${c.data}T${hh}`).toISOString(), profissional: c.prof })}><span>+ {hh}</span></button>; }))}
              {c.data === hoje && agora.getHours() >= abre && agora.getHours() < fecha && <div className="ag-agora" style={{ top: ((agora.getHours() - abre) * 60 + agora.getMinutes()) * PX_HORA / 60 }} />}
              {faixas(c.itens).map(({ a, col, de }) => (
                <button key={a.id} className={`ag-item ag-${a.status}`} style={{ top: (minutos(a.inicio) - abre * 60) * PX_HORA / 60, height: Math.max(26, a.duracaoMin * PX_HORA / 60 - 2), left: `calc(${(col / de) * 100}% + 2px)`, width: `calc(${100 / de}% - 4px)`, ['--cor' as string]: TIPOS_AGENDA[a.tipo].cor }} onClick={() => setVerId(a.id)}>
                  <b>{fmtHora(a.inicio)} {pets.get(a.petId ?? '')?.nome ?? clientes.get(a.clienteId)?.nome}</b><small>{TIPOS_AGENDA[a.tipo].r} • {STATUS_AGENDA[a.status].r}</small>
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      {form && <AgendaForm inicial={form} onFechar={() => setForm(null)} />}
      {ver && <Detalhe a={ver} onFechar={() => setVerId(null)} onEditar={() => { setForm(ver); setVerId(null); }} />}
    </div>
  );
}

function Detalhe({ a, onFechar, onEditar }: { a: Agendamento; onFechar: () => void; onEditar: () => void }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const pode = usePode();
  const c = useMapa('clientes').get(a.clienteId);
  const p = useMapa('pets').get(a.petId ?? '');
  return (
    <Modal aberto onFechar={onFechar} titulo={`${TIPOS_AGENDA[a.tipo].r} — ${p?.nome ?? c?.nome ?? ''}`} rodape={<>
      <button className="btn btn-secundario" onClick={onEditar}><Pencil size={15} /> Editar</button><span className="flex1" />
      {pode.vender && <button className="btn btn-secundario" onClick={() => ir(`/venda/nova?cliente=${a.clienteId}${a.petId ? `&pet=${a.petId}` : ''}`)}><ShoppingCart size={15} /> Cobrar</button>}
      {pode.atender && a.petId && a.tipo !== 'banho_tosa' && <button className="btn btn-primario" onClick={() => { gravar({ colecao: 'agendamentos', dados: { ...a, status: 'em_atendimento' } }); ir(`/atender/${a.petId}?ag=${a.id}`); }}><Stethoscope size={15} /> Atender</button>}
    </>}>
      <div className="aba-conteudo">
        <p className="sem-margem"><b>{fmtDia(a.inicio)} às {fmtHora(a.inicio)}</b> ({a.duracaoMin} min){a.profissional && ` • ${a.profissional}`}</p>
        <p className="sem-margem">Tutor: <a href={`#/cliente/${a.clienteId}`}>{c?.nome}</a> {c?.telefone}{p && <> • Pet: <a href={`#/pet/${p.id}`}>{p.nome}</a></>}</p>
        {a.obs && <p className="sem-margem pre">{a.obs}</p>}
        <Campo rotulo="Situação"><Chips<StatusAgenda> permitirLimpar={false} valor={a.status} onChange={(v) => { if (!v) return; gravar({ colecao: 'agendamentos', dados: { ...a, status: v } }); if (v === 'cancelado') onFechar(); }} opcoes={opcoes(STATUS_AGENDA)} /></Campo>
        <div><BotaoZap telefone={c?.telefone} bloqueado={c?.naoContatar} rotulo="Confirmar por WhatsApp" texto={preencher(g.mensagens.agenda, { tutor: c?.nome.split(' ')[0], pet: p?.nome ?? 'seu pet', clinica: db.config.clinica, data: fmtDia(a.inicio), hora: fmtHora(a.inicio), item: TIPOS_AGENDA[a.tipo].r.toLowerCase() })} /></div>
      </div>
    </Modal>
  );
}

export function AgendaForm({ inicial, onFechar, onSalvo }: { inicial: Partial<Agendamento>; onFechar: () => void; onSalvo?: () => void }) {
  const { gravar } = useDados();
  const g = useGestao();
  const toast = useToast();
  const { agora } = useStore();
  const lista = useLista('agendamentos');
  const [f, setF] = useState<Partial<Agendamento>>(() => ({ tipo: 'consulta', duracaoMin: g.duracaoPadraoMin, status: 'agendado', ...inicial }));
  const [dt, setDt] = useState(() => { const d = new Date(inicial.inicio ?? agora); if (!inicial.inicio) { d.setHours(d.getHours() + 1, 0, 0, 0); } return { d: dia(d), h: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }; });
  const [rep, setRep] = useState({ cada: 0, vezes: 4 });
  const set = (x: Partial<Agendamento>) => setF((a) => ({ ...a, ...x }));
  const inicio = dt.d && dt.h ? new Date(`${dt.d}T${dt.h}`).toISOString() : '';
  const fim = inicio && fimDe({ inicio, duracaoMin: f.duracaoMin ?? 30 });
  const choque = f.profissional && inicio ? lista.find((a) => a.id !== f.id && a.profissional === f.profissional && !['cancelado', 'faltou', 'concluido'].includes(a.status) && a.inicio < fim && fimDe(a) > inicio) : undefined;
  const salvar = () => {
    if (!f.clienteId) return toast('Escolha o cliente', 'erro');
    if (!inicio) return toast('Informe data e hora', 'erro');
    const vezes = rep.cada && !f.id ? Math.min(52, Math.max(1, rep.vezes)) : 1;
    const serieId = vezes > 1 ? novoId() : f.serieId;
    gravar(Array.from({ length: vezes }, (_, i): Operacao => {
      const d = rep.cada === 30 ? somaMeses(dt.d, i) : somaDias(dt.d, rep.cada * i);
      return { colecao: 'agendamentos', dados: { ...(f as Agendamento), id: f.id ?? novoId(), inicio: new Date(`${d}T${dt.h}`).toISOString(), serieId, criadoEm: f.criadoEm ?? new Date().toISOString() } };
    }));
    toast(vezes > 1 ? `${vezes} horários marcados` : f.id ? 'Horário atualizado' : 'Horário marcado');
    onSalvo?.();
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Editar horário' : 'Agendar'} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar horário</button></>}>
      <div className="grade-form g4">
        <div className="campo span-4"><span className="campo-rotulo">Cliente e pet *</span><SeletorCliente clienteId={f.clienteId} petId={f.petId} onChange={(c, p) => set({ clienteId: c?.id, petId: p?.id })} /></div>
        <Campo rotulo="Tipo" span={4}><Chips<TipoAgenda> permitirLimpar={false} valor={f.tipo} onChange={(v) => v && set({ tipo: v })} opcoes={opcoes(TIPOS_AGENDA)} /></Campo>
        <Campo rotulo="Data"><input type="date" value={dt.d} onChange={(e) => setDt({ ...dt, d: e.target.value })} /></Campo>
        <Campo rotulo="Hora"><input type="time" value={dt.h} onChange={(e) => setDt({ ...dt, h: e.target.value })} /></Campo>
        <Campo rotulo="Duração"><select value={f.duracaoMin} onChange={(e) => set({ duracaoMin: +e.target.value })}>{[...new Set([15, 20, 30, 45, 60, 90, 120, 180, 240, f.duracaoMin ?? 30])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} min</option>)}</select></Campo>
        <Campo rotulo="Profissional"><SelProfissional valor={f.profissional} onChange={(v) => set({ profissional: v })} vazio="Qualquer um" /></Campo>
        {choque && <div className="alerta-box span-4"><span>{f.profissional} já tem {TIPOS_AGENDA[choque.tipo].r.toLowerCase()} às {fmtHora(choque.inicio)}. Dá para salvar mesmo assim.</span></div>}
        <Campo rotulo="Observações" span={4}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        {!f.id && <Campo rotulo="Repetir" span={2}><select value={rep.cada} onChange={(e) => setRep({ ...rep, cada: +e.target.value })}><option value={0}>Não repetir</option><option value={7}>Toda semana</option><option value={14}>A cada 15 dias (2 semanas)</option><option value={30}>Todo mês</option></select></Campo>}
        {!f.id && rep.cada > 0 && <Campo rotulo="Quantas vezes"><input type="number" min={2} max={52} value={rep.vezes} onChange={(e) => setRep({ ...rep, vezes: +e.target.value })} /></Campo>}
        {f.serieId && <Badge tom="info">Faz parte de uma série; só este horário será alterado</Badge>}
      </div>
    </Modal>
  );
}
