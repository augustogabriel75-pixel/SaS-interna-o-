import { useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Download, Pencil, Plus, Printer, Trash2, TrendingUp } from 'lucide-react';
import { useStore } from '../../store';
import { Abas, Badge, Campo, Chips, Modal, Stat, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { preencher } from '../config';
import { useDados, useGestao, useLista } from '../dados';
import { baixarCsv, Barras, BotaoZap, Cabecalho, FORMAS, mesAtual, Num, opcoes, Periodo, useLimite, type Intervalo } from '../comum';
import { comissoes, contasReceber, demonstrativo, dia, fluxoCaixa, fmtDia, moeda, novoId, pagamentosDe, r2, rankingItens, soma, somaMeses, taxaDe } from '../regras';
import type { FormaPagamento, Lancamento } from '../tipos';
import { ReceberModal } from './Vendas';

type Aba = 'resumo' | 'receber' | 'pagar' | 'fluxo' | 'comissoes' | 'itens';
const ABAS: { id: Aba; rotulo: string }[] = [{ id: 'resumo', rotulo: 'Resultado' }, { id: 'receber', rotulo: 'A receber' }, { id: 'pagar', rotulo: 'A pagar' }, { id: 'fluxo', rotulo: 'Fluxo de caixa' }, { id: 'comissoes', rotulo: 'Comissões' }, { id: 'itens', rotulo: 'Mais vendidos' }];

export default function Financeiro({ aba }: { aba?: string }) {
  const ativa = ABAS.find((a) => a.id === aba)?.id ?? 'resumo';
  const [periodo, setPeriodo] = useState(mesAtual());
  return (
    <div className="pagina">
      <Cabecalho titulo="Financeiro" />
      <Abas<Aba> abas={ABAS} ativa={ativa} onChange={(a) => ir(`/financeiro/${a}`)} />
      {ativa !== 'receber' && ativa !== 'pagar' && <div className="cartao"><Periodo valor={periodo} onChange={setPeriodo} /></div>}
      {ativa === 'resumo' && <Resumo p={periodo} />}
      {ativa === 'receber' && <Receber />}
      {ativa === 'pagar' && <Pagar />}
      {ativa === 'fluxo' && <Fluxo p={periodo} />}
      {ativa === 'comissoes' && <Comissoes p={periodo} />}
      {ativa === 'itens' && <Itens p={periodo} />}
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

export function Receber() {
  const vendas = useLista('vendas');
  const clientes = useLista('clientes');
  const g = useGestao();
  const { db } = useStore();
  const [so, setSo] = useState<'vencidas' | 'avencer'>();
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
  const l = useMemo(() => comissoes(vendas, p.de, p.ate), [vendas, p]);
  if (!l.length) return <Vazio titulo="Nenhuma comissão no período" texto="Defina a % de comissão no cadastro do serviço ou produto e informe o profissional na venda. A comissão conta quando a venda é quitada." />;
  return (
    <div className="aba-conteudo">{l.map((c) => (
      <details key={c.profissional} className="cartao"><summary className="linha-inline"><b className="flex1">{c.profissional}</b><span className="muted">sobre {moeda(c.base)}</span><b>{moeda(c.comissao)}</b></summary>
        <div className="acoes mt">
          <button className="btn btn-sm btn-secundario" onClick={() => imprimirDocumento(`Comissão — ${c.profissional}`, `<h2>Comissões de ${textoParaHtml(c.profissional)}</h2><p>Período: ${fmtDia(p.de)} a ${fmtDia(p.ate)}</p><table><tr><th>Venda</th><th>Data</th><th>Item</th><th>Base</th><th>%</th><th>Comissão</th></tr>${c.itens.map((i) => `<tr><td>${i.venda.numero}</td><td>${fmtDia(i.venda.quitadaEm)}</td><td>${textoParaHtml(i.item.nome)}</td><td>${moeda(i.base)}</td><td>${i.item.comissaoPct}%</td><td>${moeda(i.comissao)}</td></tr>`).join('')}<tr><th colspan="5">Total</th><th>${moeda(c.comissao)}</th></tr></table>`, db.config)}><Printer size={14} /> Imprimir</button>
          <button className="btn btn-sm btn-secundario" onClick={() => { gravar({ colecao: 'lancamentos', dados: { id: `com-${p.de}-${p.ate}-${c.profissional}`, tipo: 'despesa', descricao: `Comissão ${c.profissional} (${fmtDia(p.de)} a ${fmtDia(p.ate)})`, categoria: 'Comissões', valor: c.comissao, vencimento: dia() } }); toast('Lançado em Contas a pagar'); }}>Lançar em contas a pagar</button>
        </div>
        <table className="tabela tabela-compacta mt"><tbody>{c.itens.map((i) => <tr key={i.item.id}><td><a href={`#/venda/${i.venda.id}`}>nº {i.venda.numero}</a></td><td>{fmtDia(i.venda.quitadaEm)}</td><td>{i.item.nome}</td><td className="num">{moeda(i.base)}</td><td className="num">{i.item.comissaoPct}%</td><td className="num">{moeda(i.comissao)}</td></tr>)}</tbody></table>
      </details>))}</div>
  );
}

function Itens({ p }: { p: Intervalo }) {
  const vendas = useLista('vendas');
  const l = useMemo(() => rankingItens(vendas, p.de, p.ate), [vendas, p]);
  const { visiveis, mais } = useLimite(l);
  if (!l.length) return <Vazio titulo="Nenhuma venda no período" />;
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><small className="muted">Classe A: itens que somam 80% do faturamento. B: até 95%. C: o resto.</small><button className="btn btn-secundario" onClick={() => baixarCsv('mais-vendidos.csv', [['Item', 'Tipo', 'Quantidade', 'Faturamento', 'Lucro bruto', 'Classe'], ...l.map((x) => [x.nome, x.tipo, x.qtd, x.total, x.lucro, x.classe])])}><Download size={16} /> Excel</button></div>
      <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Item</th><th className="num">Qtd</th><th className="num">Faturou</th><th className="num">Lucro bruto</th><th>Classe</th></tr></thead><tbody>{visiveis.map((x) => <tr key={x.produtoId}><td>{x.nome}</td><td className="num">{x.qtd.toLocaleString('pt-BR')}</td><td className="num"><b>{moeda(x.total)}</b></td><td className={`num ${x.lucro < 0 ? 'txt-perigo' : ''}`}>{moeda(x.lucro)}</td><td><Badge tom={x.classe === 'A' ? 'ok' : x.classe === 'B' ? 'info' : 'neutro'}>{x.classe}</Badge></td></tr>)}</tbody></table></div>
      {mais}
    </div>
  );
}
