import { useMemo, useState, type ReactNode } from 'react';
import { CalendarClock, Eye, EyeOff, FileWarning, PackageX, ShoppingCart, Wallet, type LucideIcon } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo } from '../../components/ui';
import { ir } from '../../router';
import { fmtHora } from '../../utils/format';
import { useGestao, useLista, useMapa } from '../dados';
import { IconePet, mesAtual, STATUS_AGENDA, TIPOS_AGENDA, TIPOS_RETORNO, useCaixaAberto } from '../comum';
import { agrupar, clientesQueMaisGastaram, clientesSumidos, contasReceber, dia, fmtDia, lotesVencendo, moeda, pagamentosDe, saldos, soma, somaDias } from '../regras';
import { useFontes, useRetornos } from './Relacionamento';
import { TabelaTickets } from './Vendas';
import { FILTRO_VAZIO } from './Clientes';
import { MetaDoMes } from './Metas';
import { horaTransporte } from '../planos';
import { STATUS_TAXI, TIPOS_TAXI } from './TaxiDog';

const vencimentoDe = (x: ReturnType<typeof contasReceber>[number], hoje: string) => x.pagamento.vencimento ?? hoje;

function useEstoqueBaixo() {
  const produtos = useLista('produtos');
  const movimentos = useLista('movimentos');
  return useMemo(() => {
    const sal = saldos(movimentos);
    const comMov = new Set(movimentos.map((m) => m.produtoId));
    return produtos.filter((p) => p.ativo && p.controlaEstoque && (sal.get(p.id) ?? 0) <= p.estoqueMinimo && (p.estoqueMinimo > 0 || comMov.has(p.id))).map((p) => ({ p, saldo: sal.get(p.id) ?? 0 })).sort((a, b) => a.p.nome.localeCompare(b.p.nome));
  }, [produtos, movimentos]);
}

/** O que precisa de atenção agora: alimenta o sino do menu */
export function useAvisos(): { texto: string; rota: string; Icone: LucideIcon; tom: 'perigo' | 'alerta' }[] {
  const pode = usePode();
  const g = useGestao();
  const { agora } = useStore();
  const hoje = dia(agora);
  const vendas = useLista('vendas');
  const notas = useLista('notas');
  const lancamentos = useLista('lancamentos');
  const movimentos = useLista('movimentos');
  const caixa = useCaixaAberto();
  const baixos = useEstoqueBaixo().length;
  const vencendo = useMemo(() => lotesVencendo(movimentos, hoje, g.diasAvisoValidade).length, [movimentos, hoje, g.diasAvisoValidade]);
  const vencidas = useMemo(() => contasReceber(vendas).filter((x) => vencimentoDe(x, hoje) < hoje), [vendas, hoje]);
  const comErro = notas.filter((n) => n.status === 'erro').length;
  const pagar = lancamentos.filter((l) => l.tipo === 'despesa' && !l.pagoEm && l.vencimento <= hoje);
  return [
    pode.vender && comErro > 0 && { texto: `${comErro} nota(s) fiscal(is) com erro`, rota: 'notas', Icone: FileWarning, tom: 'perigo' as const },
    pode.vender && !caixa && vendas.length > 0 && { texto: 'O caixa está fechado', rota: 'caixa', Icone: Wallet, tom: 'alerta' as const },
    pode.financeiro && pagar.length > 0 && { texto: `${pagar.length} conta(s) a pagar até hoje: ${moeda(soma(pagar.map((l) => l.valor)))}`, rota: 'financeiro/pagar', Icone: Wallet, tom: 'perigo' as const },
    pode.vender && vencidas.length > 0 && { texto: `${moeda(soma(vencidas.map((x) => x.pagamento.valor)))} vencidos a receber`, rota: 'receber?vencidas=1', Icone: Wallet, tom: 'alerta' as const },
    vencendo > 0 && { texto: `${vencendo} lote(s) vencido(s) ou vencendo`, rota: 'estoque/validade', Icone: CalendarClock, tom: 'alerta' as const },
    baixos > 0 && { texto: `${baixos} produto(s) com estoque baixo`, rota: pode.estoque ? 'estoque/comprar' : 'estoque', Icone: PackageX, tom: 'alerta' as const },
  ].filter((x) => !!x);
}

type Painel = 'ultimos' | 'pendentes' | 'pacotes' | 'estoque' | 'validade' | 'gastaram' | 'retornos' | 'sumidos' | 'cadastrados' | 'internados' | 'taxi' | 'mensalidades';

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
  const produtos = useMapa('produtos');
  const movimentos = useLista('movimentos');
  const lancamentos = useLista('lancamentos');
  const pacotes = useLista('pacotes').filter((p) => !p.cancelado && p.usos.length < p.sessoes);
  const retornos = useRetornos();
  const fontes = useFontes();
  const caixa = useCaixaAberto();
  const baixos = useEstoqueBaixo();
  const doDia = useMemo(() => agendamentos.filter((a) => dia(a.inicio) === hoje && a.status !== 'cancelado').sort((a, b) => a.inicio.localeCompare(b.inicio)), [agendamentos, hoje]);
  const avisar = retornos.filter((r) => r.dias >= -30 && r.dias <= g.diasAvisoRetorno && !r.ultimoContato && !r.cliente.naoContatar);
  const sumidos = useMemo(() => clientesSumidos(listaClientes, listaPets, fontes, g.diasSumido, hoje), [listaClientes, listaPets, fontes, g.diasSumido, hoje]);
  const vencendo = useMemo(() => lotesVencendo(movimentos, hoje, g.diasAvisoValidade), [movimentos, hoje, g.diasAvisoValidade]);
  const gastaram = useMemo(() => { const m = mesAtual(hoje); return clientesQueMaisGastaram(vendas, m.de, m.ate); }, [vendas, hoje]);
  const taxi = useLista('transportes').filter((t) => t.data === hoje && t.status !== 'cancelado').sort((a, b) => horaTransporte(a).localeCompare(horaTransporte(b)));
  const mensalidades = contasReceber(vendas).filter((x) => x.venda.assinaturaId && vencimentoDe(x, hoje) < hoje);
  const internados = db.pacientes.filter((p) => p.status === 'internado');
  const ultimosClientes = useMemo(() => [...listaClientes].sort((a, b) => (b.criadoEm ?? '').localeCompare(a.criadoEm ?? '')).slice(0, 10), [listaClientes]);
  const petsDe = useMemo(() => agrupar(listaPets, (p) => p.clienteId), [listaPets]);
  const abertos = vendas.filter((v) => v.status === 'aberta').sort((a, b) => b.data.localeCompare(a.data));
  const receber = contasReceber(vendas);
  const ultimosTickets = useMemo(() => vendas.filter((v) => v.status !== 'orcamento' && !v.assinaturaId).sort((a, b) => b.data.localeCompare(a.data)).slice(0, 10), [vendas]);

  const recebidos = soma(pagamentosDe(vendas).filter((x) => x.pagamento.recebido && x.pagamento.recebidoEm && dia(x.pagamento.recebidoEm) === hoje).map((x) => x.pagamento.valor));
  const mov = (t: 'sangria' | 'suprimento') => soma((caixa?.movimentos ?? []).filter((m) => m.tipo === t && dia(m.data) === hoje).map((m) => m.valor));
  const despesas = soma(lancamentos.filter((l) => l.tipo === 'despesa' && l.pagoEm && dia(l.pagoEm) === hoje).map((l) => l.valor));
  const saidas = soma([mov('sangria'), pode.financeiro ? despesas : 0]);
  const ate = somaDias(hoje, 4);
  const contas = [
    ...(pode.financeiro ? lancamentos.filter((l) => l.tipo === 'despesa' && !l.pagoEm && l.vencimento <= ate).map((l) => ({ id: l.id, nome: l.descricao, data: l.vencimento, valor: l.valor, pagar: true, rota: 'financeiro/pagar' })) : []),
    ...receber.filter((x) => vencimentoDe(x, hoje) <= ate).map((x) => ({ id: x.pagamento.id, nome: `${x.venda.clienteNome} (ticket nº ${x.venda.numero ?? '…'})`, data: vencimentoDe(x, hoje), valor: x.pagamento.valor, pagar: false, rota: `venda/${x.venda.id}` })),
  ].sort((a, b) => a.data.localeCompare(b.data));

  const [ver, setVer] = useState<Painel>();
  const [oculto, setOculto] = useState(() => { try { return localStorage.getItem('vetclin-caixa-oculto') === '1'; } catch { return false; } });
  const [f, setF] = useState(FILTRO_VAZIO);
  const buscar = () => { ir(`/clientes?${new URLSearchParams(Object.entries(f).filter(([, v]) => v.trim()))}`); };
  const campo = (k: keyof typeof f, r: string, num?: boolean) => <Campo rotulo={r}><input id={`ini-${k}`} inputMode={num ? 'numeric' : undefined} placeholder={r} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>;
  const dinheiro = (n: number) => (oculto ? '•••••' : moeda(n));
  const vazio = !listaClientes.length && !produtos.size;

  const itens: [Painel, string, number | undefined, boolean][] = [
    ['ultimos', 'Últimos Tickets', undefined, pode.vender], ['pendentes', 'Próximos Tickets a receber (pendentes)', abertos.length + receber.length, pode.vender], ['pacotes', 'Pacotes de Banho e Tosa em andamento', pacotes.length, true],
    ['estoque', 'Estoque abaixo ou igual ao valor mínimo', baixos.length, true], ['validade', 'Produtos com lotes próximos do vencimento/vencidos', vencendo.length, true], ['gastaram', 'Clientes que mais gastaram esse mês', undefined, pode.financeiro],
    ['retornos', 'Vacinas e retornos para avisar', avisar.length, true], ['sumidos', `Clientes sumidos há mais de ${g.diasSumido} dias`, sumidos.length, true], ['cadastrados', 'Últimos clientes cadastrados', undefined, true], ['internados', 'Animais internados', internados.length, true],
    ['taxi', 'Taxi Dog para hoje', taxi.filter((t) => t.status !== 'concluido').length, true], ['mensalidades', 'Mensalidades do Plano de Saúde vencidas', mensalidades.length, pode.vender],
  ];
  const lista = itens.filter(([, , , ok]) => ok);
  const ativo = ver ?? lista[0][0];
  const tabela = (cab: string[], linhas: ReactNode[][], nada: string, rodape?: ReactNode) => <>{linhas.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr>{cab.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{linhas.map((l, i) => <tr key={i}>{l.map((x, j) => <td key={j}>{x}</td>)}</tr>)}</tbody></table></div> : <p className="aviso-vazio">{nada}</p>}{rodape}</>;
  const mais = (rota: string, texto: string) => <p className="sem-margem mt"><a href={`#/${rota}`}>{texto}</a></p>;
  const linkCliente = (id: string, nome: string) => <a href={`#/cliente/${id}`}>{nome}</a>;
  const conteudo: Record<Painel, () => ReactNode> = {
    ultimos: () => <>{ultimosTickets.length ? <TabelaTickets vendas={ultimosTickets} /> : <p className="aviso-vazio">Nenhum ticket registrado</p>}{mais('vendas', 'Ver todos os tickets')}</>,
    pendentes: () => <>
      <h3>Esperando pagamento no caixa ({abertos.length})</h3>{abertos.length ? <TabelaTickets vendas={abertos.slice(0, 20)} /> : <p className="aviso-vazio">Nenhum ticket esperando pagamento</p>}
      <h3>A prazo ({receber.length})</h3>{tabela(['Vencimento', 'Cliente', 'Ticket', 'Valor'], receber.slice(0, 10).map((x) => [<span className={vencimentoDe(x, hoje) < hoje ? 'txt-perigo' : ''}>{fmtDia(vencimentoDe(x, hoje))}</span>, x.venda.clienteId ? linkCliente(x.venda.clienteId, x.venda.clienteNome) : x.venda.clienteNome, <a href={`#/venda/${x.venda.id}`}>nº {x.venda.numero ?? '…'}</a>, moeda(x.pagamento.valor)]), 'Nada a prazo', mais('receber', 'Ver contas a receber'))}</>,
    pacotes: () => tabela(['Cliente', 'Animal', 'Pacote', 'Restam'], pacotes.slice(0, 20).map((p) => [linkCliente(p.clienteId, clientes.get(p.clienteId)?.nome ?? '—'), pets.get(p.petId ?? '') ? <a href={`#/pet/${p.petId}/pacotes`}>{pets.get(p.petId!)!.nome}</a> : '—', p.nome, `${p.sessoes - p.usos.length} de ${p.sessoes}`]), 'Nenhum pacote em andamento'),
    estoque: () => tabela(['Produto', 'Estoque', 'Mínimo'], baixos.slice(0, 20).map(({ p, saldo }) => [p.nome, <b className="txt-perigo">{saldo.toLocaleString('pt-BR')} {p.unidade}</b>, p.estoqueMinimo.toLocaleString('pt-BR')]), 'Nenhum produto abaixo do mínimo', baixos.length > 0 && mais(pode.vender ? 'estoque/comprar' : 'estoque', 'Ver o que comprar')),
    validade: () => tabela(['Produto', 'Lote', 'Quantidade', 'Validade'], vencendo.slice(0, 20).map((l) => [produtos.get(l.produtoId)?.nome ?? '—', l.lote ?? '—', l.qtd.toLocaleString('pt-BR'), <b className={l.validade! < hoje ? 'txt-perigo' : 'txt-alerta'}>{fmtDia(l.validade)}</b>]), 'Nenhum lote vencendo', mais('estoque/validade', 'Abrir controle de validade')),
    gastaram: () => tabela(['Cliente', 'Tickets', 'Total'], gastaram.slice(0, 10).map((x) => [linkCliente(x.clienteId, x.nome), x.tickets, <b>{moeda(x.total)}</b>]), 'Nenhuma venda com cliente neste mês', mais('financeiro/clientes', 'Ver outros períodos')),
    retornos: () => tabela(['Data', 'Animal', 'Cliente', 'Vacina / produto', 'Tipo'], avisar.slice(0, 15).map((r) => [<b className={r.dias < 0 ? 'txt-perigo' : ''}>{fmtDia(r.prev.proximaEm)}</b>, <a href={`#/pet/${r.pet.id}/${r.prev.tipo === 'vacina' ? 'vacinas' : 'vermifugos'}`}>{r.pet.nome}</a>, linkCliente(r.cliente.id, r.cliente.nome), r.prev.nome, TIPOS_RETORNO[r.prev.tipo]]), 'Ninguém para avisar agora', mais('retornos', 'Abrir e avisar por WhatsApp')),
    sumidos: () => tabela(['Cliente', 'Animais', 'Última visita'], sumidos.slice(0, 15).map((x) => [linkCliente(x.cliente.id, x.cliente.nome), x.pets.map((p) => p.nome).join(', ') || '—', x.ultima ? fmtDia(x.ultima) : 'Sem registro']), 'Nenhum cliente sumido', mais('sumidos', 'Abrir e chamar por WhatsApp')),
    cadastrados: () => tabela(['Data', 'Cliente', 'Animais'], ultimosClientes.map((c) => [fmtDia(c.criadoEm), linkCliente(c.id, c.nome), (petsDe.get(c.id) ?? []).map((p) => p.nome).join(', ') || '—']), 'Nenhum cliente cadastrado'),
    taxi: () => tabela(['Hora', 'Animal', 'Cliente', 'Viagem', 'Situação'], taxi.map((t) => [<b>{horaTransporte(t) || '—'}</b>, pets.get(t.petId ?? '')?.nome ?? '—', linkCliente(t.clienteId, clientes.get(t.clienteId)?.nome ?? '—'), TIPOS_TAXI[t.tipo], <Badge tom={STATUS_TAXI[t.status].tom}>{STATUS_TAXI[t.status].r}</Badge>]), 'Nenhuma viagem para hoje', mais('taxidog', 'Abrir o Taxi Dog')),
    mensalidades: () => tabela(['Vencimento', 'Cliente', 'Animal', 'Valor'], mensalidades.slice(0, 15).map((x) => [<span className="txt-perigo">{fmtDia(vencimentoDe(x, hoje))}</span>, linkCliente(x.venda.clienteId!, x.venda.clienteNome), <a href={`#/pet/${x.venda.petId}/plano`}>{pets.get(x.venda.petId ?? '')?.nome ?? '—'}</a>, moeda(x.pagamento.valor)]), 'Nenhuma mensalidade vencida', mais('planos/mensalidades', 'Ver todas as mensalidades')),
    internados: () => tabela(['Animal', 'Entrada', 'Motivo'], internados.map((p) => [<a href={`#/paciente/${p.id}`}>{p.nome}</a>, fmtDia(p.dataEntrada), p.diagnosticos.join(', ') || p.queixa]), 'Nenhum animal internado', mais('painel', 'Abrir a área de internação')),
  };

  return (
    <div className="pagina">
      {vazio && pode.configurar && <section className="cartao"><h2 className="cartao-titulo">Por onde começar</h2><ol className="passos"><li><a href="#/importar">Traga clientes, animais, produtos e vacinas do sistema antigo</a></li><li><a href="#/ajustes">Confira horários, taxas da maquininha, mensagens e dados fiscais</a></li><li><a href="#/caixa">Abra o caixa</a> e registre o primeiro <a href="#/venda/nova">ticket</a></li></ol></section>}
      <div className="ini-cima">
        <div className="ini-busca" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) buscar(); }} role="search">
          <h2>Pesquisar por Cliente/Animal</h2>
          <div className="ini-campos"><div className="dois">{campo('cliente', 'Nome do cliente')}{campo('animal', 'Nome do animal')}</div><div className="quatro">{campo('cpf', 'CPF', true)}{campo('tel', 'Celular', true)}{campo('cart', 'Nº carteirinha do cliente', true)}{campo('cartPet', 'Nº carteirinha do animal', true)}<button className="btn btn-primario" onClick={buscar}>Buscar</button></div></div>
        </div>
        <section className="cartao ini-agenda"><div className="secao-cab"><h2 className="cartao-titulo">Agendamentos de hoje</h2><a className="link" href="#/agendamentos">Abrir agenda</a></div>
          <div className="lista-simples">{doDia.map((a) => { const p = pets.get(a.petId ?? ''); return <a key={a.id} className="item-simples item-link" href="#/agendamentos?modo=dia"><b>{fmtHora(a.inicio)}</b><span className="flex1">{p && <IconePet especie={p.especie} size={14} />} {p?.nome ?? clientes.get(a.clienteId)?.nome} <small className="muted">{TIPOS_AGENDA[a.tipo].r}</small></span><Badge tom={STATUS_AGENDA[a.status].tom}>{STATUS_AGENDA[a.status].r}</Badge></a>; })}{!doDia.length && <p className="muted">Nenhum horário marcado para hoje.</p>}</div>
        </section>
      </div>
      {pode.vender && <div className="ini-quadros">
        <section className="cartao ini-venda"><h2>Venda rápida</h2><ShoppingCart size={64} strokeWidth={1.5} aria-hidden /><p className="muted">Produto ou serviço sem abrir ficha.</p><a className="btn btn-primario" href="#/venda/nova">Efetuar venda rápida</a></section>
        <section className="cartao ini-caixa"><div className="secao-cab"><h2>Caixa</h2><span className="muted">{fmtDia(hoje)}</span></div>
          <div><b>Recebidos:</b> {dinheiro(recebidos)}</div><div><b>Suprimentos:</b> {dinheiro(mov('suprimento'))}</div><div className="linha-inline"><span className="flex1"><b>{pode.financeiro ? 'Despesas + Sangria' : 'Sangria'}:</b> {dinheiro(saidas)}</span><button className="btn-icone" aria-label={oculto ? 'Mostrar valores' : 'Esconder valores'} title={oculto ? 'Mostrar valores' : 'Esconder valores'} onClick={() => { setOculto(!oculto); try { localStorage.setItem('vetclin-caixa-oculto', oculto ? '0' : '1'); } catch { /* sem armazenamento: vale só agora */ } }}>{oculto ? <EyeOff size={20} /> : <Eye size={20} />}</button></div>
          <strong className="ini-total">{dinheiro(soma([recebidos, mov('suprimento'), -saidas]))}</strong>
          <a className="btn btn-contorno" href="#/caixa">{caixa ? 'Conferir detalhes' : 'Abrir o caixa'}</a></section>
        <section className="cartao ini-contas"><h2>{pode.financeiro ? 'Contas a Pagar ou Receber' : 'Contas a Receber'} (dos próximos 4 dias)</h2>
          <div className="lista-simples">{contas.slice(0, 5).map((x) => <a key={x.id} className="item-simples item-link" href={`#/${x.rota}`}><b className={`flex1 ${x.pagar ? 'txt-perigo' : 'txt-ok'}`}>{x.nome}</b><small className="muted">{x.data < hoje ? 'venceu em ' : ''}{fmtDia(x.data)}</small><span className={`etiqueta ${x.pagar ? 'pagar' : 'receber'}`}>{x.pagar ? 'Pagar' : 'Receber'}</span><span>{moeda(x.valor)}</span></a>)}{!contas.length && <p className="muted">Nada vencendo até {fmtDia(ate)}.</p>}</div>
          <div className="ini-contas-pe">{contas.length > 5 && <span className="muted">mais {contas.length - 5}</span>}{pode.financeiro && <a href="#/financeiro/pagar">Ver contas a pagar</a>}<a href="#/receber">Ver contas a receber</a></div></section>
      </div>}
      {pode.financeiro && <MetaDoMes />}
      <div className="ini-baixo">
        <div className="lista-grupo">{lista.map(([k, r, n]) => <button key={k} className={ativo === k ? 'ativo' : ''} aria-pressed={ativo === k} onClick={() => setVer(k)}>{r}{!!n && <span className="cl-conta">{n}</span>}</button>)}</div>
        <section className="cartao"><h2 className="ini-titulo">{ativo === 'ultimos' ? 'Últimos Tickets registrados' : lista.find(([k]) => k === ativo)![1]}</h2>{conteudo[ativo]()}</section>
      </div>
    </div>
  );
}
