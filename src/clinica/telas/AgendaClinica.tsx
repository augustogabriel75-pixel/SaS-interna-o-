import { useMemo, useState } from 'react';
import { Lock, Plus, Pencil, ShoppingCart, Stethoscope } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo, Chips, Modal, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtHora } from '../../utils/format';
import { gestao, preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { BotaoZap, opcoes, SeletorCliente, SelProfissional, STATUS_AGENDA, TIPOS_AGENDA, TIPOS_RETORNO } from '../comum';
import { agrupar, bloqueioDe, dia, fmtDia, novoId, somaDias, somaMeses, type Retorno } from '../regras';
import { useRetornos } from './Relacionamento';
import { enderecoDe, moverTransporte, novoTransporte, servicoTaxi, somaMinutos } from '../planos';
import { STATUS_TAXI, TIPOS_TAXI } from './TaxiDog';
import type { Agendamento, Operacao, StatusAgenda, TipoAgenda, Transporte } from '../tipos';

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

type Modo = 'mes' | 'semana' | 'dia';
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const SEM_PROF = 'Sem profissional definido';

export default function AgendaClinica({ modoInicial }: { modoInicial?: string }) {
  const g = useGestao();
  const pode = usePode();
  const { db, agora } = useStore();
  const lista = useLista('agendamentos');
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const todosRetornos = useRetornos();
  const [data, setData] = useState(dia());
  const [modo, setModo] = useState<Modo>(modoInicial === 'dia' || modoInicial === 'semana' || modoInicial === 'mes' ? modoInicial : window.innerWidth < 700 ? 'dia' : 'mes');
  const [aba, setAba] = useState<'prof' | 'agenda' | 'retorno'>('prof');
  /** o que foi desmarcado nos filtros: "prof:Fulano", "agenda:consulta", "retorno:vacina" */
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<Partial<Agendamento> | null>(null);
  const [bloquear, setBloquear] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);
  const hoje = dia(agora);
  const domingo = (d: string) => somaDias(d, -new Date(d + 'T12:00').getDay());
  const mes = data.slice(0, 7);
  const inicioMes = domingo(`${mes}-01`);
  const semanas = Math.ceil((new Date(`${mes}-01T12:00`).getDay() + new Date(+mes.slice(0, 4), +mes.slice(5), 0).getDate()) / 7);
  const dias = modo === 'dia' ? [data] : Array.from({ length: modo === 'semana' ? 7 : semanas * 7 }, (_, i) => somaDias(modo === 'semana' ? domingo(data) : inicioMes, i));
  const [de, ate] = [dias[0], dias[dias.length - 1]];

  const doPeriodo = useMemo(() => lista.filter((a) => a.status !== 'cancelado' && dia(a.inicio) >= de && dia(a.inicio) <= ate && !fora.has(`agenda:${a.tipo}`) && !fora.has(`prof:${a.profissional ?? SEM_PROF}`)).sort((a, b) => a.inicio.localeCompare(b.inicio)), [lista, de, ate, fora]);
  const retornosPorDia = useMemo(() => agrupar(todosRetornos.filter((r) => r.prev.proximaEm! >= de && r.prev.proximaEm! <= ate && !fora.has(`retorno:${r.prev.tipo}`)), (r) => r.prev.proximaEm), [todosRetornos, de, ate, fora]);
  const porDia = useMemo(() => agrupar(doPeriodo, (a) => dia(a.inicio)), [doPeriodo]);
  const profissionais = useMemo(() => [...new Set([...db.config.equipe.filter((e) => e.ativo).map((e) => e.nome), ...lista.map((a) => a.profissional ?? '')])].filter(Boolean).sort((a, b) => a.localeCompare(b)).concat(SEM_PROF), [db.config.equipe, lista]);

  const colunas = modo === 'semana'
    ? dias.map((d) => ({ id: d, titulo: new Date(d + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }), itens: porDia.get(d) ?? [], data: d, prof: undefined as string | undefined }))
    : (() => {
      const porProf = agrupar(doPeriodo, (a) => a.profissional ?? '');
      const nomes = [...new Set([...db.config.equipe.filter((e) => e.ativo && e.funcao === 'veterinario' && !fora.has(`prof:${e.nome}`)).map((e) => e.nome), ...porProf.keys()])].filter(Boolean);
      const cs = nomes.map((n) => ({ id: n, titulo: n, itens: porProf.get(n) ?? [], data, prof: n as string | undefined }));
      if (porProf.has('') || !cs.length) cs.push({ id: '', titulo: SEM_PROF, itens: porProf.get('') ?? [], data, prof: undefined });
      return cs;
    })();
  const naGrade = modo === 'mes' ? [] : doPeriodo;
  const abre = Math.min(g.horaAbre, ...naGrade.map((a) => Math.floor(minutos(a.inicio) / 60)));
  const fecha = Math.max(g.horaFecha, ...naGrade.map((a) => Math.min(24, Math.ceil((minutos(a.inicio) + a.duracaoMin) / 60))));
  const horas = Array.from({ length: Math.max(1, fecha - abre) }, (_, i) => abre + i);
  const ver = lista.find((a) => a.id === verId);
  const andar = (n: 1 | -1) => setData(modo === 'mes' ? somaMeses(`${mes}-01`, n) : somaDias(data, n * (modo === 'dia' ? 1 : 7)));
  const as = (d: string, h = g.horaAbre) => new Date(`${d}T${String(h).padStart(2, '0')}:00`).toISOString();
  const titulo = modo === 'mes' ? new Date(`${mes}-01T12:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', ' ') : modo === 'dia' ? new Date(data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : `${fmtDia(de)} a ${fmtDia(ate)}`;
  const marcar = (k: string) => setFora((f) => { const n = new Set(f); if (!n.delete(k)) n.add(k); return n; });
  const filtros: [string, string][] = aba === 'prof' ? profissionais.map((p) => [`prof:${p}`, p]) : aba === 'agenda' ? opcoes(TIPOS_AGENDA).map((o) => [`agenda:${o.v}`, o.r]) : Object.entries(TIPOS_RETORNO).map(([k, r]) => [`retorno:${k}`, r]);
  const retorno = (r: Retorno) => <a key={r.prev.id} className="mes-item mes-retorno" href={`#/pet/${r.pet.id}/${r.prev.tipo === 'vacina' ? 'vacinas' : 'vermifugos'}`} title={`${TIPOS_RETORNO[r.prev.tipo]}: ${r.prev.nome}, ${r.pet.nome}, ${r.cliente.nome}`}><b>Retorno</b> {r.pet.nome}: {r.prev.nome}</a>;

  return (
    <div className="pagina">
      <div className="agenda-tela">
        <aside className="agenda-filtros">
          <h1>Agenda</h1>
          <button className="btn btn-sucesso" onClick={() => setForm({ inicio: as(modo === 'mes' && mes === hoje.slice(0, 7) ? hoje : data) })}>Adicionar agendamento</button>
          <h2>Filtros</h2>
          <div className="abas-cliente" role="tablist">{([['prof', 'Funcionários'], ['agenda', 'Agenda'], ['retorno', 'Retorno']] as const).map(([k, r]) => <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>{r}</button>)}</div>
          <div className="lista-check">{filtros.map(([k, r]) => <label key={k} className="check"><input type="checkbox" checked={!fora.has(k)} onChange={() => marcar(k)} /> {r}</label>)}</div>
          {fora.size > 0 && <button className="link" onClick={() => setFora(new Set())}>Marcar todos</button>}
        </aside>
        <section className="agenda-principal">
          <div className="agenda-barra">
            <div className="acoes"><div className="grupo-bt"><button onClick={() => andar(-1)}>Anterior</button><button onClick={() => andar(1)}>Próximo</button></div><button className="bt-claro" onClick={() => setData(hoje)}>{modo === 'mes' ? 'Esse mês' : modo === 'semana' ? 'Essa semana' : 'Hoje'}</button><input type="date" className="input-data" aria-label="Ir para a data" value={data} onChange={(e) => e.target.value && setData(e.target.value)} /></div>
            <h2>{titulo}</h2>
            <div className="acoes">{(pode.configurar || g.bloqueios.length > 0) && <button className="bt-claro" onClick={() => setBloquear(true)}><Lock size={15} /> Data bloqueada</button>}<div className="grupo-bt">{([['mes', 'Listar Mês'], ['semana', 'Listar Semana'], ['dia', 'Listar dia']] as const).map(([k, r]) => <button key={k} className={modo === k ? 'ativo' : ''} aria-pressed={modo === k} onClick={() => setModo(k)}>{r}</button>)}</div></div>
          </div>
          {modo === 'mes' ? (
            <div className="mes-wrap"><div className="mes">
              {DIAS.map((d) => <div key={d} className="mes-cab">{d}</div>)}
              {dias.map((d) => {
                const b = bloqueioDe(g.bloqueios, d);
                const itens = [...(retornosPorDia.get(d) ?? []).map(retorno), ...(porDia.get(d) ?? []).map((a) => <button key={a.id} className={`mes-item ag-${a.status}`} title={`${TIPOS_AGENDA[a.tipo].r}, ${clientes.get(a.clienteId)?.nome ?? ''}`} onClick={() => setVerId(a.id)}><b>{fmtHora(a.inicio)}</b> {TIPOS_AGENDA[a.tipo].r}: {pets.get(a.petId ?? '')?.nome ?? clientes.get(a.clienteId)?.nome}</button>)];
                // horário marcado nunca fica escondido atrás de "mais"
                const corte = Math.max(5, itens.length - (retornosPorDia.get(d)?.length ?? 0));
                const mostra = itens.length > corte ? itens.slice(itens.length - corte) : itens;
                return (
                  <div key={d} className={`mes-dia ${d.slice(0, 7) !== mes ? 'outro' : ''} ${d === hoje ? 'hoje' : ''} ${b ? 'bloqueado' : ''}`} data-dia={d}>
                    <div className="mes-num"><button className="mes-add" aria-label={`Agendar em ${fmtDia(d)}`} title="Agendar neste dia" disabled={!!b} onClick={() => setForm({ inicio: as(d) })}><Plus size={14} /></button><button aria-label={`Abrir ${fmtDia(d)}`} onClick={() => { setData(d); setModo('dia'); }}>{+d.slice(8)}</button></div>
                    {b && <span className="mes-item mes-bloqueio"><Lock size={11} /> {b.motivo || 'Bloqueado'}</span>}
                    {mostra}
                    {itens.length > corte && <button className="link" onClick={() => { setData(d); setModo('dia'); }}>mais {itens.length - corte}</button>}
                  </div>);
              })}
            </div></div>
          ) : <>
            {modo === 'dia' && (retornosPorDia.get(data)?.length ?? 0) > 0 && <div className="dia-retornos">{retornosPorDia.get(data)!.map(retorno)}</div>}
            {modo === 'dia' && bloqueioDe(g.bloqueios, data) && <div className="alerta-box"><Lock size={16} /><span>Data bloqueada: {bloqueioDe(g.bloqueios, data)!.motivo || 'sem atendimento'}</span></div>}
            <div className="cartao ag-wrap">
              <div className="ag-grade" style={{ gridTemplateColumns: `52px repeat(${colunas.length}, minmax(${modo === 'dia' ? 190 : 130}px, 1fr))` }}>
                <div className="ag-canto" />
                {colunas.map((c) => <div key={c.id} className={`ag-titulo ${modo === 'semana' && c.data === hoje ? 'ag-hoje' : ''}`}>{c.titulo}<small>{c.itens.length || ''}</small>{modo === 'semana' && (retornosPorDia.get(c.data) ?? []).slice(0, 4).map(retorno)}</div>)}
                <div className="ag-horas">{horas.map((h) => <div key={h} style={{ height: PX_HORA }}>{String(h).padStart(2, '0')}:00</div>)}</div>
                {colunas.map((c) => (
                  <div key={c.id} className="ag-coluna" style={{ height: horas.length * PX_HORA }}>
                    {horas.flatMap((h) => [0, 30].map((m) => { const hh = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; return <button key={hh} className="ag-vaga" style={{ height: PX_HORA / 2 }} aria-label={`Agendar ${c.titulo} às ${hh}`} onClick={() => setForm({ inicio: new Date(`${c.data}T${hh}`).toISOString(), profissional: c.prof })}><span>+ {hh}</span></button>; }))}
                    {c.data === hoje && agora.getHours() >= abre && agora.getHours() < fecha && <div className="ag-agora" style={{ top: ((agora.getHours() - abre) * 60 + agora.getMinutes()) * PX_HORA / 60 }} />}
                    {faixas(c.itens).map(({ a, col, de: n }) => (
                      <button key={a.id} className={`ag-item ag-${a.status}`} style={{ top: (minutos(a.inicio) - abre * 60) * PX_HORA / 60, height: Math.max(26, a.duracaoMin * PX_HORA / 60 - 2), left: `calc(${(col / n) * 100}% + 2px)`, width: `calc(${100 / n}% - 4px)`, ['--cor' as string]: TIPOS_AGENDA[a.tipo].cor }} onClick={() => setVerId(a.id)}>
                        <b>{fmtHora(a.inicio)} {pets.get(a.petId ?? '')?.nome ?? clientes.get(a.clienteId)?.nome}</b><small>{TIPOS_AGENDA[a.tipo].r} • {STATUS_AGENDA[a.status].r}</small>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </>}
        </section>
      </div>
      {form && <AgendaForm inicial={form} onFechar={() => setForm(null)} />}
      {ver && <Detalhe a={ver} onFechar={() => setVerId(null)} onEditar={() => { setForm(ver); setVerId(null); }} />}
      {bloquear && <Bloqueios inicial={data < hoje ? hoje : data} onFechar={() => setBloquear(false)} />}
    </div>
  );
}

/** Feriados, folgas e dias sem atendimento */
function Bloqueios({ inicial, onFechar }: { inicial: string; onFechar: () => void }) {
  const { atualizar } = useStore();
  const g = useGestao();
  const pode = usePode();
  const toast = useToast();
  const marcados = useLista('agendamentos');
  const [f, setF] = useState({ de: inicial, ate: inicial, motivo: '' });
  const gravarBloqueios = (fn: (l: typeof g.bloqueios) => typeof g.bloqueios) => atualizar((d) => { const x = structuredClone(gestao(d.config)); x.bloqueios = fn(x.bloqueios); d.config.gestao = x; });
  const salvar = () => {
    if (f.ate < f.de) return toast('A data final vem antes da inicial', 'erro');
    gravarBloqueios((l) => [...l, { id: novoId(), ...f, motivo: f.motivo.trim() }]);
    const n = marcados.filter((a) => ['agendado', 'confirmado'].includes(a.status) && dia(a.inicio) >= f.de && dia(a.inicio) <= f.ate).length;
    toast(n ? `Data bloqueada. Atenção: ${n} horário(s) já marcado(s) nesse período` : 'Data bloqueada', n ? 'erro' : 'ok');
    setF({ ...f, motivo: '' });
  };
  return (
    <Modal aberto onFechar={onFechar} titulo="Datas bloqueadas" rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Fechar</button></>}>
      <div className="aba-conteudo">
        {pode.configurar && <div className="grade-form g2">
          <Campo rotulo="De"><input id="bl-de" type="date" value={f.de} onChange={(e) => e.target.value && setF({ ...f, de: e.target.value, ate: f.ate < e.target.value ? e.target.value : f.ate })} /></Campo>
          <Campo rotulo="Até"><input id="bl-ate" type="date" value={f.ate} onChange={(e) => e.target.value && setF({ ...f, ate: e.target.value })} /></Campo>
          <Campo rotulo="Motivo" span={2}><input id="bl-motivo" value={f.motivo} placeholder="Feriado, folga, curso" onChange={(e) => setF({ ...f, motivo: e.target.value })} /></Campo>
          <button className="btn btn-primario alinha-inicio" onClick={salvar}>Bloquear</button>
        </div>}
        {g.bloqueios.length ? <div className="lista-simples">{[...g.bloqueios].sort((a, b) => b.de.localeCompare(a.de)).map((b) => <div key={b.id} className="item-simples"><span className="flex1"><b>{fmtDia(b.de)}{b.ate !== b.de && ` a ${fmtDia(b.ate)}`}</b> {b.motivo}</span>{pode.configurar && <button className="btn btn-sm btn-secundario" onClick={() => gravarBloqueios((l) => l.filter((x) => x.id !== b.id))}>Desbloquear</button>}</div>)}</div> : <p className="muted">Nenhuma data bloqueada.</p>}
      </div>
    </Modal>
  );
}

function Detalhe({ a, onFechar, onEditar }: { a: Agendamento; onFechar: () => void; onEditar: () => void }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const pode = usePode();
  const c = useMapa('clientes').get(a.clienteId);
  const p = useMapa('pets').get(a.petId ?? '');
  const taxi = useLista('transportes').find((t) => t.agendamentoId === a.id && t.status !== 'cancelado');
  return (
    <Modal aberto onFechar={onFechar} titulo={`${TIPOS_AGENDA[a.tipo].r} — ${p?.nome ?? c?.nome ?? ''}`} rodape={<>
      <button className="btn btn-secundario" onClick={onEditar}><Pencil size={15} /> Editar</button><span className="flex1" />
      {pode.vender && <button className="btn btn-secundario" onClick={() => ir(`/venda/nova?cliente=${a.clienteId}${a.petId ? `&pet=${a.petId}` : ''}`)}><ShoppingCart size={15} /> Cobrar</button>}
      {pode.atender && a.petId && a.tipo !== 'banho_tosa' && <button className="btn btn-primario" onClick={() => { gravar({ colecao: 'agendamentos', dados: { ...a, status: 'em_atendimento' } }); ir(`/atender/${a.petId}?ag=${a.id}`); }}><Stethoscope size={15} /> Atender</button>}
    </>}>
      <div className="aba-conteudo">
        <p className="sem-margem"><b>{fmtDia(a.inicio)} às {fmtHora(a.inicio)}</b> ({a.duracaoMin} min){a.profissional && ` • ${a.profissional}`}</p>
        <p className="sem-margem">Tutor: <a href={`#/cliente/${a.clienteId}`}>{c?.nome}</a> {c?.telefone}{p && <> • Pet: <a href={`#/pet/${p.id}`}>{p.nome}</a></>}</p>
        {taxi && <p className="sem-margem">Taxi Dog: <a href={`#/taxidog?data=${taxi.data}`}>{TIPOS_TAXI[taxi.tipo]}</a> {[taxi.horaBusca && `busca às ${taxi.horaBusca}`, taxi.horaEntrega && `entrega às ${taxi.horaEntrega}`].filter(Boolean).join(', ')} <Badge tom={STATUS_TAXI[taxi.status].tom}>{STATUS_TAXI[taxi.status].r}</Badge></p>}
        {a.obs && <p className="sem-margem pre">{a.obs}</p>}
        <Campo rotulo="Situação"><Chips<StatusAgenda> permitirLimpar={false} valor={a.status} onChange={(v) => { if (!v) return; gravar([{ colecao: 'agendamentos', dados: { ...a, status: v } }, ...(taxi?.status === 'agendado' && (v === 'cancelado' || v === 'faltou') ? [{ colecao: 'transportes' as const, dados: { ...taxi, status: 'cancelado' as const } }] : [])]); if (v === 'cancelado') onFechar(); }} opcoes={opcoes(STATUS_AGENDA)} /></Campo>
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
  const produtos = useLista('produtos');
  const cliente = useMapa('clientes').get(f.clienteId ?? '');
  const viagem = useLista('transportes').find((t) => !!f.id && t.agendamentoId === f.id && t.status !== 'cancelado');
  const [taxi, setTaxi] = useState<Transporte['tipo'] | ''>('');
  const set = (x: Partial<Agendamento>) => setF((a) => ({ ...a, ...x }));
  const inicio = dt.d && dt.h ? new Date(`${dt.d}T${dt.h}`).toISOString() : '';
  const fim = inicio && fimDe({ inicio, duracaoMin: f.duracaoMin ?? 30 });
  const choque = f.profissional && inicio ? lista.find((a) => a.id !== f.id && a.profissional === f.profissional && !['cancelado', 'faltou', 'concluido'].includes(a.status) && a.inicio < fim && fimDe(a) > inicio) : undefined;
  const bloqueado = bloqueioDe(g.bloqueios, dt.d);
  const salvar = () => {
    if (!f.clienteId) return toast('Escolha o cliente', 'erro');
    if (!inicio) return toast('Informe data e hora', 'erro');
    const vezes = rep.cada && !f.id ? Math.min(52, Math.max(1, rep.vezes)) : 1;
    const serieId = vezes > 1 ? novoId() : f.serieId;
    const mudouDia = !inicial.id || dia(inicial.inicio) !== dt.d;
    const datas = Array.from({ length: vezes }, (_, i) => (rep.cada === 30 ? somaMeses(dt.d, i) : somaDias(dt.d, rep.cada * i)));
    const livres = mudouDia ? datas.filter((d) => !bloqueioDe(g.bloqueios, d)) : datas;
    if (!livres.length) return toast(`Data bloqueada na agenda${bloqueado?.motivo ? `: ${bloqueado.motivo}` : ''}`, 'erro');
    const criadoEm = new Date().toISOString();
    gravar(livres.flatMap((d, i): Operacao[] => {
      const ag: Agendamento = { ...(f as Agendamento), id: i === 0 && f.id ? f.id : novoId(), inicio: new Date(`${d}T${dt.h}`).toISOString(), serieId, criadoEm: f.criadoEm ?? criadoEm };
      const ops: Operacao[] = [{ colecao: 'agendamentos', dados: ag }];
      if (viagem && inicial.inicio && inicial.inicio !== ag.inicio) ops.push({ colecao: 'transportes', dados: moverTransporte(viagem, inicial.inicio, ag.inicio) });
      if (taxi && !viagem) ops.push({ colecao: 'transportes', dados: novoTransporte({
        clienteId: ag.clienteId, petId: ag.petId, data: d, tipo: taxi, agendamentoId: ag.id, endereco: enderecoDe(cliente), valor: servicoTaxi(produtos, criadoEm).produto.preco,
        horaBusca: taxi === 'levar' ? undefined : somaMinutos(dt.h, -40), horaEntrega: taxi === 'buscar' ? undefined : somaMinutos(dt.h, ag.duracaoMin),
      }, criadoEm) });
      return ops;
    }));
    toast(livres.length < datas.length ? `${livres.length} horário(s) marcado(s); ${datas.length - livres.length} data(s) bloqueada(s) ficaram de fora` : vezes > 1 ? `${vezes} horários marcados` : f.id ? 'Horário atualizado' : 'Horário marcado');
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
        {bloqueado && <div className="alerta-box span-4"><span>Data bloqueada na agenda{bloqueado.motivo && `: ${bloqueado.motivo}`}.</span></div>}
        {choque && <div className="alerta-box span-4"><span>{f.profissional} já tem {TIPOS_AGENDA[choque.tipo].r.toLowerCase()} às {fmtHora(choque.inicio)}. Dá para salvar mesmo assim.</span></div>}
        <Campo rotulo="Observações" span={4}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        {!f.id && <Campo rotulo="Repetir" span={2}><select value={rep.cada} onChange={(e) => setRep({ ...rep, cada: +e.target.value })}><option value={0}>Não repetir</option><option value={7}>Toda semana</option><option value={14}>A cada 15 dias (2 semanas)</option><option value={30}>Todo mês</option></select></Campo>}
        {!f.id && rep.cada > 0 && <Campo rotulo="Quantas vezes"><input type="number" min={2} max={52} value={rep.vezes} onChange={(e) => setRep({ ...rep, vezes: +e.target.value })} /></Campo>}
        {viagem ? <small className="span-4 muted">Tem Taxi Dog marcado. Se mudar o horário aqui, a viagem acompanha.</small> : <Campo rotulo="Taxi Dog" span={2} dica={taxi ? `Busca 40 min antes e leva no fim; ajuste em Agendamentos → Taxi Dog.${enderecoDe(cliente) ? '' : ' O cliente está sem endereço no cadastro.'}` : undefined}><select id="ag-taxi" value={taxi} onChange={(e) => setTaxi(e.target.value as typeof taxi)}><option value="">Não</option>{opcoes(TIPOS_TAXI).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select></Campo>}
        {f.serieId && <Badge tom="info">Faz parte de uma série; só este horário será alterado</Badge>}
      </div>
    </Modal>
  );
}
