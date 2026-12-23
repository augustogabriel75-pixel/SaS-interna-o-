import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownUp, Download, FileUp, Package, PackagePlus, Pencil, Plus, ShoppingBag, Trash2, Truck, CalendarClock, History, X } from 'lucide-react';
import { usePode } from '../../auth';
import { Abas, Badge, Campo, Chips, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { normalizar } from '../../data/diagnosticos';
import { fmtDataHora } from '../../utils/format';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { baixarCsv, BuscaProduto, Cabecalho, CampoBusca, Num, opcoes, TIPOS_RETORNO, useLimite, useUsuario } from '../comum';
import { lerNFe } from '../nfe';
import { dia, fmtDia, grupoItem, type GrupoItem, lotesVencendo, moeda, novoId, r2, r3, registrarCompra, retirarDosLotes, saldos, saldosPorLote, soma, somaMeses, sugestaoCompra } from '../regras';
import type { Compra, Fornecedor, Operacao, Produto, TipoMovimento, TipoRetorno } from '../tipos';

type Aba = 'itens' | 'comprar' | 'validade' | 'movimentos' | 'compras' | 'fornecedores';
const TIPOS_MOV: Record<TipoMovimento, string> = { entrada: 'Entrada', venda: 'Venda', estorno: 'Venda cancelada', ajuste: 'Contagem', uso_interno: 'Uso interno', perda: 'Perda / vencido' };

export default function Estoque({ aba, cadastrar, ver }: { aba?: string; cadastrar?: boolean; ver?: string }) {
  const pode = usePode();
  const g = useGestao();
  const produtos = useLista('produtos');
  const movimentos = useLista('movimentos');
  const hoje = dia();
  const vencendo = useMemo(() => lotesVencendo(movimentos, hoje, g.diasAvisoValidade), [movimentos, hoje, g.diasAvisoValidade]);
  const comprar = useMemo(() => sugestaoCompra(produtos, movimentos, hoje), [produtos, movimentos, hoje]);
  const abas = ([
    { id: 'itens', rotulo: 'Produtos e serviços', icone: <Package size={16} /> },
    { id: 'comprar', rotulo: 'O que comprar', icone: <ShoppingBag size={16} />, contador: comprar.length },
    { id: 'validade', rotulo: 'Validade', icone: <CalendarClock size={16} />, contador: vencendo.length },
    { id: 'movimentos', rotulo: 'Movimentações', icone: <History size={16} /> },
    { id: 'compras', rotulo: 'Compras', icone: <PackagePlus size={16} /> },
    { id: 'fornecedores', rotulo: 'Fornecedores', icone: <Truck size={16} /> },
  ] as { id: Aba; rotulo: string; icone: ReactNode; contador?: number }[]).filter((a) => pode.estoque || ['itens', 'validade', 'movimentos'].includes(a.id));
  const ativa = abas.find((a) => a.id === aba)?.id ?? 'itens';
  return (
    <div className="pagina">
      <Cabecalho titulo="Estoque">
        {pode.estoque && <button className="btn btn-secundario" onClick={() => ir('/compra/nova')}><FileUp size={16} /> Entrada de mercadoria</button>}
      </Cabecalho>
      <Abas<Aba> abas={abas} ativa={ativa} onChange={(a) => ir(`/estoque/${a}`)} />
      {ativa === 'itens' && <Itens cadastrar={cadastrar && pode.estoque} ver={ver} />}
      {ativa === 'comprar' && <Comprar lista={comprar} />}
      {ativa === 'validade' && <Validade lista={vencendo} dias={g.diasAvisoValidade} />}
      {ativa === 'movimentos' && <Movimentos />}
      {ativa === 'compras' && <Compras />}
      {ativa === 'fornecedores' && <Fornecedores />}
    </div>
  );
}

type FiltroItens = GrupoItem | 'baixo' | 'recorrente' | 'inativo';
const FILTROS_ITENS: Record<FiltroItens, string> = { produto: 'Produtos', clinica: 'Serviços clínica', petshop: 'Serviços pet shop', baixo: 'Estoque baixo', recorrente: 'Com aviso de retorno', inativo: 'Inativos' };

function Itens({ cadastrar, ver }: { cadastrar?: boolean; ver?: string }) {
  const pode = usePode();
  const produtos = useLista('produtos');
  const movimentos = useLista('movimentos');
  const sal = useMemo(() => saldos(movimentos), [movimentos]);
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<FiltroItens | undefined>(ver && ver in FILTROS_ITENS ? (ver as FiltroItens) : undefined);
  const [form, setForm] = useState<Partial<Produto> | null>(cadastrar ? {} : null);
  const [mov, setMov] = useState<Produto | null>(null);
  const lista = useMemo(() => {
    const t = normalizar(q).split(/\s+/).filter(Boolean);
    return produtos.filter((p) => (filtro === 'inativo' ? !p.ativo : p.ativo) && t.every((x) => normalizar(`${p.nome} ${p.categoria} ${p.codigo ?? ''} ${p.codigoBarras ?? ''}`).includes(x)))
      .filter((p) => !filtro || filtro === 'inativo' || (filtro === 'baixo' ? p.controlaEstoque && (sal.get(p.id) ?? 0) <= p.estoqueMinimo : filtro === 'recorrente' ? !!p.recorrenciaDias : grupoItem(p) === filtro))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [produtos, q, filtro, sal]);
  const { visiveis, mais } = useLimite(lista);
  const valor = soma(produtos.filter((p) => p.controlaEstoque).map((p) => Math.max(0, sal.get(p.id) ?? 0) * p.custo));
  return (
    <div className="aba-conteudo">
      <div className="filtros cartao">
        <CampoBusca valor={q} onChange={setQ} placeholder="Nome, categoria ou código de barras" />
        <Chips valor={filtro} onChange={setFiltro} opcoes={opcoes(FILTROS_ITENS)} />
        <button className="btn btn-secundario" onClick={() => baixarCsv('estoque.csv', [['Nome', 'Tipo', 'Categoria', 'Código de barras', 'NCM', 'Custo', 'Preço', 'Saldo', 'Mínimo'], ...lista.map((p) => [p.nome, p.tipo === 'produto' ? 'Produto' : 'Serviço', p.categoria, p.codigoBarras, p.fiscal.ncm, p.custo, p.preco, p.controlaEstoque ? sal.get(p.id) ?? 0 : undefined, p.controlaEstoque ? p.estoqueMinimo : undefined])])}><Download size={16} /> Excel</button>
        {pode.estoque && <button className="btn btn-primario" onClick={() => setForm({})}><Plus size={16} /> Novo item</button>}
      </div>
      {pode.financeiro && <small className="muted">Mercadoria em estoque a preço de custo: <b>{moeda(valor)}</b></small>}
      {!lista.length ? <Vazio icone={<Package size={34} />} titulo={produtos.length ? 'Nada encontrado' : 'Nenhum produto ou serviço cadastrado'} texto={produtos.length ? undefined : 'Cadastre, importe a planilha do sistema antigo ou dê entrada pelo XML da nota do fornecedor.'} /> : (
        <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Item</th><th>Aviso de retorno</th>{pode.financeiro && <th className="num">Custo</th>}<th className="num">Preço</th><th className="num">Estoque</th><th /></tr></thead><tbody>
          {visiveis.map((p) => { const s = sal.get(p.id) ?? 0; return (
            <tr key={p.id}>
              <td><strong>{p.nome}</strong><small className="bloco muted">{p.categoria}{p.tipo === 'servico' ? ' • serviço' : ''}{p.tipo === 'produto' && !p.fiscal.ncm && <span className="txt-alerta"> • sem NCM</span>}</small></td>
              <td>{p.recorrenciaDias ? `${p.recorrenciaDias} dias` : '—'}</td>{pode.financeiro && <td className="num">{moeda(p.custo)}</td>}<td className="num"><b>{moeda(p.preco)}</b></td>
              <td className="num">{p.controlaEstoque ? <Badge tom={s <= 0 ? 'perigo' : s <= p.estoqueMinimo ? 'alerta' : 'ok'}>{s.toLocaleString('pt-BR')} {p.unidade}</Badge> : '—'}</td>
              <td><div className="acoes-linha">{p.controlaEstoque && <button className="btn-icone" title="Movimentar estoque" aria-label={`Movimentar ${p.nome}`} onClick={() => setMov(p)}><ArrowDownUp size={16} /></button>}{pode.estoque && <button className="btn-icone" title="Editar" aria-label={`Editar ${p.nome}`} onClick={() => setForm(p)}><Pencil size={16} /></button>}</div></td>
            </tr>); })}
        </tbody></table></div>
      )}
      {mais}
      {form && <ProdutoForm inicial={form} onFechar={() => setForm(null)} />}
      {mov && <Movimentar produto={mov} onFechar={() => setMov(null)} />}
    </div>
  );
}

export function ProdutoForm({ inicial, onFechar, onSalvo, semSaldo }: { inicial: Partial<Produto>; semSaldo?: boolean; onFechar: () => void; onSalvo?: (p: Produto) => void }) {
  const { gravar } = useDados();
  const g = useGestao();
  const eu = useUsuario();
  const pode = usePode();
  const toast = useToast();
  const confirmar = useConfirmar();
  const todos = useLista('produtos');
  const usado = useLista('vendas').some((v) => v.itens.some((i) => i.produtoId === inicial.id));
  const temMov = useLista('movimentos').some((m) => m.produtoId === inicial.id);
  const [f, setF] = useState<Partial<Produto>>(() => ({ tipo: 'produto', nome: '', categoria: 'Medicamentos', unidade: 'UN', custo: 0, preco: 0, controlaEstoque: true, estoqueMinimo: 0, ativo: true, ...inicial, fiscal: inicial.fiscal ?? {} }));
  const [ini, setIni] = useState({ qtd: 0, lote: '', validade: '' });
  const set = (x: Partial<Produto>) => setF((a) => ({ ...a, ...x }));
  const fis = (x: Partial<Produto['fiscal']>) => setF((a) => ({ ...a, fiscal: { ...a.fiscal, ...x } }));
  const servico = f.tipo === 'servico';
  const margem = f.preco && f.custo ? ((f.preco - f.custo) / f.custo) * 100 : 0;
  const salvar = () => {
    const nome = f.nome!.trim();
    if (!nome) return toast('Informe o nome', 'erro');
    if (f.codigoBarras && todos.some((p) => p.id !== f.id && p.codigoBarras === f.codigoBarras)) return toast('Já existe um item com este código de barras', 'erro');
    if (!servico && f.fiscal?.ncm && f.fiscal.ncm.replace(/\D/g, '').length !== 8) return toast('O NCM tem 8 números', 'erro');
    if (servico && f.fiscal?.codigoServico && f.fiscal.codigoServico.replace(/\D/g, '').length !== 6) return toast('O código do serviço tem 6 números', 'erro');
    const fiscal = Object.fromEntries(Object.entries(f.fiscal ?? {}).map(([k, v]) => [k, v?.replace(/\D/g, '')]).filter(([, v]) => v));
    const p: Produto = { ...(f as Produto), id: f.id ?? novoId(), nome, fiscal, controlaEstoque: servico ? false : !!f.controlaEstoque, codigo: f.codigo?.trim() || undefined, codigoBarras: f.codigoBarras?.trim() || undefined, recorrenciaDias: f.recorrenciaDias || undefined, grupoRetorno: f.recorrenciaDias ? f.grupoRetorno?.trim() || undefined : undefined, tipoRetorno: f.recorrenciaDias ? f.tipoRetorno ?? 'outro' : undefined, sessoesPacote: f.sessoesPacote || undefined, comissaoPct: f.comissaoPct || undefined, criadoEm: f.criadoEm ?? new Date().toISOString() };
    const ops: Operacao[] = [{ colecao: 'produtos', dados: p }];
    if (!f.id && p.controlaEstoque && ini.qtd > 0) ops.push({ colecao: 'movimentos', dados: { id: novoId(), produtoId: p.id, tipo: 'entrada', data: new Date().toISOString(), qtd: ini.qtd, custoUnit: p.custo, lote: ini.lote.trim() || undefined, validade: ini.validade || undefined, por: eu, obs: 'Saldo inicial' } });
    gravar(ops);
    toast('Item salvo');
    onSalvo?.(p);
    onFechar();
  };
  const remover = async () => {
    if (usado || temMov) { gravar({ colecao: 'produtos', dados: { ...(f as Produto), ativo: !f.ativo } }); toast(f.ativo ? 'Item desativado: sai das buscas e mantém o histórico' : 'Item reativado'); return onFechar(); }
    if (!(await confirmar({ titulo: `Excluir ${f.nome}?`, botao: 'Excluir', perigo: true }))) return;
    gravar({ colecao: 'produtos', dados: f as Produto, excluir: true });
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Editar item' : 'Novo item'} rodape={<>{f.id && (pode.excluir || usado || temMov) && <button className="btn btn-fantasma" onClick={remover}>{!f.ativo ? 'Reativar' : usado || temMov ? 'Desativar' : 'Excluir'}</button>}<span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-salvar-produto" className="btn btn-primario" onClick={salvar}>Salvar</button></>}>
      <div className="grade-form g4">
        <Campo rotulo="Tipo" span={4}><Chips<Produto['tipo']> permitirLimpar={false} valor={f.tipo} onChange={(v) => v && set({ tipo: v, categoria: v === 'servico' ? 'Consultas' : 'Medicamentos', unidade: 'UN' })} opcoes={[{ v: 'produto', r: 'Produto' }, { v: 'servico', r: 'Serviço' }]} /></Campo>
        <Campo rotulo="Nome *" span={2}><input id="prod-nome" value={f.nome} onChange={(e) => set({ nome: e.target.value })} /></Campo>
        <Campo rotulo="Categoria" span={2}><select value={f.categoria} onChange={(e) => set({ categoria: e.target.value })}>{[...new Set([...g.categoriasProduto, f.categoria!])].map((c) => <option key={c}>{c}</option>)}</select></Campo>
        <Campo rotulo="Custo (R$)"><Num id="prod-custo" casas={2} valor={f.custo} onChange={(n) => set({ custo: n })} /></Campo>
        <Campo rotulo="Preço de venda (R$)" dica={margem ? `${margem.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% sobre o custo` : undefined}><Num id="prod-preco" casas={2} valor={f.preco} onChange={(n) => set({ preco: n })} /></Campo>
        <Campo rotulo="Comissão (%)"><Num valor={f.comissaoPct} onChange={(n) => set({ comissaoPct: n })} /></Campo>
        <Campo rotulo="Unidade"><input value={f.unidade} maxLength={6} onChange={(e) => set({ unidade: e.target.value.toUpperCase() })} /></Campo>
        {!servico && <>
          <Campo rotulo="Código de barras" span={2}><input value={f.codigoBarras ?? ''} onChange={(e) => set({ codigoBarras: e.target.value })} /></Campo>
          <Campo rotulo="Código interno"><input value={f.codigo ?? ''} onChange={(e) => set({ codigo: e.target.value })} /></Campo>
          <Campo rotulo="Estoque mínimo"><Num valor={f.estoqueMinimo} onChange={(n) => set({ estoqueMinimo: n })} /></Campo>
          <label className="check span-4"><input type="checkbox" checked={!!f.controlaEstoque} onChange={(e) => set({ controlaEstoque: e.target.checked })} /> Controlar o estoque deste item</label>
          {!f.id && !semSaldo && f.controlaEstoque && <><Campo rotulo="Quantidade atual"><Num id="prod-saldo" valor={ini.qtd} onChange={(n) => setIni({ ...ini, qtd: n })} /></Campo><Campo rotulo="Lote"><input value={ini.lote} onChange={(e) => setIni({ ...ini, lote: e.target.value })} /></Campo><Campo rotulo="Validade"><input type="date" value={ini.validade} onChange={(e) => setIni({ ...ini, validade: e.target.value })} /></Campo></>}
        </>}
      </div>
      <h3 className="mt">Aviso de retorno</h3>
      <div className="grade-form g4">
        <Campo rotulo="O cliente precisa de novo em (dias)" dica={<span className="chips">{[30, 90, 180, 365].map((n) => <button type="button" key={n} className="link" onClick={() => set({ recorrenciaDias: n })}>{n}</button>)}<button type="button" className="link" onClick={() => set({ recorrenciaDias: 0 })}>não avisar</button></span>} span={2}><Num id="prod-recorrencia" valor={f.recorrenciaDias} onChange={(n) => set({ recorrenciaDias: n })} placeholder="Ex.: 365 para V10, 30 para comprimido mensal" /></Campo>
        {!!f.recorrenciaDias && <><Campo rotulo="Tipo"><select value={f.tipoRetorno ?? 'outro'} onChange={(e) => set({ tipoRetorno: e.target.value as TipoRetorno })}>{opcoes(TIPOS_RETORNO).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select></Campo>
          <Campo rotulo="Grupo" dica="Itens do mesmo grupo se substituem. Ex.: use “Carrapaticida” em todas as marcas"><input list="grupos-retorno" value={f.grupoRetorno ?? ''} placeholder={f.nome} onChange={(e) => set({ grupoRetorno: e.target.value })} /><datalist id="grupos-retorno">{[...new Set(todos.map((p) => p.grupoRetorno).filter(Boolean))].map((x) => <option key={x} value={x} />)}</datalist></Campo></>}
        {servico && <Campo rotulo="Pacote: nº de sessões" dica="Ex.: 4 banhos. Vazio se for avulso"><Num valor={f.sessoesPacote} onChange={(n) => set({ sessoesPacote: n })} /></Campo>}
      </div>
      <details className="mt" open={g.fiscal.ativo && !servico && !f.fiscal?.ncm}><summary><b>Dados para a nota fiscal</b></summary><div className="grade-form g4 mt">
        {servico ? <Campo rotulo="Código do serviço (6 números)" dica={`Vazio usa o padrão ${g.fiscal.codigoServicoPadrao}`} span={2}><input value={f.fiscal?.codigoServico ?? ''} onChange={(e) => fis({ codigoServico: e.target.value })} /></Campo> : <>
          <Campo rotulo="NCM (obrigatório na nota)"><input id="prod-ncm" value={f.fiscal?.ncm ?? ''} onChange={(e) => fis({ ncm: e.target.value })} /></Campo>
          <Campo rotulo="CEST"><input value={f.fiscal?.cest ?? ''} onChange={(e) => fis({ cest: e.target.value })} /></Campo>
          <Campo rotulo="CFOP" dica={`Vazio: ${g.fiscal.cfopPadrao}`}><input value={f.fiscal?.cfop ?? ''} onChange={(e) => fis({ cfop: e.target.value })} /></Campo>
          <Campo rotulo="CSOSN" dica={`Vazio: ${g.fiscal.csosnPadrao}. Com ICMS-ST já pago: 500`}><input value={f.fiscal?.csosn ?? ''} onChange={(e) => fis({ csosn: e.target.value })} /></Campo>
          <Campo rotulo="Origem" dica="0 = nacional"><input value={f.fiscal?.origem ?? ''} maxLength={1} onChange={(e) => fis({ origem: e.target.value })} /></Campo>
        </>}
        <Campo rotulo="CST IBS/CBS"><input value={f.fiscal?.cstIbsCbs ?? ''} onChange={(e) => fis({ cstIbsCbs: e.target.value })} /></Campo>
        <Campo rotulo="Classificação IBS/CBS"><input value={f.fiscal?.classTrib ?? ''} onChange={(e) => fis({ classTrib: e.target.value })} /></Campo>
      </div><small className="muted">Peça estes códigos ao contador ou copie da nota do fornecedor. Na entrada por XML o NCM e o CEST são preenchidos sozinhos.</small></details>
    </Modal>
  );
}

function Movimentar({ produto: p, onFechar }: { produto: Produto; onFechar: () => void }) {
  const { gravar } = useDados();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const movimentos = useLista('movimentos');
  const lotes = useMemo(() => saldosPorLote(movimentos).get(p.id) ?? [], [movimentos, p.id]);
  const saldo = r3(lotes.reduce((s, l) => s + l.qtd, 0));
  const [tipo, setTipo] = useState<'uso_interno' | 'perda' | 'ajuste'>('uso_interno');
  const [lote, setLote] = useState('auto');
  const [qtd, setQtd] = useState<number>();
  const [obs, setObs] = useState('');
  const doLote = lote === 'auto' ? undefined : lotes[+lote];
  const base = doLote ? doLote.qtd : saldo;
  const dif = tipo === 'ajuste' ? r3((qtd ?? base) - base) : -(qtd ?? 0);
  const salvar = () => {
    if (qtd === undefined || qtd < 0 || !dif) return toast(tipo === 'ajuste' ? 'A contagem é igual ao saldo: nada a ajustar' : 'Informe a quantidade', 'erro');
    if (tipo === 'perda' && !obs.trim()) return toast('Informe o motivo da perda', 'erro');
    const partes = doLote ? [{ ...doLote, qtd: dif }] : dif > 0 ? [{ qtd: dif, lote: undefined, validade: undefined }] : retirarDosLotes(lotes.map((l) => ({ ...l })), -dif).map((l) => ({ ...l, qtd: -l.qtd }));
    gravar(partes.map((l): Operacao => ({ colecao: 'movimentos', dados: { id: novoId(), produtoId: p.id, tipo, data: new Date().toISOString(), qtd: l.qtd, custoUnit: p.custo, lote: l.lote, validade: l.validade, por: eu, obs: obs.trim() || undefined } })));
    toast('Estoque atualizado');
    onFechar();
  };
  return (
    <Modal aberto onFechar={onFechar} titulo={p.nome} rodape={<><span className="flex1">Saldo: <b>{saldo.toLocaleString('pt-BR')} {p.unidade}</b>{dif !== 0 && qtd !== undefined && <> → <b>{r3(saldo + dif).toLocaleString('pt-BR')}</b></>}</span><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-movimentar" className="btn btn-primario" onClick={salvar}>Confirmar</button></>}>
      <div className="grade-form g2">
        <Campo rotulo="O que aconteceu?" span={2}><Chips permitirLimpar={false} valor={tipo} onChange={(v) => { if (v) { setTipo(v); setQtd(undefined); } }} opcoes={[{ v: 'uso_interno' as const, r: 'Usado na clínica' }, ...(pode.estoque ? [{ v: 'perda' as const, r: 'Perda / vencido' }, { v: 'ajuste' as const, r: 'Contei o estoque' }] : [])]} /></Campo>
        <Campo rotulo={tipo === 'ajuste' ? 'Quantidade contada' : 'Quantidade que saiu'}><Num id="mov-qtd" valor={qtd} onChange={setQtd} /></Campo>
        <Campo rotulo="Lote"><select value={lote} onChange={(e) => setLote(e.target.value)}><option value="auto">{tipo === 'ajuste' ? 'Total do produto' : 'O que vence primeiro'}</option>{lotes.map((l, i) => <option key={i} value={i}>{l.lote ?? 'Sem lote'} ({l.qtd.toLocaleString('pt-BR')}){l.validade ? ` val. ${fmtDia(l.validade)}` : ''}</option>)}</select></Campo>
        <Campo rotulo={tipo === 'perda' ? 'Motivo *' : 'Observação'} span={2}><input value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
      </div>
      <small className="muted">Para entrada de mercadoria comprada, use “Entrada de mercadoria”.</small>
    </Modal>
  );
}

function Comprar({ lista }: { lista: ReturnType<typeof sugestaoCompra> }) {
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><small className="muted">Calculado pelo consumo dos últimos 90 dias, para cobrir 30 dias mais o estoque mínimo.</small>{lista.length > 0 && <button className="btn btn-secundario" onClick={() => baixarCsv('lista-de-compras.csv', [['Produto', 'Saldo', 'Mínimo', 'Comprar', 'Último custo'], ...lista.map((x) => [x.produto.nome, x.saldo, x.produto.estoqueMinimo, x.comprar, x.produto.custo])])}><Download size={16} /> Lista de compras</button>}</div>
      {!lista.length ? <Vazio icone={<ShoppingBag size={34} />} titulo="Nada para comprar agora" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Produto</th><th className="num">Saldo</th><th className="num">Mínimo</th><th className="num">Dura</th><th className="num">Comprar</th><th className="num">Custo estimado</th></tr></thead><tbody>
        {lista.map((x) => <tr key={x.produto.id}><td><strong>{x.produto.nome}</strong><small className="bloco muted">{x.produto.categoria}</small></td><td className="num"><Badge tom={x.saldo <= 0 ? 'perigo' : 'alerta'}>{x.saldo.toLocaleString('pt-BR')}</Badge></td><td className="num">{x.produto.estoqueMinimo}</td><td className="num">{x.duraDias === undefined ? 'sem saída' : `${x.duraDias} dias`}</td><td className="num"><b>{x.comprar} {x.produto.unidade}</b></td><td className="num">{moeda(x.comprar * x.produto.custo)}</td></tr>)}
        <tr><td colSpan={5}><b>Total estimado</b></td><td className="num"><b>{moeda(soma(lista.map((x) => x.comprar * x.produto.custo)))}</b></td></tr>
      </tbody></table></div>}
    </div>
  );
}

function Validade({ lista, dias }: { lista: ReturnType<typeof lotesVencendo>; dias: number }) {
  const produtos = useMapa('produtos');
  const [mov, setMov] = useState<Produto | null>(null);
  return (
    <div className="aba-conteudo">
      {!lista.length ? <Vazio icone={<CalendarClock size={34} />} titulo={`Nenhum lote vencendo nos próximos ${dias} dias`} texto="Informe lote e validade na entrada para o aviso funcionar." /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Produto</th><th>Lote</th><th>Validade</th><th className="num">Quantidade</th><th /></tr></thead><tbody>
        {lista.map((l) => { const p = produtos.get(l.produtoId); return <tr key={l.produtoId + l.lote}><td><strong>{p?.nome ?? '—'}</strong></td><td>{l.lote ?? '—'}</td><td>{fmtDia(l.validade)} <Badge tom={l.dias < 0 ? 'perigo' : 'alerta'}>{l.dias < 0 ? 'vencido' : `${l.dias} dias`}</Badge></td><td className="num">{l.qtd.toLocaleString('pt-BR')}</td><td>{p && <button className="btn btn-sm btn-secundario" onClick={() => setMov(p)}>Dar baixa</button>}</td></tr>; })}
      </tbody></table></div>}
      {mov && <Movimentar produto={mov} onFechar={() => setMov(null)} />}
    </div>
  );
}

function Movimentos() {
  const produtos = useMapa('produtos');
  const movimentos = useLista('movimentos');
  const vendas = useMapa('vendas');
  const [q, setQ] = useState('');
  const [tipo, setTipo] = useState<TipoMovimento>();
  const lista = useMemo(() => movimentos.filter((m) => (!tipo || m.tipo === tipo) && (!q || normalizar(produtos.get(m.produtoId)?.nome ?? '').includes(normalizar(q)))).sort((a, b) => b.data.localeCompare(a.data)), [movimentos, tipo, q, produtos]);
  const { visiveis, mais } = useLimite(lista);
  return (
    <div className="aba-conteudo">
      <div className="filtros cartao"><CampoBusca valor={q} onChange={setQ} placeholder="Produto" /><Chips<TipoMovimento> valor={tipo} onChange={setTipo} opcoes={opcoes(TIPOS_MOV)} /></div>
      {!lista.length ? <Vazio icone={<History size={34} />} titulo="Nenhuma movimentação" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Produto</th><th>Motivo</th><th className="num">Qtd</th><th>Lote</th><th>Por</th></tr></thead><tbody>
        {visiveis.map((m) => <tr key={m.id}><td>{fmtDataHora(m.data)}</td><td>{produtos.get(m.produtoId)?.nome ?? '—'}</td><td>{TIPOS_MOV[m.tipo]}{m.vendaId && <> <a href={`#/venda/${m.vendaId}`}>nº {vendas.get(m.vendaId)?.numero}</a></>}{m.obs && <small className="bloco muted">{m.obs}</small>}</td><td className={`num ${m.qtd < 0 ? 'txt-perigo' : ''}`}><b>{m.qtd > 0 ? '+' : ''}{m.qtd.toLocaleString('pt-BR')}</b></td><td>{m.lote ?? '—'}</td><td>{m.por}</td></tr>)}
      </tbody></table></div>}
      {mais}
    </div>
  );
}

function Compras() {
  const compras = [...useLista('compras')].sort((a, b) => b.data.localeCompare(a.data));
  const { visiveis, mais } = useLimite(compras);
  if (!compras.length) return <Vazio icone={<PackagePlus size={34} />} titulo="Nenhuma compra registrada" acao={<button className="btn btn-primario" onClick={() => ir('/compra/nova')}>Dar entrada em mercadoria</button>} />;
  return <div className="aba-conteudo">{visiveis.map((c) => <details key={c.id} className="cartao"><summary><b>{c.fornecedorNome}</b> {c.numeroNota && `• NF ${c.numeroNota}`} • {fmtDia(c.data)} • <b>{moeda(c.total)}</b></summary><ul>{c.itens.map((i, n) => <li key={n}>{i.qtd.toLocaleString('pt-BR')}x {i.nome} a {moeda(i.custoUnit)}{i.lote && ` • lote ${i.lote}`}{i.validade && ` • val. ${fmtDia(i.validade)}`}</li>)}</ul></details>)}{mais}</div>;
}

function Fornecedores() {
  const { gravar } = useDados();
  const pode = usePode();
  const toast = useToast();
  const confirmar = useConfirmar();
  const lista = [...useLista('fornecedores')].sort((a, b) => a.nome.localeCompare(b.nome));
  const [f, setF] = useState<Fornecedor | null>(null);
  const campo = (k: keyof Fornecedor, r: string) => <Campo rotulo={r}><input value={f?.[k] ?? ''} onChange={(e) => setF({ ...f!, [k]: e.target.value })} /></Campo>;
  return (
    <div className="aba-conteudo">
      <div className="acoes"><button className="btn btn-primario" onClick={() => setF({ id: novoId(), nome: '' })}><Plus size={16} /> Novo fornecedor</button></div>
      {!lista.length ? <Vazio icone={<Truck size={34} />} titulo="Nenhum fornecedor" texto="Ao importar o XML de uma nota, o fornecedor é cadastrado sozinho." /> : <div className="cartao lista-simples">{lista.map((x) => <div key={x.id} className="item-simples"><span className="flex1"><b>{x.nome}</b><small className="bloco muted">{[x.cnpj, x.telefone, x.email, x.contato].filter(Boolean).join(' • ')}</small></span><button className="btn-icone" aria-label="Editar" onClick={() => setF(x)}><Pencil size={15} /></button>{pode.financeiro && <button className="btn-icone perigo" aria-label="Excluir" onClick={async () => (await confirmar({ titulo: `Excluir ${x.nome}?`, botao: 'Excluir', perigo: true })) && gravar({ colecao: 'fornecedores', dados: x, excluir: true })}><Trash2 size={15} /></button>}</div>)}</div>}
      <Modal aberto={!!f} onFechar={() => setF(null)} titulo="Fornecedor" rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setF(null)}>Cancelar</button><button className="btn btn-primario" onClick={() => { if (!f!.nome.trim()) return toast('Informe o nome', 'erro'); gravar({ colecao: 'fornecedores', dados: f! }); setF(null); }}>Salvar</button></>}>
        <div className="grade-form g2">{campo('nome', 'Nome *')}{campo('cnpj', 'CNPJ')}{campo('telefone', 'Telefone')}{campo('email', 'E-mail')}{campo('contato', 'Vendedor / contato')}{campo('obs', 'Observações')}</div>
      </Modal>
    </div>
  );
}

// ───────── Entrada de mercadoria (manual ou pelo XML)
interface Linha { id: string; produtoId?: string; nome: string; qtdNota: number; fator: number; custoTotal: number; lote: string; validade: string; xml?: { codigo: string; ean?: string; ncm?: string; cest?: string; unidade: string }; preco?: number }

export function CompraNova() {
  const { gravar } = useDados();
  const pode = usePode();
  const toast = useToast();
  const eu = useUsuario();
  const produtos = useLista('produtos');
  const mapa = useMapa('produtos');
  const fornecedores = useLista('fornecedores');
  const compras = useLista('compras');
  const arquivo = useRef<HTMLInputElement>(null);
  const [cab, setCab] = useState({ fornecedor: '', cnpj: '', numero: '', chave: '', data: dia(), telefone: '' });
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [dups, setDups] = useState<{ vencimento: string; valor: number }[]>([]);
  const [novo, setNovo] = useState<Linha | null>(null);
  const total = soma(linhas.map((l) => l.custoTotal));
  const setL = (id: string, x: Partial<Linha>) => setLinhas((ls) => ls.map((l) => (l.id === id ? { ...l, ...x } : l)));

  const importar = async (f?: File) => {
    if (!f) return;
    try {
      const n = lerNFe(await f.text());
      if (n.chave && compras.some((c) => c.chave === n.chave)) return toast(`A nota ${n.numero} já teve entrada`, 'erro');
      setCab({ fornecedor: n.fornecedor, cnpj: n.cnpj, numero: n.numero, chave: n.chave, data: n.emissao || dia(), telefone: n.telefone ?? '' });
      setDups(n.duplicatas);
      setLinhas(n.itens.flatMap((i): Linha[] => {
        const p = produtos.find((x) => x.codigosFornecedor?.[n.cnpj]?.codigo === i.codigo) ?? (i.ean ? produtos.find((x) => x.codigoBarras === i.ean) : undefined);
        const base = { produtoId: p?.id, nome: i.nome, fator: p?.codigosFornecedor?.[n.cnpj]?.fator ?? 1, xml: { codigo: i.codigo, ean: i.ean, ncm: i.ncm, cest: i.cest, unidade: i.unidade } };
        // a soma dos lotes precisa fechar com a quantidade do item; se não fechar, entra numa linha só
        const lotes = i.lotes.length && Math.abs(i.lotes.reduce((s, l) => s + l.qtd, 0) - i.qtd) < 0.001 ? i.lotes : [{ lote: i.lotes[0]?.lote ?? '', validade: i.lotes[0]?.validade, qtd: i.qtd }];
        let resta = r2(i.custo);
        return lotes.map((l, k) => { const custoTotal = k === lotes.length - 1 ? r2(resta) : r2((i.custo * l.qtd) / i.qtd); resta -= custoTotal; return { ...base, id: novoId(), qtdNota: l.qtd, custoTotal, lote: l.lote, validade: l.validade ?? '' }; });
      }));
      toast(`Nota ${n.numero} lida: confira os itens`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Não foi possível ler o arquivo', 'erro'); } finally { if (arquivo.current) arquivo.current.value = ''; }
  };

  const salvar = () => {
    if (!cab.fornecedor.trim()) return toast('Informe o fornecedor', 'erro');
    if (!linhas.length) return toast('Adicione os itens', 'erro');
    const solta = linhas.find((l) => !l.produtoId);
    if (solta) return toast(`Escolha ou cadastre o produto de “${solta.nome}”`, 'erro');
    if (linhas.some((l) => !(l.qtdNota > 0) || !(l.fator > 0) || l.custoTotal < 0)) return toast('Confira as quantidades e os custos', 'erro');
    const ops: Operacao[] = [];
    const doc = cab.cnpj.replace(/\D/g, '');
    let forn = fornecedores.find((f) => (doc && f.cnpj?.replace(/\D/g, '') === doc) || normalizar(f.nome) === normalizar(cab.fornecedor));
    if (!forn) { forn = { id: novoId(), nome: cab.fornecedor.trim(), cnpj: cab.cnpj || undefined, telefone: cab.telefone || undefined }; ops.push({ colecao: 'fornecedores', dados: forn }); }
    const compra: Compra = { id: novoId(), fornecedorId: forn.id, fornecedorNome: forn.nome, numeroNota: cab.numero || undefined, chave: cab.chave || undefined, data: cab.data, total, por: eu, itens: linhas.map((l) => ({ produtoId: l.produtoId!, nome: mapa.get(l.produtoId!)!.nome, qtd: r3(l.qtdNota * l.fator), custoUnit: r2(l.custoTotal / (l.qtdNota * l.fator)), lote: l.lote.trim() || undefined, validade: l.validade || undefined })) };
    // o administrador lança as contas a pagar; os demais só dão entrada na mercadoria
    const entradas = registrarCompra(compra, mapa, pode.financeiro ? dups.filter((d) => d.valor > 0) : [], new Date().toISOString());
    for (const o of entradas) {
      if (o.colecao !== 'produtos') { ops.push(o); continue; }
      const l = linhas.find((x) => x.produtoId === o.dados.id)!;
      ops.push({ colecao: 'produtos', dados: { ...o.dados, preco: l.preco ?? o.dados.preco, codigoBarras: o.dados.codigoBarras ?? (l.fator === 1 ? l.xml?.ean : undefined), fiscal: { ...o.dados.fiscal, ncm: o.dados.fiscal.ncm ?? l.xml?.ncm, cest: o.dados.fiscal.cest ?? l.xml?.cest }, codigosFornecedor: l.xml && doc ? { ...o.dados.codigosFornecedor, [doc]: { codigo: l.xml.codigo, fator: l.fator } } : o.dados.codigosFornecedor } });
    }
    gravar(ops);
    toast('Entrada registrada: estoque e custos atualizados');
    ir('/estoque/compras');
  };

  return (
    <div className="pagina">
      <Cabecalho titulo="Entrada de mercadoria" sub="Pelo XML da nota do fornecedor ou item por item">
        <button className="btn btn-primario" onClick={() => arquivo.current?.click()}><FileUp size={16} /> Ler XML da nota</button><input ref={arquivo} id="xml-nota" type="file" hidden accept=".xml,text/xml" onChange={(e) => importar(e.target.files?.[0])} />
      </Cabecalho>
      <section className="cartao"><div className="grade-form g4">
        <Campo rotulo="Fornecedor *" span={2}><input id="cp-fornecedor" list="fornecedores" value={cab.fornecedor} onChange={(e) => setCab({ ...cab, fornecedor: e.target.value })} /><datalist id="fornecedores">{fornecedores.map((f) => <option key={f.id} value={f.nome} />)}</datalist></Campo>
        <Campo rotulo="Número da nota"><input value={cab.numero} onChange={(e) => setCab({ ...cab, numero: e.target.value })} /></Campo>
        <Campo rotulo="Data"><input type="date" value={cab.data} onChange={(e) => e.target.value && setCab({ ...cab, data: e.target.value })} /></Campo>
      </div></section>
      <section className="cartao"><h2 className="cartao-titulo">Itens</h2>
        <BuscaProduto tipo="produto" placeholder="Adicionar produto já cadastrado" onEscolher={(p) => setLinhas([...linhas, { id: novoId(), produtoId: p.id, nome: p.nome, qtdNota: 1, fator: 1, custoTotal: p.custo, lote: '', validade: '' }])} />
        <div className="itens-compra">{linhas.map((l) => { const p = mapa.get(l.produtoId ?? ''); const unit = l.qtdNota * l.fator > 0 ? l.custoTotal / (l.qtdNota * l.fator) : 0; return (
          <div key={l.id} className={`item-compra ${p ? '' : 'item-solto'}`}>
            <div className="ic-nome"><strong>{l.nome}</strong>{l.xml && (p ? <small className="bloco muted">Entra em: {p.nome} <button className="link" onClick={() => setL(l.id, { produtoId: undefined })}>trocar</button></small> : <div className="ic-ligar"><BuscaProduto tipo="produto" placeholder="Qual produto do seu estoque é este?" onEscolher={(x) => setLinhas((ls) => ls.map((y) => (y.id === l.id || (l.xml && y.xml?.codigo === l.xml.codigo) ? { ...y, produtoId: x.id } : y)))} /><button className="btn btn-sm btn-secundario" onClick={() => setNovo(l)}><Plus size={14} /> Cadastrar como novo</button></div>)}</div>
            <label><small>Qtd na nota{l.xml ? ` (${l.xml.unidade})` : ''}</small><Num valor={l.qtdNota} onChange={(n) => setL(l.id, { qtdNota: n })} /></label>
            <label title="Ex.: 1 caixa com 12 frascos = 12"><small>Unid. por embalagem</small><Num valor={l.fator} onChange={(n) => setL(l.id, { fator: n })} /></label>
            <label><small>Custo total</small><Num casas={2} valor={l.custoTotal} onChange={(n) => setL(l.id, { custoTotal: n })} /></label>
            <label><small>Lote</small><input value={l.lote} onChange={(e) => setL(l.id, { lote: e.target.value })} /></label>
            <label><small>Validade</small><input type="date" value={l.validade} onChange={(e) => setL(l.id, { validade: e.target.value })} /></label>
            <label><small>Preço de venda</small><Num casas={2} valor={l.preco ?? p?.preco} onChange={(n) => setL(l.id, { preco: n })} /></label>
            <small className="ic-unit">Entram <b>{r3(l.qtdNota * l.fator).toLocaleString('pt-BR')}</b> a {moeda(unit)}{p && unit > 0 && ` • margem ${Math.round((((l.preco ?? p.preco) - unit) / unit) * 100)}%`}</small>
            <button className="btn-icone" aria-label={`Remover ${l.nome}`} onClick={() => setLinhas(linhas.filter((x) => x.id !== l.id))}><X size={16} /></button>
          </div>); })}</div>
        <div className="linha-total total-grande"><span>Total</span><b>{moeda(total)}</b></div>
      </section>
      {pode.financeiro && <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Contas a pagar desta compra</h2><button className="btn btn-sm btn-secundario" onClick={() => setDups([...dups, { vencimento: dups.length ? somaMeses(dups[dups.length - 1].vencimento, 1) : somaMeses(dia(), 1), valor: Math.max(0, r2(total - soma(dups.map((d) => d.valor)))) }])}><Plus size={14} /> Parcela</button></div>
        {!dups.length && <p className="muted">Sem parcelas: a compra não entra em Contas a pagar.</p>}
        {dups.map((d, i) => <div key={i} className="linha-inline mb"><input type="date" aria-label="Vencimento" value={d.vencimento} onChange={(e) => e.target.value && setDups(dups.map((x, k) => (k === i ? { ...x, vencimento: e.target.value } : x)))} /><Num casas={2} aria-label="Valor da parcela" valor={d.valor} onChange={(n) => setDups(dups.map((x, k) => (k === i ? { ...x, valor: n } : x)))} /><button className="btn-icone" aria-label="Remover parcela" onClick={() => setDups(dups.filter((_, k) => k !== i))}><X size={16} /></button></div>)}
        {dups.length > 0 && Math.abs(soma(dups.map((d) => d.valor)) - total) > 0.01 && <small className="txt-alerta">As parcelas somam {moeda(soma(dups.map((d) => d.valor)))}.</small>}
      </section>}
      <div className="rodape-form"><button className="btn btn-fantasma" onClick={() => ir('/estoque')}>Cancelar</button><button id="btn-entrada" className="btn btn-primario" onClick={salvar}>Dar entrada no estoque</button></div>
      {novo && <ProdutoForm semSaldo inicial={{ nome: novo.nome, custo: r2(novo.custoTotal / (novo.qtdNota * novo.fator || 1)), codigoBarras: novo.xml?.ean, fiscal: { ncm: novo.xml?.ncm, cest: novo.xml?.cest } }} onFechar={() => setNovo(null)} onSalvo={(p) => setLinhas((ls) => ls.map((y) => (y.id === novo.id || (novo.xml && y.xml?.codigo === novo.xml.codigo) ? { ...y, produtoId: p.id } : y)))} />}
    </div>
  );
}
