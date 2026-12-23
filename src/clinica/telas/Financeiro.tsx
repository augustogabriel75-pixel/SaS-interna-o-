import { useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Download, Pencil, Plus, Printer, Trash2, TrendingUp } from 'lucide-react';
import { useStore } from '../../store';
import { usePode } from '../../auth';
import { Abas, Badge, Campo, Chips, Modal, Stat, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { baixarCsv, Barras, BotaoZap, Cabecalho, FORMAS, mesAtual, Num, opcoes, Periodo, useLimite, type Intervalo } from '../comum';
import { agrupar, clientesQueMaisGastaram, comissoes, contasReceber, demonstrativo, dia, fluxoCaixa, grupoItem, GRUPOS_ITEM, ticketMedio, type GrupoItem, fmtDia, moeda, novoId, pagamentosDe, r2, rankingItens, soma, somaMeses, taxaDe } from '../regras';
import type { FormaPagamento, Lancamento } from '../tipos';
import Metas from './Metas';
import { ReceberModal } from './Vendas';

type Aba = 'resumo' | 'metas' | 'ticket-medio' | 'receber' | 'pagar' | 'pagamentos' | 'fluxo' | 'comissoes' | 'grupos' | 'itens' | 'clientes';
const ABAS: { id: Aba; rotulo: string }[] = [{ id: 'resumo', rotulo: 'Financeiro geral' }, { id: 'metas', rotulo: 'Metas' }, { id: 'ticket-medio', rotulo: 'Ticket médio' }, { id: 'receber', rotulo: 'A receber' }, { id: 'pagar', rotulo: 'A pagar' }, { id: 'pagamentos', rotulo: 'Recebidos e pagos' }, { id: 'fluxo', rotulo: 'Fluxo de caixa' }, { id: 'comissoes', rotulo: 'Comissões' }, { id: 'grupos', rotulo: 'Grupos de contas' }, { id: 'itens', rotulo: 'Produtos e serviços' }, { id: 'clientes', rotulo: 'Quem mais gastou' }];

export default function Financeiro({ aba, ver }: { aba?: string; ver?: string }) {
  const ativa = ABAS.find((a) => a.id === aba)?.id ?? 'resumo';
  const [periodo, setPeriodo] = useState(mesAtual());
  return (
    <div className="pagina">
      <Cabecalho titulo="Financeiro" />
      <Abas<Aba> abas={ABAS} ativa={ativa} onChange={(a) => ir(`/financeiro/${a}`)} />
      {!['receber', 'pagar', 'metas'].includes(ativa) && <div className="cartao"><Periodo valor={periodo} onChange={setPeriodo} /></div>}
      {ativa === 'resumo' && <Resumo p={periodo} />}
      {ativa === 'metas' && <Metas />}
      {ativa === 'receber' && <Receber />}
      {ativa === 'pagar' && <Pagar />}
      {ativa === 'fluxo' && <Fluxo p={periodo} />}
      {ativa === 'comissoes' && <Comissoes p={periodo} />}
      {ativa === 'itens' && <Itens key={ver} p={periodo} ver={ver} />}
      {ativa === 'ticket-medio' && <TicketMedio p={periodo} />}
      {ativa === 'pagamentos' && <Pagamentos p={periodo} />}
      {ativa === 'grupos' && <Grupos p={periodo} />}
      {ativa === 'clientes' && <QuemMaisGastou p={periodo} />}
    </div>
  );
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function Resumo({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const lancamentos = useLista('lancamentos');
  const d = useMemo(() => demonstrativo(vendas, lancamentos, p.de, p.ate), [vendas, lancamentos, p]);
  const meses = useMemo(() => Array.from({ length: 6 }, (_, i) => { const m = mesAtual(somaMeses(dia().slice(0, 8) + '01', i - 5)); const x = demonstrativo(vendas, lancamentos, m.de, m.ate); return { rotulo: `${MESES[+m.de.slice(5, 7) - 1]}/${m.de.slice(2, 4)}`, valor: x.receita, resultado: x.resultado }; }), [vendas, lancamentos]);
  const formas = useMemo(() => { const m = new Map<FormaPagamento, { valor: number; taxa: number }>(); pagamentosDe(vendas).filter((x) => x.pagamento.recebido && dia(x.pagamento.recebidoEm!) >= p.de && dia(x.pagamento.recebidoEm!) <= p.ate).forEach(({ pagamento: g }) => { const x = m.get(g.forma) ?? { valor: 0, taxa: 0 }; m.set(g.forma, { valor: r2(x.valor + g.valor), taxa: r2(x.taxa + taxaDe(g)) }); }); return [...m].sort((a, b) => b[1].valor - a[1].valor); }, [vendas, p]);
  const L = ({ r, v, forte, menos }: { r: string; v: number; forte?: boolean; menos?: boolean }) => <tr><td>{forte ? <b>{r}</b> : r}</td><td className="num">{forte ? <b className={v < 0 ? 'txt-perigo' : ''}>{moeda(v)}</b> : `${menos && v ? '− ' : ''}${moeda(v)}`}</td></tr>;
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4">
        <Stat rotulo="Receita" valor={moeda(d.receita)} icone={<ArrowUpCircle size={20} />} tom="ok" />
        <Stat rotulo="Custos e despesas" valor={moeda(r2(d.cmv + d.taxas + d.totalDespesas))} icone={<ArrowDownCircle size={20} />} tom="alerta" />
        <Stat rotulo="Resultado" valor={moeda(d.resultado)} icone={<TrendingUp size={20} />} tom={d.resultado < 0 ? 'perigo' : 'info'} />
        <Stat rotulo="Média por venda" valor={moeda(d.vendas ? r2((d.produtos + d.servicos) / d.vendas) : 0)} icone={<TrendingUp size={20} />} />
      </div>
      <div className="grade-resumo">
        <section className="cartao"><h2 className="cartao-titulo">Resultado do período</h2><table className="tabela tabela-compacta"><tbody>
          <L r="Venda de produtos" v={d.produtos} /><L r="Serviços" v={d.servicos} />{d.outras > 0 && <L r="Outras receitas" v={d.outras} />}<L r="Receita" v={d.receita} forte />
          <L r="Custo dos produtos vendidos" v={d.cmv} menos /><L r="Taxas de cartão e Pix" v={d.taxas} menos /><L r="Margem" v={d.margem} forte />
          {d.despesas.map((x) => <L key={x.categoria} r={x.categoria} v={x.valor} menos />)}<L r="Resultado" v={d.resultado} forte />
        </tbody></table><small className="muted">Vendas pela data da venda e despesas pelo vencimento. Boletos de mercadoria não entram como despesa: o custo entra quando o produto é vendido.</small></section>
        <section className="cartao">
          <Barras titulo="Receita dos últimos 6 meses" dados={meses} />
          <table className="tabela tabela-compacta"><thead><tr><th>Mês</th><th className="num">Receita</th><th className="num">Resultado</th></tr></thead><tbody>{meses.map((m) => <tr key={m.rotulo}><td>{m.rotulo}</td><td className="num">{moeda(m.valor)}</td><td className={`num ${m.resultado < 0 ? 'txt-perigo' : ''}`}>{moeda(m.resultado)}</td></tr>)}</tbody></table>
        </section>
      </div>
      <section className="cartao"><h2 className="cartao-titulo">Recebido por forma de pagamento</h2>{!formas.length ? <p className="muted">Nada recebido no período.</p> : <table className="tabela tabela-compacta"><thead><tr><th>Forma</th><th className="num">Recebido</th><th className="num">Taxa</th><th className="num">Líquido</th></tr></thead><tbody>{formas.map(([f, x]) => <tr key={f}><td>{FORMAS[f]}</td><td className="num">{moeda(x.valor)}</td><td className="num">{moeda(x.taxa)}</td><td className="num">{moeda(r2(x.valor - x.taxa))}</td></tr>)}</tbody></table>}</section>
    </div>
  );
}

export function Receber({ soVencidas }: { soVencidas?: boolean }) {
  const vendas = useLista('vendas');
  const clientes = useLista('clientes');
  const g = useGestao();
  const { db } = useStore();
  const [so, setSo] = useState<'vencidas' | 'avencer' | undefined>(soVencidas ? 'vencidas' : undefined);
  const [alvo, setAlvo] = useState<ReturnType<typeof contasReceber>[number] | null>(null);
  const hoje = dia();
  const todas = useMemo(() => contasReceber(vendas), [vendas]);
  const lista = todas.filter((x) => !so || (so === 'vencidas') === ((x.pagamento.vencimento ?? hoje) < hoje));
  const { visiveis, mais } = useLimite(lista);
  const vencidas = todas.filter((x) => (x.pagamento.vencimento ?? hoje) < hoje);
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Total a receber" valor={moeda(soma(todas.map((x) => x.pagamento.valor)))} icone={<ArrowUpCircle size={20} />} tom="info" /><Stat rotulo="Vencido" valor={moeda(soma(vencidas.map((x) => x.pagamento.valor)))} icone={<ArrowUpCircle size={20} />} tom="perigo" onClick={() => setSo(so === 'vencidas' ? undefined : 'vencidas')} /></div>
      <Chips valor={so} onChange={setSo} opcoes={[{ v: 'vencidas', r: 'Vencidas' }, { v: 'avencer', r: 'A vencer' }]} />
      {!lista.length ? <Vazio titulo="Nada a receber" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Vencimento</th><th>Cliente</th><th>Venda</th><th>Forma</th><th className="num">Valor</th><th /></tr></thead><tbody>
        {visiveis.map((x) => { const c = clientes.find((k) => k.id === x.venda.clienteId); const v = x.pagamento.vencimento ?? hoje; return <tr key={x.pagamento.id}><td>{fmtDia(v)} {v < hoje && <Badge tom="perigo">Vencida</Badge>}</td><td>{c ? <a href={`#/cliente/${c.id}`}>{c.nome}</a> : x.venda.clienteNome}</td><td><a href={`#/venda/${x.venda.id}`}>nº {x.venda.numero}</a></td><td>{FORMAS[x.pagamento.forma]}</td><td className="num"><b>{moeda(x.pagamento.valor)}</b></td><td><div className="acoes-linha">{c && <BotaoZap telefone={c.telefone} rotulo="Cobrar" texto={preencher(g.mensagens.cobranca, { tutor: c.nome.split(' ')[0], valor: moeda(x.pagamento.valor), data: fmtDia(v), clinica: db.config.clinica })} />}<button className="btn btn-sm btn-sucesso" onClick={() => setAlvo(x)}>Recebido</button></div></td></tr>; })}
      </tbody></table></div>}
      {mais}
      {alvo && <ReceberModal venda={alvo.venda} pagamento={alvo.pagamento} onFechar={() => setAlvo(null)} />}
    </div>
  );
}

function Pagar() {
  const { gravar } = useDados();
  const g = useGestao();
  const toast = useToast();
  const confirmar = useConfirmar();
  const todos = useLista('lancamentos');
  const [so, setSo] = useState<'aberto' | 'pago'>('aberto');
  const [f, setF] = useState<(Partial<Lancamento> & { repetir?: number }) | null>(null);
  const hoje = dia();
  const abertas = todos.filter((l) => l.tipo === 'despesa' && !l.pagoEm);
  const lista = todos.filter((l) => (so === 'pago') === !!l.pagoEm).sort((a, b) => (so === 'pago' ? b.vencimento.localeCompare(a.vencimento) : a.vencimento.localeCompare(b.vencimento)));
  const { visiveis, mais } = useLimite(lista);
  const set = (x: Partial<Lancamento> & { repetir?: number }) => setF((a) => ({ ...a, ...x }));
  const salvar = () => {
    if (!f?.descricao?.trim() || !(f.valor! > 0)) return toast('Informe a descrição e o valor', 'erro');
    const { repetir = 1, ...l } = f;
    const vezes = l.id ? 1 : Math.max(1, Math.min(60, Math.round(repetir)));
    const serieId = vezes > 1 ? novoId() : l.serieId;
    gravar(Array.from({ length: vezes }, (_, i) => ({ colecao: 'lancamentos' as const, dados: { ...(l as Lancamento), id: l.id ?? novoId(), descricao: l.descricao!.trim() + (vezes > 1 ? ` (${i + 1}/${vezes})` : ''), vencimento: somaMeses(l.vencimento!, i), pagoEm: i === 0 ? l.pagoEm || undefined : undefined, serieId } })));
    toast(vezes > 1 ? `${vezes} contas lançadas` : 'Lançamento salvo');
    setF(null);
  };
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Contas em aberto" valor={moeda(soma(abertas.map((l) => l.valor)))} icone={<ArrowDownCircle size={20} />} tom="info" /><Stat rotulo="Vencidas" valor={moeda(soma(abertas.filter((l) => l.vencimento < hoje).map((l) => l.valor)))} icone={<ArrowDownCircle size={20} />} tom="perigo" /></div>
      <div className="secao-cab"><Chips permitirLimpar={false} valor={so} onChange={(v) => v && setSo(v)} opcoes={[{ v: 'aberto', r: 'Em aberto' }, { v: 'pago', r: 'Pagas' }]} /><button className="btn btn-primario" onClick={() => setF({ tipo: 'despesa', categoria: 'Outros', vencimento: hoje, valor: 0, descricao: '' })}><Plus size={16} /> Lançar conta</button></div>
      {!lista.length ? <Vazio titulo="Nenhuma conta" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Vencimento</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th /></tr></thead><tbody>
        {visiveis.map((l) => <tr key={l.id}><td>{fmtDia(l.vencimento)} {!l.pagoEm && l.vencimento < hoje && <Badge tom="perigo">Vencida</Badge>}{l.pagoEm && <small className="bloco muted">paga em {fmtDia(l.pagoEm)}</small>}</td><td>{l.descricao}{l.tipo === 'receita' && <Badge tom="ok">Receita</Badge>}</td><td>{l.categoria}</td><td className="num"><b>{moeda(l.valor)}</b></td><td><div className="acoes-linha">{l.pagoEm ? <button className="btn btn-sm btn-fantasma" onClick={() => gravar({ colecao: 'lancamentos', dados: { ...l, pagoEm: undefined } })}>Desfazer</button> : <button className="btn btn-sm btn-sucesso" onClick={() => { gravar({ colecao: 'lancamentos', dados: { ...l, pagoEm: hoje } }); toast(l.tipo === 'receita' ? 'Recebida' : 'Conta paga'); }}>{l.tipo === 'receita' ? 'Recebida' : 'Paga'}</button>}<button className="btn-icone" aria-label="Editar" onClick={() => setF(l)}><Pencil size={15} /></button><button className="btn-icone perigo" aria-label="Excluir" onClick={async () => (await confirmar({ titulo: `Excluir ${l.descricao}?`, botao: 'Excluir', perigo: true })) && gravar({ colecao: 'lancamentos', dados: l, excluir: true })}><Trash2 size={15} /></button></div></td></tr>)}
      </tbody></table></div>}
      {mais}
      <Modal aberto={!!f} onFechar={() => setF(null)} titulo={f?.id ? 'Editar lançamento' : 'Novo lançamento'} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setF(null)}>Cancelar</button><button id="btn-lancar" className="btn btn-primario" onClick={salvar}>Salvar</button></>}>
        {f && <div className="grade-form g2">
          <Campo rotulo="Tipo" span={2}><Chips<Lancamento['tipo']> permitirLimpar={false} valor={f.tipo} onChange={(v) => v && set({ tipo: v })} opcoes={[{ v: 'despesa', r: 'Conta a pagar' }, { v: 'receita', r: 'Outra receita' }]} /></Campo>
          <Campo rotulo="Descrição *" span={2}><input id="lan-desc" value={f.descricao} onChange={(e) => set({ descricao: e.target.value })} /></Campo>
          <Campo rotulo="Valor *"><Num id="lan-valor" casas={2} valor={f.valor} onChange={(valor) => set({ valor })} /></Campo>
          <Campo rotulo="Vencimento"><input type="date" value={f.vencimento} onChange={(e) => e.target.value && set({ vencimento: e.target.value })} /></Campo>
          <Campo rotulo="Categoria"><select value={f.categoria} onChange={(e) => set({ categoria: e.target.value })}>{[...new Set([...g.categoriasDespesa, f.categoria!])].map((c) => <option key={c}>{c}</option>)}</select></Campo>
          <Campo rotulo="Pago em" dica="Vazio se ainda não foi pago"><input type="date" value={f.pagoEm ?? ''} onChange={(e) => set({ pagoEm: e.target.value || undefined })} /></Campo>
          <Campo rotulo="Forma"><select value={f.forma ?? ''} onChange={(e) => set({ forma: (e.target.value || undefined) as FormaPagamento })}><option value="">—</option>{opcoes(FORMAS).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select></Campo>
          {!f.id && <Campo rotulo="Repetir por quantos meses"><Num valor={f.repetir ?? 1} onChange={(repetir) => set({ repetir })} /></Campo>}
        </div>}
      </Modal>
    </div>
  );
}

function Fluxo({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const lancamentos = useLista('lancamentos');
  const l = useMemo(() => fluxoCaixa(vendas, lancamentos, p.de, p.ate), [vendas, lancamentos, p]);
  const entrou = soma(l.map((x) => x.entrou));
  const saiu = soma(l.map((x) => x.saiu));
  let ac = 0;
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Entrou" valor={moeda(entrou)} icone={<ArrowUpCircle size={20} />} tom="ok" /><Stat rotulo="Saiu" valor={moeda(saiu)} icone={<ArrowDownCircle size={20} />} tom="alerta" /><Stat rotulo="Saldo do período" valor={moeda(r2(entrou - saiu))} icone={<TrendingUp size={20} />} tom={entrou < saiu ? 'perigo' : 'info'} /></div>
      <small className="muted">Só o que foi de fato recebido (já sem as taxas) e pago.</small>
      {!l.length ? <Vazio titulo="Sem movimento no período" /> : <div className="cartao tabela-wrap"><table className="tabela tabela-compacta"><thead><tr><th>Dia</th><th className="num">Entrou</th><th className="num">Saiu</th><th className="num">Acumulado</th></tr></thead><tbody>{l.map((x) => { ac = r2(ac + x.entrou - x.saiu); return <tr key={x.data}><td>{fmtDia(x.data)}</td><td className="num">{moeda(x.entrou)}</td><td className="num">{x.saiu ? `− ${moeda(x.saiu)}` : '—'}</td><td className={`num ${ac < 0 ? 'txt-perigo' : ''}`}><b>{moeda(ac)}</b></td></tr>; })}</tbody></table></div>}
    </div>
  );
}

function Comissoes({ p }: { p: Intervalo }) {
  const { db } = useStore();
  const { gravar } = useDados();
  const toast = useToast();
  const vendas = useLista('vendas');
  const regras = useLista('comissoes');
  const produtos = useMapa('produtos');
  const pode = usePode();
  const g = useGestao();
  const l = useMemo(() => comissoes(vendas, p.de, p.ate, regras, produtos), [vendas, p, regras, produtos]);
  const temComissao = (i: { produtoId: string; comissaoPct?: number }) => !!i.comissaoPct || g.categoriasComissao.includes('*') || g.categoriasComissao.includes(produtos.get(i.produtoId)?.categoria ?? '');
  const semNome = vendas.filter((v) => v.status === 'finalizada' && !v.assinaturaId && v.quitadaEm && dia(v.quitadaEm) >= p.de && dia(v.quitadaEm) <= p.ate).flatMap((v) => v.itens.filter((i) => !i.profissional && temComissao(i)).map((i) => ({ v, i })));
  const definir = pode.configurar && <> <a href="#/usuarios">Definir as porcentagens de cada funcionário</a>.</>;
  const aviso = <>
    <small className="muted">A comissão conta quando o cliente termina de pagar.{definir}</small>
    {semNome.length > 0 && <details className="alerta-box"><summary>{semNome.length} item(ns) vendidos sem dizer quem fez: não geram comissão</summary><ul className="lista-cobertura">{semNome.slice(0, 30).map(({ v, i }) => <li key={i.id}><a href={`#/venda/${v.id}`}>Ticket nº {v.numero}</a>: {i.nome}</li>)}</ul></details>}
  </>;
  if (!l.length) return <div className="aba-conteudo">{aviso}<Vazio titulo="Nenhuma comissão no período" texto="Defina a % no cadastro do funcionário ou do serviço e escolha “Feito por” no ticket." /></div>;
  return (
    <div className="aba-conteudo">{aviso}{l.map((c) => (
      <details key={c.profissional} className="cartao"><summary className="linha-inline"><b className="flex1">{c.profissional}</b><span className="muted">sobre {moeda(c.base)}</span><b>{moeda(c.comissao)}</b></summary>
        <div className="acoes mt">
          <button className="btn btn-sm btn-secundario" onClick={() => imprimirDocumento(`Comissão — ${c.profissional}`, `<h2>Comissões de ${textoParaHtml(c.profissional)}</h2><p>Período: ${fmtDia(p.de)} a ${fmtDia(p.ate)}</p><table><tr><th>Venda</th><th>Data</th><th>Item</th><th>Base</th><th>%</th><th>Comissão</th></tr>${c.itens.map((i) => `<tr><td>${i.venda.numero}</td><td>${fmtDia(i.venda.quitadaEm)}</td><td>${textoParaHtml(i.item.nome)}</td><td>${moeda(i.base)}</td><td>${i.pct}%</td><td>${moeda(i.comissao)}</td></tr>`).join('')}<tr><th colspan="5">Total</th><th>${moeda(c.comissao)}</th></tr></table>`, db.config)}><Printer size={14} /> Imprimir</button>
          <button className="btn btn-sm btn-secundario" onClick={() => { gravar({ colecao: 'lancamentos', dados: { id: `com-${p.de}-${p.ate}-${c.profissional}`, tipo: 'despesa', descricao: `Comissão ${c.profissional} (${fmtDia(p.de)} a ${fmtDia(p.ate)})`, categoria: 'Comissões', valor: c.comissao, vencimento: dia() } }); toast('Lançado em Contas a pagar'); }}>Lançar em contas a pagar</button>
        </div>
        <table className="tabela tabela-compacta mt"><tbody>{c.itens.map((i) => <tr key={i.item.id}><td><a href={`#/venda/${i.venda.id}`}>nº {i.venda.numero}</a></td><td>{fmtDia(i.venda.quitadaEm)}</td><td>{i.item.nome}</td><td className="num">{moeda(i.base)}</td><td className="num">{i.pct}%</td><td className="num">{moeda(i.comissao)}</td></tr>)}</tbody></table>
      </details>))}</div>
  );
}

const TabelaVazia = ({ texto }: { texto: string }) => <p className="aviso-vazio">{texto}</p>;

function TicketMedio({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const [por, setPor] = useState<'mes' | 'dia'>('dia');
  const l = useMemo(() => ticketMedio(vendas, p.de, p.ate, por), [vendas, p, por]);
  const [n, total] = [l.reduce((s, x) => s + x.tickets, 0), soma(l.map((x) => x.total))];
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Ticket médio" valor={moeda(n ? r2(total / n) : 0)} icone={<TrendingUp size={20} />} tom="info" /><Stat rotulo="Tickets fechados" valor={n} icone={<TrendingUp size={20} />} /><Stat rotulo="Vendido" valor={moeda(total)} icone={<ArrowUpCircle size={20} />} tom="ok" /></div>
      <Chips<'mes' | 'dia'> permitirLimpar={false} valor={por} onChange={(v) => v && setPor(v)} opcoes={[{ v: 'dia', r: 'Por dia' }, { v: 'mes', r: 'Por mês' }]} />
      {l.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>{por === 'mes' ? 'Mês' : 'Dia'}</th><th className="num">Tickets</th><th className="num">Vendido</th><th className="num">Ticket médio</th></tr></thead><tbody>{l.map((x) => <tr key={x.quando}><td>{por === 'mes' ? `${MESES[+x.quando.slice(5) - 1]}/${x.quando.slice(0, 4)}` : fmtDia(x.quando)}</td><td className="num">{x.tickets}</td><td className="num">{moeda(x.total)}</td><td className="num"><b>{moeda(x.medio)}</b></td></tr>)}</tbody></table></div> : <TabelaVazia texto="Nenhum ticket fechado no período" />}
    </div>
  );
}

function Pagamentos({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const lancamentos = useLista('lancamentos');
  const [so, setSo] = useState<'recebido' | 'pago'>();
  const todos = useMemo(() => [
    ...pagamentosDe(vendas).filter((x) => x.pagamento.recebido && x.pagamento.recebidoEm).map(({ venda: v, pagamento: g }) => ({ id: g.id, data: dia(g.recebidoEm), tipo: 'recebido' as const, quem: v.clienteNome, oque: `Ticket nº ${v.numero ?? '…'}`, link: `#/venda/${v.id}`, forma: FORMAS[g.forma], valor: g.valor })),
    ...lancamentos.filter((l) => l.pagoEm).map((l) => ({ id: l.id, data: dia(l.pagoEm), tipo: l.tipo === 'receita' ? 'recebido' as const : 'pago' as const, quem: l.descricao, oque: l.categoria, link: '', forma: l.forma ? FORMAS[l.forma] : '—', valor: l.valor })),
  ].filter((x) => x.data >= p.de && x.data <= p.ate).sort((a, b) => b.data.localeCompare(a.data)), [vendas, lancamentos, p]);
  const lista = todos.filter((x) => !so || x.tipo === so);
  const { visiveis, mais } = useLimite(lista);
  const tot = (t: 'recebido' | 'pago') => moeda(soma(todos.filter((x) => x.tipo === t).map((x) => x.valor)));
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Recebidos" valor={tot('recebido')} icone={<ArrowUpCircle size={20} />} tom="ok" /><Stat rotulo="Pagos" valor={tot('pago')} icone={<ArrowDownCircle size={20} />} tom="perigo" /></div>
      <div className="secao-cab"><Chips valor={so} onChange={setSo} opcoes={[{ v: 'recebido', r: 'Recebidos' }, { v: 'pago', r: 'Pagos' }]} /><button className="btn btn-secundario" onClick={() => baixarCsv('recebidos-e-pagos.csv', [['Data', 'Tipo', 'De / para', 'Referente a', 'Forma', 'Valor'], ...lista.map((x) => [fmtDia(x.data), x.tipo === 'pago' ? 'Pago' : 'Recebido', x.quem, x.oque, x.forma, x.valor])])}><Download size={16} /> Excel</button></div>
      {lista.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Tipo</th><th>De / para</th><th>Referente a</th><th>Forma</th><th className="num">Valor</th></tr></thead><tbody>{visiveis.map((x) => <tr key={x.id}><td>{fmtDia(x.data)}</td><td><b className={x.tipo === 'pago' ? 'txt-perigo' : 'txt-ok'}>{x.tipo === 'pago' ? 'Pago' : 'Recebido'}</b></td><td>{x.quem}</td><td>{x.link ? <a href={x.link}>{x.oque}</a> : x.oque}</td><td>{x.forma}</td><td className="num">{moeda(x.valor)}</td></tr>)}</tbody></table></div> : <TabelaVazia texto="Nada recebido nem pago no período" />}
      {mais}
    </div>
  );
}

function Grupos({ p }: { p: Intervalo }) {
  const lancamentos = useLista('lancamentos');
  const l = useMemo(() => [...agrupar(lancamentos.filter((x) => x.tipo === 'despesa' && x.vencimento >= p.de && x.vencimento <= p.ate), (x) => x.categoria)].map(([nome, xs]) => ({ nome, n: xs.length, pago: soma(xs.filter((x) => x.pagoEm).map((x) => x.valor)), aberto: soma(xs.filter((x) => !x.pagoEm).map((x) => x.valor)) })).sort((a, b) => b.pago + b.aberto - a.pago - a.aberto), [lancamentos, p]);
  if (!l.length) return <TabelaVazia texto="Nenhuma conta com vencimento no período" />;
  return <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Grupo de contas</th><th className="num">Contas</th><th className="num">Pago</th><th className="num">Em aberto</th><th className="num">Total</th></tr></thead><tbody>{l.map((x) => <tr key={x.nome}><td>{x.nome}</td><td className="num">{x.n}</td><td className="num">{moeda(x.pago)}</td><td className="num">{moeda(x.aberto)}</td><td className="num"><b>{moeda(r2(x.pago + x.aberto))}</b></td></tr>)}</tbody></table></div>;
}

function QuemMaisGastou({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const l = useMemo(() => clientesQueMaisGastaram(vendas, p.de, p.ate), [vendas, p]);
  const { visiveis, mais } = useLimite(l, 50);
  if (!l.length) return <TabelaVazia texto="Nenhum cliente com compra no período" />;
  return <div className="aba-conteudo"><div className="tabela-wrap"><table className="tabela"><thead><tr><th>Cliente</th><th className="num">Tickets</th><th className="num">Total</th></tr></thead><tbody>{visiveis.map((x) => <tr key={x.clienteId}><td><a href={`#/cliente/${x.clienteId}`}>{x.nome}</a></td><td className="num">{x.tickets}</td><td className="num"><b>{moeda(x.total)}</b></td></tr>)}</tbody></table></div>{mais}</div>;
}

function Itens({ p, ver }: { p: Intervalo; ver?: string }) {
  const vendas = useLista('vendas');
  const produtos = useMapa('produtos');
  const [grupo, setGrupo] = useState<GrupoItem | undefined>(ver && ver in GRUPOS_ITEM ? (ver as GrupoItem) : undefined);
  const l = useMemo(() => rankingItens(vendas, p.de, p.ate).filter((x) => !grupo || grupoItem(produtos.get(x.produtoId) ?? { tipo: x.tipo as 'produto' | 'servico', categoria: x.nome }) === grupo), [vendas, p, grupo, produtos]);
  const filtro = <Chips<GrupoItem> valor={grupo} onChange={setGrupo} opcoes={opcoes(GRUPOS_ITEM)} />;
  const { visiveis, mais } = useLimite(l);
  if (!l.length) return <div className="aba-conteudo">{filtro}<TabelaVazia texto="Nenhuma venda no período" /></div>;
  return (
    <div className="aba-conteudo">
      {filtro}
      <p className="sem-margem">Total: <b>{moeda(soma(l.map((x) => x.total)))}</b></p>
      <div className="secao-cab"><small className="muted">Classe A: itens que somam 80% do faturamento. B: até 95%. C: o resto.</small><button className="btn btn-secundario" onClick={() => baixarCsv('mais-vendidos.csv', [['Item', 'Tipo', 'Quantidade', 'Faturamento', 'Lucro bruto', 'Classe'], ...l.map((x) => [x.nome, x.tipo, x.qtd, x.total, x.lucro, x.classe])])}><Download size={16} /> Excel</button></div>
      <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Faturou</th><th className="num">Lucro bruto</th><th>Classe</th></tr></thead><tbody>{visiveis.map((x) => <tr key={x.produtoId}><td>{x.nome}</td><td className="num">{x.qtd.toLocaleString('pt-BR')}</td><td className="num"><b>{moeda(x.total)}</b></td><td className={`num ${x.lucro < 0 ? 'txt-perigo' : ''}`}>{moeda(x.lucro)}</td><td><Badge tom={x.classe === 'A' ? 'ok' : x.classe === 'B' ? 'info' : 'neutro'}>{x.classe}</Badge></td></tr>)}</tbody></table></div>
      {mais}
    </div>
  );
}
