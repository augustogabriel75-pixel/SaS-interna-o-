import { useMemo, useState, type ReactNode } from 'react';
import { BedDouble, CalendarClock, FileWarning, PackageX, UserPlus, UserX, Wallet } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge } from '../../components/ui';
import { fmtHora } from '../../utils/format';
import { useGestao, useLista, useMapa } from '../dados';
import { IconePet, STATUS_AGENDA, TIPOS_AGENDA, TIPOS_RETORNO, useBuscaClientes, useCaixaAberto } from '../comum';
import { agrupar, clientesSumidos, contasReceber, dia, fmtDia, lotesVencendo, moeda, pagamentosDe, saldos, soma, somaDias, totalVenda } from '../regras';
import { useFontes, useRetornos } from './Relacionamento';
import { TabelaTickets } from './Vendas';

export default function Inicio() {
  const { db, agora } = useStore();
  const pode = usePode();
  const g = useGestao();
  const hoje = dia(agora);
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const listaClientes = useLista('clientes');
  const listaPets = useLista('pets');
  const agendamentos = useLista('agendamentos');
  const vendas = useLista('vendas');
  const produtos = useLista('produtos');
  const movimentos = useLista('movimentos');
  const notas = useLista('notas');
  const lancamentos = useLista('lancamentos');
  const retornos = useRetornos();
  const fontes = useFontes();
  const caixa = useCaixaAberto();
  const doDia = useMemo(() => agendamentos.filter((a) => dia(a.inicio) === hoje && a.status !== 'cancelado').sort((a, b) => a.inicio.localeCompare(b.inicio)), [agendamentos, hoje]);
  const avisar = retornos.filter((r) => r.dias >= -30 && r.dias <= g.diasAvisoRetorno && !r.ultimoContato && !r.cliente.naoContatar);
  const sumidos = useMemo(() => clientesSumidos(listaClientes, listaPets, fontes, g.diasSumido, hoje).length, [listaClientes, listaPets, fontes, g.diasSumido, hoje]);
  const sal = useMemo(() => saldos(movimentos), [movimentos]);
  const baixos = produtos.filter((p) => p.ativo && p.controlaEstoque && (sal.get(p.id) ?? 0) <= p.estoqueMinimo && (p.estoqueMinimo > 0 || (sal.get(p.id) ?? 0) < 0 || movimentos.some((m) => m.produtoId === p.id)));
  const vencendo = useMemo(() => lotesVencendo(movimentos, hoje, g.diasAvisoValidade), [movimentos, hoje, g.diasAvisoValidade]);
  const vencidas = contasReceber(vendas).filter((x) => (x.pagamento.vencimento ?? hoje) < hoje);
  const pagar = lancamentos.filter((l) => l.tipo === 'despesa' && !l.pagoEm && l.vencimento <= hoje);
  const comErro = notas.filter((n) => n.status === 'erro');
  const internados = db.pacientes.filter((p) => p.status === 'internado');
  const [q, setQ] = useState('');
  const vazio = !listaClientes.length && !produtos.length;

  const pendencias = [
    pode.vender && comErro.length > 0 && { t: `${comErro.length} nota(s) fiscal(is) com erro`, r: '/notas', i: FileWarning, tom: 'perigo' as const },
    pode.vender && !caixa && vendas.length > 0 && { t: 'O caixa está fechado', r: '/caixa', i: Wallet, tom: 'alerta' as const },
    pode.gerir && pagar.length > 0 && { t: `${pagar.length} conta(s) a pagar até hoje: ${moeda(soma(pagar.map((l) => l.valor)))}`, r: '/financeiro/pagar', i: Wallet, tom: 'perigo' as const },
    pode.vender && vencidas.length > 0 && { t: `${moeda(soma(vencidas.map((x) => x.pagamento.valor)))} vencidos a receber`, r: pode.gerir ? '/financeiro/receber' : '/receber', i: Wallet, tom: 'alerta' as const },
    vencendo.length > 0 && { t: `${vencendo.length} lote(s) vencido(s) ou vencendo`, r: '/estoque/validade', i: CalendarClock, tom: 'alerta' as const },
    baixos.length > 0 && { t: `${baixos.length} produto(s) com estoque baixo`, r: pode.vender ? '/estoque/comprar' : '/estoque', i: PackageX, tom: 'alerta' as const },
  ].filter((x) => !!x);

  const abertos = vendas.filter((v) => v.status === 'aberta').sort((a, b) => b.data.localeCompare(a.data));
  const recebidos = pagamentosDe(vendas).filter((x) => x.pagamento.recebido && x.pagamento.recebidoEm && dia(x.pagamento.recebidoEm) === hoje);
  const ate = somaDias(hoje, 4);
  const aReceber = contasReceber(vendas).filter((x) => (x.pagamento.vencimento ?? hoje) <= ate);
  const aPagar = lancamentos.filter((l) => l.tipo === 'despesa' && !l.pagoEm && l.vencimento <= ate);
  const movCaixa = (t: 'sangria' | 'suprimento') => soma((caixa?.movimentos ?? []).filter((m) => m.tipo === t).map((m) => m.valor));
  const ultimos = useMemo(() => [...listaClientes].sort((a, b) => (b.criadoEm ?? '').localeCompare(a.criadoEm ?? '')).slice(0, 8), [listaClientes]);
  const petsDe = useMemo(() => agrupar(listaPets, (p) => p.clienteId), [listaPets]);
  const achados = useBuscaClientes(q, 6);
  const linha = (r: string, v: ReactNode, c = '') => <div className="item-simples"><span className="flex1">{r}</span><b className={c}>{v}</b></div>;

  return (
    <div className="pagina">
      {vazio && pode.configurar && <section className="cartao"><h2 className="cartao-titulo">Por onde começar</h2><ol className="passos"><li><a href="#/importar">Traga clientes, animais, produtos e vacinas do sistema antigo</a></li><li><a href="#/ajustes">Confira horários, taxas da maquininha, mensagens e dados fiscais</a></li><li><a href="#/caixa">Abra o caixa</a> e registre o primeiro <a href="#/venda/nova">ticket</a></li></ol></section>}
      <div className="cl-quadros">
        <section className="cartao"><h2 className="cartao-titulo">Buscar cliente ou animal</h2>
          <input id="busca-inicio" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome, celular ou CPF" aria-label="Buscar cliente ou animal" autoFocus />
          {q.trim() ? <div className="lista-simples">{achados.map(({ cliente: c, pets: ps }) => <div key={c.id} className="item-simples"><span className="flex1"><a className="bt-cliente" href={`#/cliente/${c.id}`}>{c.nome}</a></span><span className="chips">{ps.map((p) => <a key={p.id} className="bt-animal" href={`#/pet/${p.id}`}>{p.nome}</a>)}</span></div>)}{!achados.length && <p className="muted">Ninguém encontrado.</p>}</div>
            : <div className="acoes mt"><a className="btn btn-sucesso" href="#/clientes?novo=1"><UserPlus size={16} /> Cadastrar cliente</a><a className="btn btn-primario" href="#/clientes">Listar todos</a></div>}
        </section>
        {pode.vender && <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Caixa de hoje</h2><a className="link" href="#/caixa">{caixa ? 'Abrir caixa' : 'Caixa fechado'}</a></div><div className="lista-simples">{linha('Recebidos', moeda(soma(recebidos.map((x) => x.pagamento.valor))), 'txt-ok')}{linha('Dinheiro colocado', moeda(movCaixa('suprimento')))}{linha('Dinheiro retirado', moeda(movCaixa('sangria')), 'txt-perigo')}</div></section>}
        {pode.vender && <section className="cartao"><h2 className="cartao-titulo">Contas até {fmtDia(ate)}</h2><div className="lista-simples">{linha('A receber', <a href="#/receber">{moeda(soma(aReceber.map((x) => x.pagamento.valor)))}</a>)}{pode.gerir && linha('A pagar', <a href="#/financeiro/pagar">{moeda(soma(aPagar.map((l) => l.valor)))}</a>)}{linha('Tickets pendentes', moeda(soma(abertos.map(totalVenda))), abertos.length ? 'txt-perigo' : '')}</div></section>}
      </div>
      {pode.vender && <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Tickets pendentes no caixa ({abertos.length})</h2><a className="btn btn-sm btn-primario" href="#/vendas">Visualizar todos os tickets</a></div>{abertos.length ? <TabelaTickets vendas={abertos.slice(0, 8)} /> : <p className="muted">Nenhum ticket esperando pagamento.</p>}</section>}
      <div className="grade-resumo">
        <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Agendamentos de hoje</h2><a className="link" href="#/agendamentos">Abrir agenda</a></div>
          <div className="lista-simples">{doDia.map((a) => { const p = pets.get(a.petId ?? ''); return <a key={a.id} className="item-simples item-link" href="#/agendamentos"><b>{fmtHora(a.inicio)}</b><span className="flex1">{p && <IconePet especie={p.especie} size={14} />} {p?.nome ?? ''} <small className="muted">{clientes.get(a.clienteId)?.nome} • {TIPOS_AGENDA[a.tipo].r}{a.profissional && ` • ${a.profissional}`}</small></span><Badge tom={STATUS_AGENDA[a.status].tom}>{STATUS_AGENDA[a.status].r}</Badge></a>; })}{!doDia.length && <p className="muted">Nenhum horário marcado para hoje.</p>}</div>
        </section>
        <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Vacinas e retornos para avisar ({avisar.length})</h2><a className="link" href="#/retornos">Ver todos</a></div><div className="lista-simples">{avisar.slice(0, 6).map((r) => <a key={r.prev.id} className="item-simples item-link" href={`#/pet/${r.pet.id}/${r.prev.tipo === 'vacina' ? 'vacinas' : 'vermifugos'}`}><span className="flex1"><b>{r.pet.nome}</b> {r.prev.nome}<small className="bloco muted">{r.cliente.nome} • {TIPOS_RETORNO[r.prev.tipo]}</small></span><Badge tom={r.dias < 0 ? 'perigo' : 'alerta'}>{fmtDia(r.prev.proximaEm)}</Badge></a>)}{!avisar.length && <p className="muted">Ninguém para avisar agora.</p>}</div></section>
      </div>
      <div className="grade-resumo">
        <section className="cartao"><h2 className="cartao-titulo">Últimos clientes cadastrados</h2><table className="tabela tabela-compacta"><thead><tr><th>Data</th><th>Cliente</th><th>Animais</th></tr></thead><tbody>{ultimos.map((c) => <tr key={c.id}><td>{fmtDia(c.criadoEm)}</td><td><a href={`#/cliente/${c.id}`}>{c.nome}</a></td><td>{(petsDe.get(c.id) ?? []).map((p) => p.nome).join(', ') || '—'}</td></tr>)}</tbody></table></section>
        <section className="cartao"><h2 className="cartao-titulo">Avisos</h2><div className="lista-simples">{pendencias.map((x) => <a key={x.r} className="item-simples item-link" href={`#${x.r}`}><x.i size={17} className={`txt-${x.tom}`} /><span className="flex1">{x.t}</span></a>)}
          <a className="item-simples item-link" href="#/sumidos"><UserX size={17} /><span className="flex1">{sumidos} cliente(s) sem aparecer há mais de {g.diasSumido} dias</span></a>
          <a className="item-simples item-link" href="#/painel"><BedDouble size={17} /><span className="flex1">{internados.length} animal(is) internado(s)</span></a></div></section>
      </div>
    </div>
  );
}
