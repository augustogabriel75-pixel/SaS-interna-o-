import { useMemo, useState } from 'react';
import { BellRing, Cake, CalendarPlus, Check, Download, Syringe, UserX } from 'lucide-react';
import { useStore } from '../../store';
import { Badge, Chips, Stat, Vazio, useToast } from '../../components/ui';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { baixarCsv, BotaoZap, Cabecalho, CampoBusca, IconePet, opcoes, TIPOS_RETORNO, useLimite, useUsuario } from '../comum';
import { normalizar } from '../../data/diagnosticos';
import { clientesSumidos, dia, diasEntre, fmtDia, idadeTexto, moeda, novoId, retornos, somaDias, type FontesVisita, type Retorno } from '../regras';
import type { Agendamento, Contato, TipoRetorno } from '../tipos';
import { AgendaForm } from './AgendaClinica';
import { PreventivoForm } from './PetFicha';

/** Tudo o que conta como visita do cliente */
export function useFontes(): FontesVisita {
  const { db } = useStore();
  const vendas = useLista('vendas');
  const atendimentos = useLista('atendimentos');
  const agendamentos = useLista('agendamentos');
  const preventivos = useLista('preventivos');
  return useMemo(() => ({ vendas, atendimentos, agendamentos, preventivos, internacoes: db.pacientes }), [vendas, atendimentos, agendamentos, preventivos, db.pacientes]);
}
export function useRetornos() {
  const preventivos = useLista('preventivos');
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const hoje = dia();
  return useMemo(() => retornos(preventivos, pets, clientes, hoje), [preventivos, pets, clientes, hoje]);
}
const primeiro = (nome: string) => nome.trim().split(/\s+/)[0];
const Avisado = ({ em }: { em?: string }) => (em ? <Badge tom="info"><Check size={11} /> Avisado {fmtDia(em)}</Badge> : null);

type Faixa = 'vencidos' | 'hoje' | 'proximos' | 'mes' | 'todos';

export function Retornos() {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const eu = useUsuario();
  const toast = useToast();
  const todos = useRetornos();
  const agendamentos = useLista('agendamentos');
  const [faixa, setFaixa] = useState<Faixa>('proximos');
  const [tipo, setTipo] = useState<TipoRetorno>();
  const [soSemAviso, setSoSemAviso] = useState(false);
  const [q, setQ] = useState('');
  const [agendar, setAgendar] = useState<Partial<Agendamento> | null>(null);
  const [renovar, setRenovar] = useState<Retorno | null>(null);
  const n = g.diasAvisoRetorno;
  const naFaixa = (f: Faixa, d: number) => (f === 'vencidos' ? d < 0 : f === 'hoje' ? d === 0 : f === 'proximos' ? d >= -30 && d <= n : f === 'mes' ? d >= 0 && d <= 30 : true);
  const lista = useMemo(() => todos.filter((r) => naFaixa(faixa, r.dias) && (!tipo || r.prev.tipo === tipo) && (!soSemAviso || !r.ultimoContato) && (!q || normalizar(`${r.cliente.nome} ${r.pet.nome} ${r.prev.nome}`).includes(normalizar(q)))), [todos, faixa, tipo, soSemAviso, q, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const { visiveis, mais } = useLimite(lista);
  const futuros = useMemo(() => { const m = new Map<string, string>(); agendamentos.forEach((a) => a.petId && ['agendado', 'confirmado'].includes(a.status) && dia(a.inicio) >= dia() && m.set(a.petId, a.inicio)); return m; }, [agendamentos]);
  const avisar = (r: Retorno) => gravar({ colecao: 'preventivos', dados: { ...r.prev, contatos: [...(r.prev.contatos ?? []), { id: novoId(), data: new Date().toISOString(), por: eu, motivo: 'retorno' }] } });
  return (
    <div className="pagina">
      <Cabecalho titulo="Retornos" sub="Vacinas, vermífugos, carrapaticidas, medicamentos e outros itens recorrentes. Quando o pet renova, o aviso antigo some sozinho.">
        <button className="btn btn-secundario" onClick={() => baixarCsv('retornos.csv', [['Data', 'Tutor', 'Telefone', 'Pet', 'Item', 'Tipo', 'Último aviso'], ...lista.map((r) => [fmtDia(r.prev.proximaEm), r.cliente.nome, r.cliente.telefone, r.pet.nome, r.prev.nome, TIPOS_RETORNO[r.prev.tipo], r.ultimoContato && fmtDia(r.ultimoContato)])])}><Download size={16} /> Excel</button>
      </Cabecalho>
      <div className="stats stats-4">
        <Stat rotulo="Vencidos" valor={todos.filter((r) => naFaixa('vencidos', r.dias)).length} tom="perigo" icone={<BellRing size={20} />} onClick={() => setFaixa('vencidos')} />
        <Stat rotulo="Vencem hoje" valor={todos.filter((r) => r.dias === 0).length} tom="alerta" icone={<Syringe size={20} />} onClick={() => setFaixa('hoje')} />
        <Stat rotulo="Próximos 30 dias" valor={todos.filter((r) => naFaixa('mes', r.dias)).length} tom="info" icone={<Syringe size={20} />} onClick={() => setFaixa('mes')} />
        <Stat rotulo="Para avisar agora" valor={todos.filter((r) => naFaixa('proximos', r.dias) && !r.ultimoContato && !r.cliente.naoContatar).length} tom="ok" icone={<BellRing size={20} />} onClick={() => { setFaixa('proximos'); setSoSemAviso(true); }} />
      </div>
      <div className="cartao filtros filtros-col">
        <Chips<Faixa> permitirLimpar={false} valor={faixa} onChange={(v) => v && setFaixa(v)} opcoes={[{ v: 'proximos', r: `Hora de avisar (até ${n} dias)` }, { v: 'vencidos', r: 'Todos os vencidos' }, { v: 'hoje', r: 'Hoje' }, { v: 'mes', r: 'Próximos 30 dias' }, { v: 'todos', r: 'Todos' }]} />
        <Chips<TipoRetorno> valor={tipo} onChange={setTipo} opcoes={opcoes(TIPOS_RETORNO)} />
        <div className="linha-inline"><CampoBusca valor={q} onChange={setQ} placeholder="Tutor, pet ou item" /><label className="check"><input type="checkbox" checked={soSemAviso} onChange={(e) => setSoSemAviso(e.target.checked)} /> Só quem não foi avisado</label></div>
      </div>
      {!lista.length ? <Vazio icone={<Syringe size={34} />} titulo="Nenhum retorno nesta faixa" texto="Os avisos nascem quando um item com “aviso de retorno” é vendido para um pet, ou quando a vacina é registrada na ficha." /> : (
        <div className="cartao lista-simples">{visiveis.map((r) => { const ag = futuros.get(r.pet.id); return (
          <div key={r.prev.id} className="item-simples item-retorno">
            <IconePet especie={r.pet.especie} />
            <span className="flex1"><b><a href={`#/pet/${r.pet.id}/${r.prev.tipo === 'vacina' ? 'vacinas' : 'vermifugos'}`}>{r.pet.nome}</a></b> • {r.prev.nome}<small className="bloco muted"><a href={`#/cliente/${r.cliente.id}`}>{r.cliente.nome}</a> {r.cliente.telefone} • última em {fmtDia(r.prev.data)}</small></span>
            <span className="chips"><Badge tom={r.dias < 0 ? 'perigo' : r.dias <= 7 ? 'alerta' : 'neutro'}>{r.dias < 0 ? `Vencido há ${-r.dias} d` : r.dias === 0 ? 'Hoje' : `Em ${r.dias} d`} ({fmtDia(r.prev.proximaEm)})</Badge><Avisado em={r.ultimoContato} />{ag && <Badge tom="ok">Horário em {fmtDia(ag)}</Badge>}</span>
            <span className="acoes-linha">
              <BotaoZap telefone={r.cliente.telefone} bloqueado={r.cliente.naoContatar} onEnviar={() => avisar(r)} texto={preencher(g.mensagens.retorno, { tutor: primeiro(r.cliente.nome), pet: r.pet.nome, item: r.prev.nome, data: fmtDia(r.prev.proximaEm), clinica: db.config.clinica })} />
              <button className="btn btn-sm btn-secundario" onClick={() => setAgendar({ clienteId: r.cliente.id, petId: r.pet.id, tipo: r.prev.tipo === 'banho' ? 'banho_tosa' : r.prev.tipo === 'vacina' ? 'vacina' : 'retorno', obs: r.prev.nome })}><CalendarPlus size={14} /> Agendar</button>
              <button className="btn btn-sm btn-secundario" title="Registrar nova aplicação" onClick={() => setRenovar(r)}>Aplicado</button>
              <button className="btn btn-sm btn-fantasma" title="O tutor não vai repetir" onClick={() => { gravar({ colecao: 'preventivos', dados: { ...r.prev, dispensado: true } }); toast('Aviso dispensado', 'info'); }}>Dispensar</button>
            </span>
          </div>); })}</div>
      )}
      {mais}
      {agendar && <AgendaForm inicial={agendar} onFechar={() => setAgendar(null)} />}
      {renovar && <PreventivoForm inicial={{ petId: renovar.pet.id, clienteId: renovar.cliente.id, tipo: renovar.prev.tipo, nome: renovar.prev.nome, grupo: renovar.prev.grupo, produtoId: renovar.prev.produtoId, proximaEm: somaDias(dia(), Math.max(1, diasEntre(renovar.prev.data, renovar.prev.proximaEm!))) }} onFechar={() => setRenovar(null)} />}
    </div>
  );
}

export function Sumidos() {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const eu = useUsuario();
  const clientes = useLista('clientes');
  const pets = useLista('pets');
  const fontes = useFontes();
  const [limite, setLimite] = useState(g.diasSumido);
  const [semContato, setSemContato] = useState(false);
  const [q, setQ] = useState('');
  const hoje = dia();
  const todos = useMemo(() => clientesSumidos(clientes, pets, fontes, limite, hoje), [clientes, pets, fontes, limite, hoje]);
  const lista = useMemo(() => todos.filter((s) => (!semContato || !s.ultimoContato || diasEntre(dia(s.ultimoContato), hoje) > 30) && (!q || normalizar(`${s.cliente.nome} ${s.pets.map((p) => p.nome).join(' ')}`).includes(normalizar(q)))), [todos, semContato, q, hoje]);
  const { visiveis, mais } = useLimite(lista);
  const contato = (c: (typeof todos)[number]['cliente'], motivo: string) => { const n: Contato = { id: novoId(), data: new Date().toISOString(), por: eu, motivo }; gravar({ colecao: 'clientes', dados: { ...c, contatos: [...(c.contatos ?? []), n] } }); };
  return (
    <div className="pagina">
      <Cabecalho titulo="Clientes sumidos" sub="Quem não aparece na clínica há bastante tempo. Os que mais gastaram ficam no topo; quem já tem horário marcado não entra.">
        <button className="btn btn-secundario" onClick={() => baixarCsv(`clientes-sumidos-${limite}-dias.csv`, [['Tutor', 'Telefone', 'Pets', 'Última visita', 'Dias', 'Total gasto', 'Último contato'], ...lista.map((s) => [s.cliente.nome, s.cliente.telefone, s.pets.map((p) => p.nome).join(', '), s.ultima ? fmtDia(s.ultima) : 'sem registro', s.dias, s.gasto, s.ultimoContato && fmtDia(s.ultimoContato)])])}><Download size={16} /> Excel</button>
      </Cabecalho>
      <div className="cartao filtros filtros-col">
        <div className="linha-inline"><span>Sem vir há</span><Chips<number> permitirLimpar={false} valor={limite} onChange={(v) => v && setLimite(v)} opcoes={[...new Set([60, 90, 180, 365, 730, g.diasSumido])].sort((a, b) => a - b).map((v) => ({ v, r: v === 365 ? '1 ano' : v === 730 ? '2 anos' : `${v} dias` }))} /></div>
        <div className="linha-inline"><CampoBusca valor={q} onChange={setQ} placeholder="Tutor ou pet" /><label className="check"><input type="checkbox" checked={semContato} onChange={(e) => setSemContato(e.target.checked)} /> Esconder quem já foi chamado nos últimos 30 dias</label></div>
      </div>
      <small className="muted"><b>{lista.length}</b> cliente(s) de {clientes.length}</small>
      {!lista.length ? <Vazio icone={<UserX size={34} />} titulo="Ninguém nesta faixa" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Tutor</th><th>Pets</th><th>Última visita</th><th className="num">Já gastou</th><th /></tr></thead><tbody>
        {visiveis.map((s) => <tr key={s.cliente.id}>
          <td><a href={`#/cliente/${s.cliente.id}`}><strong>{s.cliente.nome}</strong></a><small className="bloco muted">{s.cliente.telefone}</small></td><td>{s.pets.map((p) => p.nome).join(', ') || '—'}</td>
          <td>{s.ultima ? <>{fmtDia(s.ultima)} <Badge tom={s.dias! >= 365 ? 'perigo' : 'alerta'}>{s.dias} dias</Badge></> : <span className="muted">sem registro</span>}</td><td className="num">{moeda(s.gasto)}</td>
          <td><div className="acoes-linha"><Avisado em={s.ultimoContato} /><BotaoZap telefone={s.cliente.telefone} bloqueado={s.cliente.naoContatar} onEnviar={() => contato(s.cliente, 'sumido')} texto={preencher(g.mensagens.sumido, { tutor: primeiro(s.cliente.nome), pet: s.pets.map((p) => p.nome).join(' e ') || 'seu pet', clinica: db.config.clinica })} />{!s.cliente.naoContatar && <button className="btn btn-sm btn-fantasma" title="Não mostrar o botão de mensagem para este cliente" onClick={() => gravar({ colecao: 'clientes', dados: { ...s.cliente, naoContatar: true } })}>Não contatar</button>}</div></td>
        </tr>)}
      </tbody></table></div>}
      {mais}
    </div>
  );
}

export function Aniversarios() {
  const { db } = useStore();
  const g = useGestao();
  const pets = useLista('pets');
  const clientes = useMapa('clientes');
  const [mes, setMes] = useState(+dia().slice(5, 7));
  const hoje = dia().slice(5);
  const lista = pets.filter((p) => p.nascimento && !p.obitoEm && +p.nascimento.slice(5, 7) === mes).sort((a, b) => a.nascimento!.slice(8).localeCompare(b.nascimento!.slice(8)));
  return (
    <div className="pagina">
      <Cabecalho titulo="Aniversários" sub="Um parabéns por WhatsApp é um bom motivo para o tutor lembrar da clínica" />
      <div className="cartao"><Chips<number> permitirLimpar={false} valor={mes} onChange={(v) => v && setMes(v)} opcoes={['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'].map((r, i) => ({ v: i + 1, r }))} /></div>
      {!lista.length ? <Vazio icone={<Cake size={34} />} titulo="Nenhum aniversário neste mês" texto="Preencha a data de nascimento na ficha dos pets." /> : <div className="cartao lista-simples">{lista.map((p) => { const c = clientes.get(p.clienteId); return (
        <div key={p.id} className="item-simples"><IconePet especie={p.especie} /><span className="flex1"><b>{p.nascimento!.slice(8)}/{p.nascimento!.slice(5, 7)}</b> <a href={`#/pet/${p.id}`}>{p.nome}</a> {p.nascimento!.slice(5) === hoje && <Badge tom="ok">Hoje</Badge>}<small className="bloco muted">{c?.nome} • {idadeTexto(p.nascimento)}</small></span>
          <BotaoZap telefone={c?.telefone} bloqueado={c?.naoContatar} texto={preencher(g.mensagens.aniversario, { tutor: primeiro(c?.nome ?? ''), pet: p.nome, clinica: db.config.clinica })} /></div>); })}</div>}
    </div>
  );
}
