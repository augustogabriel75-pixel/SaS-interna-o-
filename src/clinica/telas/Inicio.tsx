import { useMemo } from 'react';
import { AlertTriangle, BedDouble, CalendarClock, CalendarDays, FileWarning, PackageX, PawPrint, Plus, ShoppingCart, Syringe, UserPlus, UserX, Wallet } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Stat } from '../../components/ui';
import { ir } from '../../router';
import { fmtHora } from '../../utils/format';
import { useGestao, useLista, useMapa } from '../dados';
import { Cabecalho, IconePet, STATUS_AGENDA, TIPOS_AGENDA, TIPOS_RETORNO, useCaixaAberto } from '../comum';
import { clientesSumidos, contasReceber, dia, fmtDia, lotesVencendo, moeda, pagamentosDe, saldos, soma, totalVenda } from '../regras';
import { useFontes, useRetornos } from './Relacionamento';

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
  const vendasHoje = vendas.filter((v) => v.status === 'finalizada' && dia(v.data) === hoje);
  const recebidoHoje = soma(pagamentosDe(vendas).filter((x) => x.pagamento.recebido && x.pagamento.recebidoEm && dia(x.pagamento.recebidoEm) === hoje).map((x) => x.pagamento.valor));
  const vencidas = contasReceber(vendas).filter((x) => (x.pagamento.vencimento ?? hoje) < hoje);
  const pagar = lancamentos.filter((l) => l.tipo === 'despesa' && !l.pagoEm && l.vencimento <= hoje);
  const comErro = notas.filter((n) => n.status === 'erro');
  const internados = db.pacientes.filter((p) => p.status === 'internado');
  const h = agora.getHours();
  const vazio = !listaClientes.length && !produtos.length;

  const pendencias = [
    pode.vender && comErro.length > 0 && { t: `${comErro.length} nota(s) fiscal(is) com erro`, r: '/notas', i: FileWarning, tom: 'perigo' as const },
    pode.vender && !caixa && vendas.length > 0 && { t: 'O caixa está fechado', r: '/caixa', i: Wallet, tom: 'alerta' as const },
    pode.gerir && pagar.length > 0 && { t: `${pagar.length} conta(s) a pagar até hoje: ${moeda(soma(pagar.map((l) => l.valor)))}`, r: '/financeiro/pagar', i: Wallet, tom: 'perigo' as const },
    pode.vender && vencidas.length > 0 && { t: `${moeda(soma(vencidas.map((x) => x.pagamento.valor)))} vencidos a receber`, r: pode.gerir ? '/financeiro/receber' : '/receber', i: Wallet, tom: 'alerta' as const },
    vencendo.length > 0 && { t: `${vencendo.length} lote(s) vencido(s) ou vencendo`, r: '/estoque/validade', i: CalendarClock, tom: 'alerta' as const },
    baixos.length > 0 && { t: `${baixos.length} produto(s) com estoque baixo`, r: pode.vender ? '/estoque/comprar' : '/estoque', i: PackageX, tom: 'alerta' as const },
  ].filter((x) => !!x);

  return (
    <div className="pagina">
      <Cabecalho titulo={`${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}${db.usuarioAtual ? `, ${db.usuarioAtual.replace(/^(Dra?\.?)\s+/i, '').split(' ')[0]}` : ''}`} sub={agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}>
        <a className="btn btn-secundario" href="#/clientes"><UserPlus size={16} /> Clientes</a>
        <a className="btn btn-secundario" href="#/agendamentos"><Plus size={16} /> Agendar</a>
        {pode.vender && <a className="btn btn-primario" href="#/venda/nova"><ShoppingCart size={16} /> Nova venda</a>}
      </Cabecalho>
      {vazio && pode.configurar && <section className="cartao"><h2 className="cartao-titulo">Por onde começar</h2><ol className="passos"><li><a href="#/importar">Traga clientes, animais, produtos e vacinas do sistema antigo</a></li><li><a href="#/config">Confira horários, taxas da maquininha, mensagens e dados fiscais</a></li><li><a href="#/caixa">Abra o caixa</a> e faça a primeira <a href="#/venda/nova">venda</a></li></ol></section>}
      <div className="stats stats-4">
        <Stat rotulo="Horários hoje" valor={doDia.length} icone={<CalendarDays size={20} />} tom="info" onClick={() => ir('/agendamentos')} />
        <Stat rotulo="Internados" valor={internados.length} icone={<BedDouble size={20} />} tom={internados.some((p) => p.gravidade === 'critico') ? 'perigo' : 'neutro'} onClick={() => ir('/painel')} />
        <Stat rotulo="Retornos para avisar" valor={avisar.length} icone={<Syringe size={20} />} tom={avisar.length ? 'alerta' : 'ok'} onClick={() => ir('/retornos')} />
        <Stat rotulo={`Clientes sumidos (${g.diasSumido}+ dias)`} valor={sumidos} icone={<UserX size={20} />} onClick={() => ir('/sumidos')} />
        {pode.gerir && <><Stat rotulo="Vendido hoje" valor={moeda(soma(vendasHoje.map(totalVenda)))} icone={<ShoppingCart size={20} />} tom="ok" onClick={() => ir('/vendas')} /><Stat rotulo="Recebido hoje" valor={moeda(recebidoHoje)} icone={<Wallet size={20} />} tom="ok" onClick={() => ir('/financeiro/fluxo')} /></>}
      </div>
      <div className="grade-resumo">
        <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Agenda de hoje</h2><a className="link" href="#/agendamentos">Abrir agenda</a></div>
          <div className="lista-simples">{doDia.map((a) => { const p = pets.get(a.petId ?? ''); return <a key={a.id} className="item-simples item-link" href="#/agendamentos"><b>{fmtHora(a.inicio)}</b><span className="flex1">{p && <IconePet especie={p.especie} size={14} />} {p?.nome ?? ''} <small className="muted">{clientes.get(a.clienteId)?.nome} • {TIPOS_AGENDA[a.tipo].r}{a.profissional && ` • ${a.profissional}`}</small></span><Badge tom={STATUS_AGENDA[a.status].tom}>{STATUS_AGENDA[a.status].r}</Badge></a>; })}{!doDia.length && <p className="muted">Nenhum horário marcado para hoje.</p>}</div>
        </section>
        <div className="aba-conteudo">
          <section className="cartao"><h2 className="cartao-titulo">Precisa de atenção</h2><div className="lista-simples">{pendencias.map((x) => <a key={x.r} className="item-simples item-link" href={`#${x.r}`}><x.i size={17} className={`txt-${x.tom}`} /><span className="flex1">{x.t}</span></a>)}{!pendencias.length && <p className="muted"><AlertTriangle size={14} /> Nada pendente.</p>}</div></section>
          <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Próximos retornos</h2><a className="link" href="#/retornos">Ver todos</a></div><div className="lista-simples">{avisar.slice(0, 6).map((r) => <a key={r.prev.id} className="item-simples item-link" href={`#/pet/${r.pet.id}/vacinas`}><PawPrint size={15} /><span className="flex1"><b>{r.pet.nome}</b> {r.prev.nome}<small className="bloco muted">{r.cliente.nome} • {TIPOS_RETORNO[r.prev.tipo]}</small></span><Badge tom={r.dias < 0 ? 'perigo' : 'alerta'}>{fmtDia(r.prev.proximaEm)}</Badge></a>)}{!avisar.length && <p className="muted">Ninguém para avisar agora.</p>}</div></section>
        </div>
      </div>
    </div>
  );
}
