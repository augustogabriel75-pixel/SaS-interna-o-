import { useMemo, useState } from 'react';
import { Ban, Check, CheckCircle2, Download, ExternalLink, Plus, Printer, RefreshCw, Save, Search, Send, ShoppingCart, Trash2, Undo2, X } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo, Chips, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { normalizar } from '../../data/diagnosticos';
import { fmtDataHora } from '../../utils/format';
import { imprimirDocumento, imprimirTermica, textoParaHtml } from '../../utils/imprimir';
import type { Config } from '../../types';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { baixarCsv, BotaoZap, BuscaProduto, Cabecalho, FORMAS, mesAtual, Num, opcoes, SeletorCliente, SelProfissional, SITUACAO, STATUS_NOTA, useCaixaAberto, useLimite, useUsuario } from '../comum';
import { usePlanos } from '../usoPlano';
import { textoCobertura } from '../planos';
import { cancelarVenda, comQuitacao, dia, finalizarVenda, fmtDia, moeda, novoId, parcelar, problemasVenda, quitada, r2, recebido, saldos, saldoVenda, situacaoVenda, soma, somaDias, somaMeses, subtotal, totalItem, totalVenda, type SituacaoVenda, grupoItem, GRUPOS_ITEM, type GrupoItem } from '../regras';
import type { Cliente, ConfigGestao, FormaPagamento, ItemVenda, Nota, Pagamento, Pet, Produto, Venda } from '../tipos';

const A_PRAZO: FormaPagamento[] = ['crediario', 'boleto'];
const taxaPadrao = (g: ConfigGestao, f: FormaPagamento, parcelas = 1) => (f === 'debito' ? g.taxas.debito : f === 'credito' ? (parcelas > 1 ? g.taxas.creditoParcelado : g.taxas.credito) : f === 'pix' ? g.taxas.pix : 0);

/** Lista de tickets, usada na recepção e no financeiro do cliente e do animal */
export function TabelaTickets({ vendas, semCliente }: { vendas: Venda[]; semCliente?: boolean }) {
  const { gravar } = useDados();
  const pode = usePode();
  const confirmar = useConfirmar();
  const pets = useMapa('pets');
  const notas = useLista('notas');
  const notasPorVenda = useMemo(() => { const m = new Map<string, Nota[]>(); notas.forEach((n) => m.set(n.vendaId, [...(m.get(n.vendaId) ?? []), n])); return m; }, [notas]);
  return (
    <div className="tabela-wrap"><table className="tabela tabela-tickets"><thead><tr><th>Nº do ticket</th>{!semCliente && <th>Cliente</th>}<th>Animal</th><th>Data</th><th className="num">Valor</th><th className="num">Desconto</th><th className="num">Valor final</th><th>Status</th><th>Nota</th><th>Gerenciar</th></tr></thead><tbody>
      {vendas.map((v) => { const sit = situacaoVenda(v); const s = SITUACAO[sit]; return (
        <tr key={v.id}>
          <td><a href={`#/venda/${v.id}`}>{v.numero ?? '…'}</a></td>
          {!semCliente && <td>{v.clienteId ? <a href={`#/cliente/${v.clienteId}`}>{v.clienteNome}</a> : <span className="muted">Venda rápida</span>}</td>}
          <td>{v.petId && pets.get(v.petId) ? <a href={`#/pet/${v.petId}`}>{pets.get(v.petId)!.nome}</a> : '—'}{v.internacaoId && <small className="bloco muted">Internação</small>}{v.assinaturaId && <small className="bloco muted">Mensalidade do plano</small>}</td>
          <td>{fmtDia(v.data)}</td><td className="num">{moeda(r2(totalVenda(v) + desconto(v)))}</td><td className="num">{moeda(desconto(v))}</td><td className="num"><b>{moeda(totalVenda(v))}</b></td>
          <td><b className={`tk-status txt-${s.tom}`}>{s.r}</b></td>
          <td>{(notasPorVenda.get(v.id) ?? []).map((n) => <small key={n.id} className={`bloco txt-${STATUS_NOTA[n.status].tom}`}>{n.tipo === 'nfce' ? 'Produto' : 'Serviço'}: {STATUS_NOTA[n.status].r}</small>)}</td>
          <td><div className="acoes-linha">
            {sit === 'aberta' && pode.vender && <a className="btn btn-sm btn-sucesso" href={`#/venda/${v.id}?receber=1`}>Receber</a>}
            <a className="btn-icone" href={`#/venda/${v.id}`} title="Visualizar" aria-label={`Visualizar ticket ${v.numero ?? ''}`}><Search size={17} /></a>
            {(v.status === 'aberta' || v.status === 'orcamento') && pode.vender && <button className="btn-icone perigo" title="Remover" aria-label={`Remover ticket ${v.numero ?? ''}`} onClick={async () => (await confirmar({ titulo: `Remover o ticket nº ${v.numero ?? ''}?`, texto: 'Os itens lançados serão perdidos.', botao: 'Remover', perigo: true })) && gravar({ colecao: 'vendas', dados: v, excluir: true })}><Trash2 size={16} /></button>}
          </div></td>
        </tr>); })}
    </tbody></table></div>
  );
}
/** Descontos dos itens e o geral */
const desconto = (v: Venda) => r2(v.desconto + soma(v.itens.map((i) => i.desconto)));

export default function Vendas({ params }: { params: URLSearchParams }) {
  const vendas = useLista('vendas');
  const pets = useMapa('pets');
  const [periodo, setPeriodo] = useState(mesAtual());
  const [sit, setSit] = useState<SituacaoVenda | ''>((params.get('status') as SituacaoVenda) ?? '');
  const [q, setQ] = useState('');
  const lista = useMemo(() => {
    const t = normalizar(q);
    return vendas.filter((v) => (v.status === 'aberta' || (dia(v.data) >= periodo.de && dia(v.data) <= periodo.ate)) && (!sit || situacaoVenda(v) === sit)
      && (!t || normalizar(`${v.numero ?? ''} ${v.clienteNome} ${pets.get(v.petId ?? '')?.nome ?? ''} ${v.itens.map((i) => i.nome).join(' ')}`).includes(t)))
      .sort((a, b) => Number(b.status === 'aberta') - Number(a.status === 'aberta') || b.data.localeCompare(a.data));
  }, [vendas, periodo, sit, q, pets]);
  const { visiveis, mais } = useLimite(lista);
  const fechadas = lista.filter((v) => v.status === 'finalizada');
  return (
    <div className="pagina">
      <Cabecalho titulo="Tickets" sub="Os pendentes ficam no topo até serem recebidos no caixa">
        <button className="btn btn-secundario" onClick={() => baixarCsv(`tickets-${periodo.de}-a-${periodo.ate}.csv`, [['Número', 'Data', 'Cliente', 'Animal', 'Situação', 'Itens', 'Total', 'Recebido', 'A receber'], ...lista.map((v) => [v.numero, fmtDia(v.data), v.clienteNome, pets.get(v.petId ?? '')?.nome, SITUACAO[situacaoVenda(v)].r, v.itens.map((i) => `${i.qtd}x ${i.nome}`).join('; '), totalVenda(v), recebido(v), v.status === 'finalizada' ? saldoVenda(v) : 0])])}><Download size={16} /> Excel</button>
        <a className="btn btn-sucesso" href="#/venda/nova"><Plus size={18} /> Venda rápida</a>
      </Cabecalho>
      <div className="form-filtro">
        <Campo rotulo="Data início"><input type="date" value={periodo.de} onChange={(e) => e.target.value && setPeriodo({ ...periodo, de: e.target.value })} /></Campo>
        <Campo rotulo="Data final"><input type="date" value={periodo.ate} onChange={(e) => e.target.value && setPeriodo({ ...periodo, ate: e.target.value })} /></Campo>
        <Campo rotulo="Status"><select id="tk-status" value={sit} onChange={(e) => setSit(e.target.value as SituacaoVenda | '')}><option value="">Todos</option>{opcoes(SITUACAO).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select></Campo>
        <Campo rotulo="Cliente, animal, número ou item"><input value={q} onChange={(e) => setQ(e.target.value)} /></Campo>
      </div>
      {!lista.length ? <Vazio icone={<ShoppingCart size={34} />} titulo="Nenhum ticket neste filtro" /> : <TabelaTickets vendas={visiveis} />}
      {mais}
      <p className="resumo-linha">Vendido: <b>{moeda(soma(fechadas.map(totalVenda)))}</b> • Recebido: <b className="txt-ok">{moeda(soma(fechadas.map(recebido)))}</b> • A receber: <b className="txt-perigo">{moeda(soma(fechadas.map(saldoVenda)))}</b> • Pendentes no caixa: <b className="txt-perigo">{moeda(soma(lista.filter((v) => v.status === 'aberta').map(totalVenda)))}</b></p>
    </div>
  );
}

/** Tabela completa para escolher sem digitar */
function ListaItens({ grupo, setGrupo, saldo, noTicket, onAdicionar, onFechar }: { grupo: GrupoItem; setGrupo: (g: GrupoItem) => void; saldo: Map<string, number>; noTicket: ItemVenda[]; onAdicionar: (p: Produto) => void; onFechar: () => void }) {
  const [q, setQ] = useState('');
  const todos = useLista('produtos');
  const itens = todos.filter((p) => p.ativo && grupoItem(p) === grupo && normalizar(`${p.nome} ${p.categoria}`).includes(normalizar(q))).sort((a, b) => a.nome.localeCompare(b.nome));
  const { visiveis, mais } = useLimite(itens, 60);
  return (
    <Modal aberto largo onFechar={onFechar} titulo="Lista de serviços e produtos" rodape={<><span className="flex1" /><button className="btn btn-primario" onClick={onFechar}>Concluir</button></>}>
      <div className="aba-conteudo">
        <Chips<GrupoItem> permitirLimpar={false} valor={grupo} onChange={(x) => x && setGrupo(x)} opcoes={opcoes(GRUPOS_ITEM)} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar" aria-label="Filtrar a lista" />
        {itens.length ? <table className="tabela tabela-compacta"><thead><tr><th>Nome</th><th className="num">Preço</th><th className="num">Estoque</th><th /></tr></thead><tbody>{visiveis.map((p) => { const n = soma(noTicket.filter((i) => i.produtoId === p.id).map((i) => i.qtd)); return <tr key={p.id}><td>{p.nome}<small className="bloco muted">{p.categoria}</small></td><td className="num">{moeda(p.preco)}</td><td className="num">{p.controlaEstoque ? (saldo.get(p.id) ?? 0).toLocaleString('pt-BR') : '—'}</td><td><button className="btn btn-sm btn-sucesso" aria-label={`Adicionar ${p.nome}`} onClick={() => onAdicionar(p)}><Plus size={14} /> {n ? `Adicionar (${n.toLocaleString('pt-BR')})` : 'Adicionar'}</button></td></tr>; })}</tbody></table> : <p className="aviso-vazio">Nada encontrado neste grupo.</p>}
        {mais}
      </div>
    </Modal>
  );
}

export const itemDe = (p: Produto, extra: Partial<ItemVenda> = {}): ItemVenda => ({ id: novoId(), produtoId: p.id, tipo: p.tipo, nome: p.nome, unidade: p.unidade, qtd: 1, preco: p.preco, desconto: 0, custo: p.custo, comissaoPct: p.comissaoPct || undefined, ...extra });

export function VendaPage({ id, params }: { id: string; params: URLSearchParams }) {
  const { carregado } = useDados();
  const existente = useMapa('vendas').get(id);
  if (id === 'nova') return <Editor key={params.toString()} clienteId={params.get('cliente') ?? undefined} petId={params.get('pet') ?? undefined} orcamento={!!params.get('orcamento')} />;
  if (!existente) return <div className="pagina">{carregado ? <Vazio titulo="Ticket não encontrado" acao={<a className="btn btn-primario" href="#/vendas">Ver tickets</a>} /> : <p className="muted">Carregando…</p>}</div>;
  return existente.status === 'aberta' || existente.status === 'orcamento' ? <Editor key={id} existente={existente} receber={!!params.get('receber')} /> : <Fechada v={existente} />;
}

/** Ticket em edição. Dentro da ficha (`naFicha`) o cliente e o animal já estão escolhidos. */
export function Editor({ existente, clienteId, petId, naFicha, receber, orcamento, onNovo }: { orcamento?: boolean; existente?: Venda; clienteId?: string; petId?: string; naFicha?: boolean; receber?: boolean; onNovo?: () => void }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const toast = useToast();
  const confirmar = useConfirmar();
  const g = useGestao();
  const eu = useUsuario();
  const produtos = useMapa('produtos');
  const clientes = useMapa('clientes');
  const todosPets = useLista('pets');
  const movimentos = useLista('movimentos');
  const sal = useMemo(() => saldos(movimentos), [movimentos]);
  const unicos = clienteId ? todosPets.filter((p) => p.clienteId === clienteId && !p.obitoEm) : [];
  const [v, setV] = useState<Venda>(() => existente ?? {
    id: novoId(), clienteId, clienteNome: clientes.get(clienteId ?? '')?.nome ?? 'Consumidor',
    // cliente com um animal só: já vai no nome dele
    petId: petId ?? (unicos.length === 1 ? unicos[0].id : undefined), data: new Date().toISOString(), status: 'aberta', itens: [], desconto: 0, pagamentos: [], atendente: eu, criadoEm: new Date().toISOString(),
  });
  const [sujo, setSujo] = useState(false);
  const [grupo, setGrupo] = useState<GrupoItem>(naFicha ? 'clinica' : 'produto');
  const [lista, setLista] = useState(false);
  const [pagar, setPagar] = useState(!!receber && !!existente?.itens.length);
  const [enviado, setEnviado] = useState<'aberta' | 'orcamento' | null>(null);
  const gravado = useMapa('vendas').get(v.id);
  const { x: ctxPlano, aplicar, situacao } = usePlanos();
  // todo item, quantidade ou animal que muda recalcula o desconto do plano de saúde
  const set = (x: Partial<Venda>) => { setSujo(true); setV((a) => aplicar({ ...a, ...x })); };
  const setItem = (iid: string, x: Partial<ItemVenda>) => { setSujo(true); setV((a) => aplicar({ ...a, itens: a.itens.map((i) => (i.id === iid ? { ...i, ...x } : i)) })); };
  const cliente = clientes.get(v.clienteId ?? '');
  const pets = todosPets.filter((p) => p.clienteId === v.clienteId && !p.obitoEm);

  // outro aparelho lançou itens nesta comanda enquanto ela estava aberta aqui
  const [base, setBase] = useState(existente);
  if (existente && base && existente !== base) {
    setBase(existente);
    if (!sujo) setV(existente);
    else setV((a) => ({ ...a, numero: existente.numero, itens: [...a.itens, ...existente.itens.filter((i) => !a.itens.some((x) => x.id === i.id) && !base.itens.some((x) => x.id === i.id))] }));
  }

  const comissionado = (produtoId: string, pct?: number) => !!pct || g.categoriasComissao.includes('*') || g.categoriasComissao.includes(produtos.get(produtoId)?.categoria ?? '');
  const addProduto = (p: Produto) => {
    const igual = v.itens.find((i) => i.produtoId === p.id && (!i.desconto || i.plano) && i.preco === p.preco && (!i.profissional || (i.profissional === eu && p.tipo === 'produto')));
    if (igual) setItem(igual.id, { qtd: igual.qtd + 1 });
    else set({ itens: [...v.itens, itemDe(p, comissionado(p.id, p.comissaoPct) ? { profissional: eu } : {})] });
  };
  const salvar = (status: 'aberta' | 'orcamento') => {
    if (!v.itens.length) return toast('Adicione pelo menos um item', 'erro');
    gravar({ colecao: 'vendas', dados: { ...v, status } });
    setSujo(false);
    setV((a) => ({ ...a, status }));
    setEnviado(status);
    window.scrollTo(0, 0);
  };
  const excluir = async () => {
    if (!(await confirmar({ titulo: 'Excluir este ticket?', texto: 'Os itens lançados serão perdidos.', botao: 'Excluir', perigo: true }))) return;
    gravar({ colecao: 'vendas', dados: v, excluir: true });
    ir('/vendas');
  };
  const total = totalVenda(v);
  const planoVencido = !v.planoLiberado ? [...new Set([v.petId, ...v.itens.map((i) => i.petId)])].map((p) => situacao(p)).find((s) => s?.bloqueio === 'vencido') : undefined;

  const numero = gravado?.numero ?? existente?.numero;
  const doc = { ...v, numero };
  if (enviado) {
    const conteudo = (
      <>
        {!naFicha && <Cabecalho titulo={enviado === 'orcamento' ? 'Orçamento' : 'Registrar ticket'} />}
        <div className="acoes"><button className="btn btn-primario" onClick={() => (onNovo ? onNovo() : (setEnviado(null), ir(`/venda/nova?${new URLSearchParams({ ...(v.clienteId && { cliente: v.clienteId }), ...(v.petId && { pet: v.petId }), n: novoId().slice(0, 4) })}`)))}>Registrar novo ticket</button><button className="btn btn-secundario" onClick={() => setEnviado(null)}>Editar este ticket</button></div>
        <div className="sucesso-box">{enviado === 'orcamento' ? 'Orçamento' : 'Ticket'} nº {numero ?? '…'} de <b>{moeda(total)}</b> {enviado === 'orcamento' ? 'salvo com sucesso.' : 'registrado e enviado ao caixa com sucesso.'} {cliente && <a href={`#/cliente/${cliente.id}`}>Acessar financeiro de {cliente.nome}</a>}</div>
        <table className="tabela"><thead><tr><th>Impressão folha A4</th><th>Impressão térmica</th>{enviado === 'aberta' && <th>Caixa</th>}</tr></thead><tbody><tr>
          <td><button className="btn-icone" aria-label="Imprimir em folha A4" onClick={() => imprimirVenda(doc, cliente, pets, db.config)}><Printer size={22} /></button></td>
          <td><button className="btn-icone" aria-label="Imprimir em cupom térmico" onClick={() => imprimirCupom(doc, pets, db.config)}><Printer size={22} /></button></td>
          {enviado === 'aberta' && <td><button className="btn btn-sm btn-sucesso" onClick={() => { setEnviado(null); setPagar(true); }}>Receber agora</button></td>}
        </tr></tbody></table>
      </>);
    return naFicha ? <div className="aba-conteudo">{conteudo}</div> : <div className="pagina">{conteudo}</div>;
  }
  const conteudo = (
    <>
      {naFicha ? <h2>Financeiro - {existente ? `Ticket nº ${numero ?? '…'} (pendente)` : 'Registrar ticket'}</h2> : (
        <Cabecalho titulo={existente ? `${v.status === 'orcamento' ? 'Orçamento' : 'Ticket'} nº ${numero ?? '…'}` : orcamento ? 'Fazer orçamento' : 'Venda rápida'} sub={v.internacaoId ? 'Conta de internação' : sujo && existente ? 'Alterações ainda não salvas' : undefined}>
          {existente && <button className="btn-icone perigo" onClick={excluir} aria-label="Excluir ticket" title="Excluir ticket"><Trash2 size={18} /></button>}
          {existente && <button className="btn btn-secundario" onClick={() => imprimirVenda(doc, cliente, pets, db.config)}><Printer size={16} /> Folha A4</button>}
          {existente && <button className="btn btn-secundario" onClick={() => imprimirCupom(doc, pets, db.config)}><Printer size={16} /> Térmica</button>}
        </Cabecalho>)}
      {!naFicha && <div className="campo"><span className="campo-rotulo">Cliente e animal <small className="muted">(opcional na venda rápida paga na hora)</small></span>
        <SeletorCliente clienteId={v.clienteId} petId={v.petId} onChange={(c, p) => set({ clienteId: c?.id, clienteNome: c?.nome ?? 'Consumidor', petId: p?.id, itens: v.clienteId === c?.id ? v.itens : v.itens.map((i) => ({ ...i, petId: undefined })) })} /></div>}
      {naFicha && !petId && pets.length > 0 && <Campo rotulo="Animal"><select id="tk-animal" value={v.petId ?? ''} onChange={(e) => set({ petId: e.target.value || undefined })}><option value="">Nenhum em especial</option>{pets.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>}
      <div className="grupos-item" role="radiogroup" aria-label="O que buscar">
        {(Object.entries(GRUPOS_ITEM) as [GrupoItem, string][]).map(([k, r]) => <button key={k} type="button" role="radio" aria-checked={grupo === k} className={grupo === k ? 'ativo' : ''} onClick={() => setGrupo(k)}><span>{grupo === k && <Check size={20} strokeWidth={3.5} />}</span>{r}</button>)}
        <button type="button" className="btn btn-escuro" onClick={() => setLista(true)}>Exibir lista de serviços/produtos</button>
      </div>
      <div className="campo"><span className="campo-rotulo titulo-busca">Buscar</span><BuscaProduto grupo={grupo} onEscolher={addProduto} placeholder="Digite para buscar" autoFocus={!existente} /></div>
      {lista && <ListaItens grupo={grupo} setGrupo={setGrupo} saldo={sal} noTicket={v.itens} onAdicionar={addProduto} onFechar={() => setLista(false)} />}
      {planoVencido && <div className="alerta-box"><span>O <b>{planoVencido.plano.nome}</b> está com mensalidade vencida, por isso o desconto não entrou. <a href={`#/pet/${planoVencido.a.petId}/plano`}>Ver mensalidades</a> ou <button type="button" className="link" onClick={() => set({ planoLiberado: true })}>usar mesmo assim</button></span></div>}
      <div className="tabela-wrap"><table className="tabela tabela-itens"><thead><tr><th>Serviço / produto</th><th>Quantidade</th><th>Valor (R$)</th><th>Desconto (R$)</th><th className="num">Total</th><th>Gerenciar</th></tr></thead><tbody>
        {v.itens.map((i) => {
          const p = produtos.get(i.produtoId);
          const falta = p?.controlaEstoque && i.qtd > (sal.get(p.id) ?? 0);
          return (
            <tr key={i.id} className="item-venda">
              <td className="iv-nome"><b>{i.nome}</b>
                {(falta || !!p?.recorrenciaDias) && <small className="bloco muted">{falta && <span className="txt-perigo">Estoque: {(sal.get(i.produtoId) ?? 0).toLocaleString('pt-BR')} </span>}{p?.recorrenciaDias ? `Avisa retorno em ${p.recorrenciaDias} dias` : ''}</small>}
                {i.plano ? (() => { const s = situacao(i.petId ?? v.petId); const c = s?.plano.coberturas.find((y) => y.id === i.plano!.coberturaId); return <small className="bloco txt-ok" title={c && textoCobertura(c, ctxPlano.produtos)}>{i.plano!.nome}{i.plano!.qtd < i.qtd && `: ${i.plano!.qtd.toLocaleString('pt-BR')} de ${i.qtd.toLocaleString('pt-BR')} coberto(s)`} <button type="button" className="link" onClick={() => setItem(i.id, { plano: undefined, desconto: 0, semPlano: true })}>não usar</button></small>; })()
                  : i.semPlano && <small className="bloco muted">Sem o plano <button type="button" className="link" onClick={() => setItem(i.id, { semPlano: undefined, desconto: 0 })}>usar o plano</button></small>}
                {((pets.length > 1 && !(naFicha && petId)) || i.tipo === 'servico' || comissionado(i.produtoId, i.comissaoPct)) && <div className="iv-extra">
                  {pets.length > 1 && !(naFicha && petId) && <select aria-label="Pet do item" value={i.petId ?? ''} onChange={(e) => setItem(i.id, { petId: e.target.value || undefined })}><option value="">{pets.find((x) => x.id === v.petId)?.nome ?? 'Qual animal?'}</option>{pets.filter((x) => x.id !== v.petId).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>}
                  {(i.tipo === 'servico' || comissionado(i.produtoId, i.comissaoPct)) && <SelProfissional valor={i.profissional} onChange={(x) => setItem(i.id, { profissional: x })} vazio="Feito por" />}
                </div>}
              </td>
              <td data-r="Qtd"><Num valor={i.qtd} onChange={(n) => setItem(i.id, { qtd: n })} aria-label={`Quantidade de ${i.nome}`} /></td>
              <td data-r="Valor"><Num casas={2} valor={i.preco} onChange={(n) => setItem(i.id, { preco: n })} aria-label={`Preço de ${i.nome}`} /></td>
              <td data-r="Desconto"><Num casas={2} valor={i.desconto} onChange={(n) => setItem(i.id, { desconto: n, plano: undefined, semPlano: !!i.plano || i.semPlano })} aria-label={`Desconto de ${i.nome}`} /></td>
              <td className="num iv-total"><b>{moeda(totalItem(i))}</b></td>
              <td className="iv-tirar"><button className="btn-icone perigo" aria-label={`Remover ${i.nome}`} onClick={() => set({ itens: v.itens.filter((x) => x.id !== i.id) })}><Trash2 size={16} /></button></td>
            </tr>
          );
        })}
        {!v.itens.length && <tr><td colSpan={6} className="muted">Nenhum item. Busque acima pelo nome, código ou leitor de código de barras.</td></tr>}
      </tbody></table></div>
      <div className="ticket-pe">
        <Campo rotulo="Observações"><textarea rows={3} value={v.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        <div className="ticket-total">
          <div className="linha-total"><span>Subtotal</span><b>{moeda(subtotal(v))}</b></div>
          <label className="linha-total"><span>Desconto geral (R$)</span><Num className="input-curto" casas={2} valor={v.desconto} onChange={(n) => set({ desconto: n })} /></label>
          <div className="linha-total total-grande"><span>Total</span><b>{moeda(total)}</b></div>
        </div>
      </div>
      <div className="acoes">
        {orcamento ? null : existente?.status === 'aberta' && !naFicha ? <>
          <button className="btn btn-sucesso" disabled={!v.itens.length} onClick={() => setPagar(true)}><CheckCircle2 size={17} /> Receber {moeda(total)}</button>
          <button className="btn btn-primario" onClick={() => salvar('aberta')}><Save size={16} /> Salvar ticket</button>
        </> : <>
          <button className="btn btn-sucesso" onClick={() => salvar('aberta')}><Send size={16} /> Registrar ticket e enviar ao caixa</button>
          <button className="btn btn-primario" disabled={!v.itens.length} onClick={() => setPagar(true)}><CheckCircle2 size={17} /> Receber agora</button>
        </>}
        <button className={`btn ${orcamento ? 'btn-sucesso' : 'btn-secundario'}`} onClick={() => salvar('orcamento')}>Salvar como orçamento</button>
      </div>
      {g.fiscal.ativo && g.fiscal.autoProduto && <small className="muted">A nota fiscal dos produtos sai sozinha quando todos os pagamentos forem marcados como recebidos.</small>}
      {pagar && <Pagamentos v={v} onFechar={() => setPagar(false)} />}
    </>);
  return naFicha ? <div className="aba-conteudo">{conteudo}</div> : <div className="pagina">{conteudo}</div>;
}

function Pagamentos({ v, onFechar }: { v: Venda; onFechar: () => void }) {
  const { gravar } = useDados();
  const g = useGestao();
  const eu = useUsuario();
  const toast = useToast();
  const caixa = useCaixaAberto();
  const produtos = useMapa('produtos');
  const movimentos = useLista('movimentos');
  const cliente = useMapa('clientes').get(v.clienteId ?? '');
  const total = totalVenda(v);
  const [pags, setPags] = useState<Pagamento[]>(() => (v.pagamentos.length ? v.pagamentos : []));
  const [parc, setParc] = useState({ n: 1, venc: somaDias(dia(), 30) });
  const [entregue, setEntregue] = useState(0);
  const [doc, setDoc] = useState(v.documentoNota ?? cliente?.cpfCnpj ?? '');
  const falta = r2(total - soma(pags.map((p) => p.valor)));
  const add = (forma: FormaPagamento) => {
    if (falta <= 0) return toast('O valor da venda já está coberto', 'info');
    if (A_PRAZO.includes(forma)) setPags([...pags, ...parcelar(falta, parc.n, parc.venc, forma)]);
    else setPags([...pags, { id: novoId(), forma, valor: falta, recebido: true, taxaPct: taxaPadrao(g, forma), parcelas: forma === 'credito' ? 1 : undefined }]);
  };
  const mudar = (id: string, x: Partial<Pagamento>) => setPags(pags.map((p) => (p.id === id ? { ...p, ...x } : p)));
  const semPet = v.clienteId ? v.itens.filter((i) => produtos.get(i.produtoId)?.recorrenciaDias && !(i.petId ?? v.petId)) : [];
  const dinheiro = soma(pags.filter((p) => p.forma === 'dinheiro' && p.recebido).map((p) => p.valor));
  const finalizar = () => {
    const agora = new Date().toISOString();
    const pagamentos = pags.map((p): Pagamento => (p.recebido ? { ...p, recebidoEm: p.recebidoEm ?? agora, recebidoPor: p.recebidoPor ?? eu, caixaId: p.caixaId ?? caixa?.id, vencimento: undefined } : { ...p, vencimento: p.vencimento ?? dia() }));
    const venda: Venda = { ...v, pagamentos, documentoNota: doc.trim() && doc.trim() !== cliente?.cpfCnpj ? doc.trim() : undefined };
    const erro = problemasVenda(venda);
    if (erro) return toast(erro, 'erro');
    gravar(finalizarVenda(venda, produtos, movimentos, agora, eu));
    toast('Ticket recebido');
    onFechar();
    ir(`/venda/${v.id}`);
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={`Receber ${moeda(total)}`} rodape={<>
      <span className={`flex1 ${falta ? 'txt-perigo' : 'muted'}`}>{falta > 0 ? `Falta lançar ${moeda(falta)}` : falta < 0 ? `Passou ${moeda(-falta)}` : 'Valor fechado'}</span>
      <button className="btn btn-secundario" onClick={onFechar}>Voltar</button><button id="btn-concluir" className="btn btn-primario" disabled={!!falta} onClick={finalizar}>Concluir</button></>}>
      <div className="aba-conteudo">
        {!caixa && pags.some((p) => p.recebido) && <div className="alerta-box"><span>O caixa está fechado: este recebimento não vai entrar na conferência do dia. <a href="#/caixa">Abrir o caixa</a></span></div>}
        {semPet.length > 0 && <div className="alerta-box"><span><b>{semPet.map((i) => i.nome).join(', ')}</b> gera aviso de retorno, mas nenhum pet foi escolhido. Volte e escolha o pet para o sistema lembrar o tutor.</span></div>}
        {!v.clienteId && v.itens.some((i) => produtos.get(i.produtoId)?.recorrenciaDias) && <div className="alerta-box info"><span>Sem cliente identificado, os itens recorrentes desta venda não geram aviso de retorno.</span></div>}
        <div><span className="campo-rotulo">Como o cliente vai pagar?</span><div className="chips">{(Object.keys(FORMAS) as FormaPagamento[]).map((f) => <button key={f} className="chip" onClick={() => add(f)} disabled={!v.clienteId && A_PRAZO.includes(f)} title={!v.clienteId && A_PRAZO.includes(f) ? 'Identifique o cliente para vender a prazo' : undefined}><Plus size={13} /> {FORMAS[f]}</button>)}</div></div>
        {v.clienteId && falta > 0 && <div className="linha-inline"><small className="muted">A prazo ou boleto em</small><select aria-label="Parcelas a prazo" value={parc.n} onChange={(e) => setParc({ ...parc, n: +e.target.value })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}x</option>)}</select><small className="muted">primeira em</small><input type="date" aria-label="Primeiro vencimento" value={parc.venc} onChange={(e) => e.target.value && setParc({ ...parc, venc: e.target.value })} /></div>}
        <div className="pagamentos">
          {pags.map((p) => (
            <div key={p.id} className="pagamento">
              <strong>{FORMAS[p.forma]}</strong>
              <Num casas={2} valor={p.valor} onChange={(n) => mudar(p.id, { valor: n })} aria-label={`Valor em ${FORMAS[p.forma]}`} />
              {p.forma === 'credito' ? <select aria-label="Parcelas no cartão" value={p.parcelas ?? 1} onChange={(e) => mudar(p.id, { parcelas: +e.target.value, taxaPct: taxaPadrao(g, 'credito', +e.target.value) })}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}x</option>)}</select>
                : !p.recebido ? <input type="date" aria-label="Vencimento" value={p.vencimento ?? dia()} onChange={(e) => e.target.value && mudar(p.id, { vencimento: e.target.value })} /> : <span />}
              <label className="check"><input type="checkbox" checked={p.recebido} onChange={(e) => mudar(p.id, { recebido: e.target.checked, vencimento: e.target.checked ? undefined : p.vencimento ?? dia() })} /> Recebido</label>
              <button className="btn-icone" aria-label="Remover pagamento" onClick={() => setPags(pags.filter((x) => x.id !== p.id))}><X size={16} /></button>
            </div>
          ))}
        </div>
        {dinheiro > 0 && <div className="linha-inline"><small>Cliente entregou</small><Num className="input-curto" casas={2} valor={entregue || undefined} onChange={setEntregue} aria-label="Valor entregue" />{entregue > dinheiro && <b>Troco: {moeda(r2(entregue - dinheiro))}</b>}</div>}
        {g.fiscal.ativo && <Campo rotulo="CPF/CNPJ na nota" dica="Em branco, a nota sai sem identificação"><input value={doc} onChange={(e) => setDoc(e.target.value)} /></Campo>}
      </div>
    </Modal>
  );
}

/** Marca uma parcela como recebida (total ou em parte). Quando a última é recebida, a nota é emitida. */
export function ReceberModal({ venda, pagamento, onFechar }: { venda: Venda; pagamento: Pagamento; onFechar: () => void }) {
  const { gravar } = useDados();
  const g = useGestao();
  const eu = useUsuario();
  const toast = useToast();
  const caixa = useCaixaAberto();
  const [forma, setForma] = useState<FormaPagamento>(A_PRAZO.includes(pagamento.forma) ? 'dinheiro' : pagamento.forma);
  const [valor, setValor] = useState(pagamento.valor);
  const [data, setData] = useState(dia());
  const [resto, setResto] = useState(somaMeses(dia(), 1));
  const falta = r2(pagamento.valor - valor);
  const salvar = () => {
    if (!(valor > 0) || falta < 0) return toast('O valor precisa ser maior que zero e no máximo o da parcela', 'erro');
    const pago: Pagamento = { ...pagamento, forma, valor, taxaPct: taxaPadrao(g, forma), recebido: true, recebidoEm: data === dia() ? new Date().toISOString() : new Date(`${data}T12:00`).toISOString(), recebidoPor: eu, caixaId: data === dia() ? caixa?.id : undefined, vencimento: undefined };
    const nova = comQuitacao({ ...venda, pagamentos: venda.pagamentos.flatMap((p) => (p.id === pagamento.id ? [pago, ...(falta > 0 ? [{ ...pagamento, id: novoId(), valor: falta, vencimento: resto }] : [])] : [p])) });
    gravar({ colecao: 'vendas', dados: nova });
    const temProduto = venda.itens.some((i) => i.tipo === 'produto');
    toast(quitada(nova) ? (g.fiscal.ativo && g.fiscal.autoProduto && temProduto ? 'Ticket quitado: a nota dos produtos vai ser emitida' : 'Recebido: ticket quitado') : 'Pagamento recebido');
    onFechar();
  };
  return (
    <Modal aberto onFechar={onFechar} titulo={`Receber de ${venda.clienteNome}`} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-receber" className="btn btn-primario" onClick={salvar}>Marcar como recebido</button></>}>
      <div className="grade-form g2">
        <Campo rotulo="Valor recebido" dica={falta > 0 ? `Ficam ${moeda(falta)} em aberto` : `Parcela de ${moeda(pagamento.valor)}`}><Num casas={2} valor={valor} onChange={setValor} /></Campo>
        <Campo rotulo="Recebido em"><input type="date" max={dia()} value={data} onChange={(e) => e.target.value && setData(e.target.value)} /></Campo>
        <Campo rotulo="Forma" span={2}><Chips<FormaPagamento> permitirLimpar={false} valor={forma} onChange={(f) => f && setForma(f)} opcoes={opcoes(FORMAS).filter((o) => o.v !== 'crediario')} /></Campo>
        {falta > 0 && <Campo rotulo="O restante vence em"><input type="date" value={resto} onChange={(e) => e.target.value && setResto(e.target.value)} /></Campo>}
        {!caixa && data === dia() && <div className="alerta-box span-2"><span>O caixa está fechado: este recebimento não entra na conferência do dia.</span></div>}
      </div>
    </Modal>
  );
}

function Fechada({ v }: { v: Venda }) {
  const { gravar, pedirNota, processarNotas } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const confirmar = useConfirmar();
  const cliente = useMapa('clientes').get(v.clienteId ?? '');
  const pets = useLista('pets').filter((p) => p.clienteId === v.clienteId);
  const movimentos = useLista('movimentos');
  const preventivos = useLista('preventivos');
  const pacotes = useLista('pacotes');
  const notas = useLista('notas').filter((n) => n.vendaId === v.id);
  const [receber, setReceber] = useState<Pagamento | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const s = SITUACAO[situacaoVenda(v)];
  const nomePet = (id?: string) => pets.find((p) => p.id === (id ?? v.petId))?.nome;
  const temTipo = (t: 'produto' | 'servico') => v.itens.some((i) => i.tipo === t && totalItem(i) > 0);
  const emitir = async (tipo: Nota['tipo']) => {
    setOcupado(true);
    const erro = await pedirNota(v, tipo);
    setOcupado(false);
    toast(erro ?? 'Pedido de nota enviado', erro ? 'erro' : 'ok');
  };
  const recibo = `*Recibo — ${db.config.clinica}*\nTicket nº ${v.numero ?? ''} • ${fmtDia(v.data)}\n${v.itens.map((i) => `• ${i.qtd.toLocaleString('pt-BR')}x ${i.nome}: ${moeda(totalItem(i))}`).join('\n')}${v.desconto ? `\nDesconto: ${moeda(v.desconto)}` : ''}\n*Total: ${moeda(totalVenda(v))}*${saldoVenda(v) > 0 ? `\nEm aberto: ${moeda(saldoVenda(v))}` : ''}${notas.find((n) => n.status === 'autorizada' && n.urlPdf) ? `\nNota fiscal: ${notas.find((n) => n.status === 'autorizada' && n.urlPdf)!.urlPdf}` : ''}`;
  return (
    <div className="pagina">
      <Cabecalho titulo={<>Ticket nº {v.numero ?? '…'} <Badge tom={s.tom}>{s.r}</Badge></>} sub={`${fmtDataHora(v.data)} • atendente ${v.atendente}`}>
        <button className="btn btn-secundario" onClick={() => imprimirVenda(v, cliente, pets, db.config)}><Printer size={16} /> Folha A4</button>
        <button className="btn btn-secundario" onClick={() => imprimirCupom(v, pets, db.config)}><Printer size={16} /> Térmica</button>
        {cliente && <BotaoZap telefone={cliente.telefone} texto={recibo} rotulo="Enviar recibo" />}
        {pode.cancelar && v.status === 'finalizada' && <button className="btn btn-perigo" onClick={() => setCancelar(true)}><Ban size={16} /> Cancelar ticket</button>}
      </Cabecalho>
      {v.status === 'cancelada' && <div className="alerta-box"><span>Cancelada em {fmtDia(v.canceladaEm)}: {v.motivoCancelamento}</span></div>}
      <div className="venda-layout">
        <div className="aba-conteudo">
          <section className="cartao"><h2 className="cartao-titulo">{cliente ? <a href={`#/cliente/${cliente.id}`}>{cliente.nome}</a> : v.clienteNome}{nomePet() && <> • <a href={`#/pet/${v.petId}`}>{nomePet()}</a></>}</h2>
            <div className="tabela-wrap"><table className="tabela tabela-compacta"><thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Preço</th><th className="num">Total</th></tr></thead><tbody>
              {v.itens.map((i) => <tr key={i.id}><td>{i.nome}<small className="bloco muted">{[i.petId && nomePet(i.petId), i.profissional].filter(Boolean).join(' • ')}</small></td><td className="num">{i.qtd.toLocaleString('pt-BR')}</td><td className="num">{moeda(i.preco)}{i.desconto > 0 && <small className="bloco muted">− {moeda(i.desconto)}{i.plano && ` (${i.plano.nome})`}</small>}</td><td className="num">{moeda(totalItem(i))}</td></tr>)}
              {v.desconto > 0 && <tr><td colSpan={3}>Desconto geral</td><td className="num">− {moeda(v.desconto)}</td></tr>}
              <tr><td colSpan={3}><b>Total</b></td><td className="num"><b>{moeda(totalVenda(v))}</b></td></tr>
            </tbody></table></div>
            {v.obs && <p className="muted">{v.obs}</p>}
          </section>
          <section className="cartao"><h2 className="cartao-titulo">Pagamentos</h2>
            <div className="lista-simples">{v.pagamentos.map((p) => (
              <div key={p.id} className="item-simples"><span className="flex1"><b>{FORMAS[p.forma]}</b>{p.parcelas && p.parcelas > 1 ? ` em ${p.parcelas}x` : ''}<small className="bloco muted">{p.recebido ? `Recebido em ${fmtDia(p.recebidoEm)}${p.recebidoPor ? ` por ${p.recebidoPor}` : ''}` : `Vence em ${fmtDia(p.vencimento)}`}</small></span><b>{moeda(p.valor)}</b>
                {v.status === 'finalizada' && (p.recebido ? <><Badge tom="ok">Recebido</Badge>{pode.cancelar && <button className="btn-icone" title="Desfazer recebimento" aria-label="Desfazer recebimento" onClick={async () => { if (!(await confirmar({ titulo: 'Desfazer este recebimento?', texto: notas.some((n) => n.status === 'autorizada') ? 'A nota fiscal já emitida continua valendo.' : undefined, botao: 'Desfazer' }))) return; gravar({ colecao: 'vendas', dados: comQuitacao({ ...v, pagamentos: v.pagamentos.map((x) => (x.id === p.id ? { ...x, recebido: false, recebidoEm: undefined, recebidoPor: undefined, caixaId: undefined, vencimento: dia() } : x)) }) }); }}><Undo2 size={16} /></button>}</>
                  : pode.vender && <button className="btn btn-sm btn-sucesso" onClick={() => setReceber(p)}>Marcar recebido</button>)}</div>
            ))}{!v.pagamentos.length && <p className="muted">Sem valor a receber.</p>}</div>
          </section>
        </div>
        <aside className="cartao venda-resumo">
          <h2 className="cartao-titulo">Nota fiscal</h2>
          {notas.map((n) => <NotaResumo key={n.id} n={n} />)}
          {v.status === 'finalizada' && pode.vender && (g.fiscal.ativo ? <>
            {(['nfce', 'nfse'] as const).filter((t) => temTipo(t === 'nfce' ? 'produto' : 'servico')).map((t) => { const n = notas.find((x) => x.id === `${t}-${v.id}`); return (!n || n.status === 'erro') && <button key={t} className="btn btn-secundario btn-largo" disabled={ocupado} onClick={() => emitir(t)}>{n ? 'Tentar de novo: ' : 'Emitir '}{t === 'nfce' ? 'nota de produtos' : 'nota de serviços'}</button>; })}
            {!notas.length && g.fiscal.autoProduto && temTipo('produto') && <small className="muted">{quitada(v) ? 'A nota é criada assim que a venda chega ao servidor.' : `Sai sozinha quando os ${moeda(saldoVenda(v))} restantes forem recebidos.`}</small>}
            {notas.some((n) => ['pendente', 'processando'].includes(n.status)) && <button className="btn btn-fantasma btn-largo" disabled={ocupado} onClick={async () => { setOcupado(true); const e = await processarNotas(); setOcupado(false); if (e) toast(e, 'erro'); }}><RefreshCw size={15} className={ocupado ? 'girando' : ''} /> Atualizar situação</button>}
          </> : <small className="muted">A emissão está desligada. {pode.configurar && <a href="#/ajustes">Ligar em Configurações</a>}</small>)}
        </aside>
      </div>
      {receber && <ReceberModal venda={v} pagamento={receber} onFechar={() => setReceber(null)} />}
      <Modal aberto={cancelar} onFechar={() => setCancelar(false)} titulo={`Cancelar o ticket nº ${v.numero ?? ''}?`} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setCancelar(false)}>Voltar</button><button id="btn-cancelar-venda" className="btn btn-perigo" disabled={!motivo.trim()} onClick={() => { gravar(cancelarVenda(v, movimentos, preventivos, pacotes, new Date().toISOString(), eu, motivo.trim())); toast('Ticket cancelado'); setCancelar(false); }}>Cancelar ticket</button></>}>
        <div className="aba-conteudo"><p className="sem-margem">Os produtos voltam ao estoque, os avisos de retorno desta venda somem e as notas emitidas são canceladas na SEFAZ (a nota de produto só pode ser cancelada dentro do prazo legal, em geral 30 minutos).</p>{recebido(v) > 0 && <p className="sem-margem"><b>Devolva {moeda(recebido(v))} ao cliente.</b></p>}<Campo rotulo="Motivo *"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Campo></div>
      </Modal>
    </div>
  );
}

export function NotaResumo({ n }: { n: Nota }) {
  const s = STATUS_NOTA[n.status];
  return (
    <div className="nota-resumo">
      <div className="linha-inline"><b>{n.tipo === 'nfce' ? 'Produtos (NFC-e)' : 'Serviços (NFS-e)'}{n.numero ? ` nº ${n.numero}` : ''}</b><Badge tom={s.tom}>{s.r}</Badge>{n.simulada ? <Badge tom="alerta">Simulada</Badge> : n.ambiente === 'homologacao' && <Badge tom="alerta">Teste</Badge>}</div>
      {n.erro && n.status !== 'autorizada' && <small className="txt-perigo bloco">{n.erro}</small>}
      {n.erroCancelamento && <small className="txt-perigo bloco">Cancelamento recusado: {n.erroCancelamento}</small>}
      {n.cancelarPedido && n.status !== 'cancelada' && !n.erroCancelamento && <small className="muted bloco">Cancelamento em andamento</small>}
      <div className="chips">{n.urlPdf && <a className="link" href={n.urlPdf} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Ver nota</a>}{n.urlXml && <a className="link" href={n.urlXml} target="_blank" rel="noreferrer">XML</a>}</div>
    </div>
  );
}

function imprimirVenda(v: Venda, c: Cliente | undefined, pets: Pet[], cfg: Config) {
  const titulo = v.status === 'orcamento' ? 'Orçamento' : v.status === 'aberta' ? 'Ticket' : 'Recibo';
  const nomes = pets.filter((p) => p.id === v.petId || v.itens.some((i) => i.petId === p.id)).map((p) => p.nome).join(', ');
  imprimirDocumento(`${titulo} nº ${v.numero ?? ''}`, `<h2>${titulo} nº ${v.numero ?? ''}</h2><div class="grade"><div><b>Cliente:</b> ${textoParaHtml(v.clienteNome)}</div><div><b>Data:</b> ${fmtDia(v.data)}</div><div><b>CPF/CNPJ:</b> ${textoParaHtml(c?.cpfCnpj ?? '—')}</div><div><b>Pet:</b> ${textoParaHtml(nomes || '—')}</div></div>
<table><tr><th>Item</th><th>Qtd</th><th>Preço</th><th>Total</th></tr>${v.itens.map((i) => `<tr><td>${textoParaHtml(i.nome)}</td><td>${i.qtd.toLocaleString('pt-BR')} ${textoParaHtml(i.unidade)}</td><td>${moeda(i.preco)}</td><td>${moeda(totalItem(i))}</td></tr>`).join('')}${v.desconto ? `<tr><td colspan="3">Desconto</td><td>− ${moeda(v.desconto)}</td></tr>` : ''}<tr><th colspan="3">Total</th><th>${moeda(totalVenda(v))}</th></tr></table>
${v.pagamentos.length ? `<h3>Pagamentos</h3><table>${v.pagamentos.map((p) => `<tr><td>${FORMAS[p.forma]}${p.parcelas && p.parcelas > 1 ? ` ${p.parcelas}x` : ''}</td><td>${p.recebido ? `Recebido em ${fmtDia(p.recebidoEm)}` : `Vence em ${fmtDia(p.vencimento)}`}</td><td>${moeda(p.valor)}</td></tr>`).join('')}</table>` : ''}
${v.obs ? `<p>${textoParaHtml(v.obs)}</p>` : ''}${v.status === 'finalizada' ? '<p><small>Este recibo não substitui a nota fiscal.</small></p>' : ''}`, cfg);
}

function imprimirCupom(v: Venda, pets: Pet[], cfg: Config) {
  const titulo = v.status === 'orcamento' ? 'Orçamento' : 'Ticket';
  const pet = pets.find((p) => p.id === v.petId)?.nome;
  imprimirTermica(`${titulo} nº ${v.numero ?? ''}`, `<p><b>${titulo} nº ${v.numero ?? ''}</b> ${fmtDia(v.data)}</p><p>Cliente: ${textoParaHtml(v.clienteNome)}${pet ? `<br>Animal: ${textoParaHtml(pet)}` : ''}</p><hr><table>${v.itens.map((i) => `<tr><td>${i.qtd.toLocaleString('pt-BR')}x ${textoParaHtml(i.nome)}</td><td>${moeda(totalItem(i))}</td></tr>`).join('')}${v.desconto ? `<tr><td>Desconto</td><td>− ${moeda(v.desconto)}</td></tr>` : ''}<tr class="t"><td>TOTAL</td><td>${moeda(totalVenda(v))}</td></tr></table>${v.status === 'finalizada' ? `<hr><table>${v.pagamentos.map((p) => `<tr><td>${FORMAS[p.forma]}${p.recebido ? '' : ` (vence ${fmtDia(p.vencimento)})`}</td><td>${moeda(p.valor)}</td></tr>`).join('')}</table>` : ''}<hr><p class="c">Sem valor fiscal</p>`, cfg);
}
