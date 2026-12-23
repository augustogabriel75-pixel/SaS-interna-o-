import { useMemo, useState } from 'react';
import { CreditCard, HeartPulse, Pencil, Plus, Search, Trash2, Users, Wallet } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo, Modal, Stat, useConfirmar, useToast } from '../../components/ui';
import { normalizar } from '../../data/diagnosticos';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { BotaoZap, Cabecalho, CampoBusca, Num, SeletorCliente, SITUACAO, useLimite } from '../comum';
import { assinaturaDoPet, inicioPeriodo, mensalidadesVencidas, nomeAlvo, salvarPlano, servicoDoPlano, textoCobertura, usado } from '../planos';
import { useMensalidades, usePlanos } from '../usoPlano';
import { contasReceber, dia, fmtDia, GRUPOS_ITEM, moeda, novoId, recebido, saldoVenda, situacaoVenda, soma, somaDias, somaMeses, totalVenda } from '../regras';
import type { Assinatura, Cobertura, Pet, Plano, Venda } from '../tipos';
import { ReceberModal } from './Vendas';

const ABAS = [['mensalidades', 'Mensalidades', 'vender'], ['assinantes', 'Assinantes'], ['planos', 'Planos']] as const;
const STATUS = { ativa: { r: 'Ativo', tom: 'ok' }, suspensa: { r: 'Suspenso', tom: 'alerta' }, cancelada: { r: 'Cancelado', tom: 'neutro' } } as const;

export default function Planos({ aba }: { aba?: string }) {
  const pode = usePode();
  const abas = ABAS.filter(([, , e]) => !e || pode[e]);
  const ativa = abas.find(([k]) => k === aba)?.[0] ?? abas[0][0];
  return (
    <div className="pagina">
      <Cabecalho titulo="Plano de Saúde" />
      <nav className="abas-cliente" aria-label="Plano de saúde">{abas.map(([k, r]) => <a key={k} href={`#/planos/${k}`} className={ativa === k ? 'ativo' : ''} aria-current={ativa === k ? 'page' : undefined}>{r}</a>)}</nav>
      {ativa === 'mensalidades' ? <Mensalidades /> : ativa === 'assinantes' ? <Assinantes /> : <ListaPlanos />}
    </div>
  );
}

// ───────── Mensalidades do mês
function Mensalidades() {
  const hoje = dia();
  const todas = useLista('vendas').filter((v) => v.assinaturaId && v.status !== 'cancelada');
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [so, setSo] = useState<'' | 'aberto' | 'vencida' | 'paga'>('');
  const [q, setQ] = useState('');
  const pets = useMapa('pets');
  const doMes = todas.filter((v) => v.competencia === mes);
  const sit = (v: Venda) => situacaoVenda(v, hoje);
  const antigas = todas.filter((v) => v.competencia! < mes && saldoVenda(v) > 0);
  const lista = [...doMes, ...(mes === hoje.slice(0, 7) ? antigas : [])]
    .filter((v) => (!so || (so === 'aberto' ? sit(v) === 'a_receber' : sit(v) === so)) && normalizar(`${v.clienteNome} ${pets.get(v.petId ?? '')?.nome ?? ''}`).includes(normalizar(q)))
    .sort((a, b) => a.competencia!.localeCompare(b.competencia!) || a.clienteNome.localeCompare(b.clienteNome));
  const { visiveis, mais } = useLimite(lista);
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4">
        <Stat rotulo="Previsto no mês" valor={moeda(soma(doMes.map(totalVenda)))} icone={<CreditCard size={20} />} tom="info" />
        <Stat rotulo="Recebido do mês" valor={moeda(soma(doMes.map(recebido)))} icone={<Wallet size={20} />} tom="ok" />
        <Stat rotulo="Vencido (todos os meses)" valor={moeda(soma(contasReceber(todas).filter((x) => (x.pagamento.vencimento ?? hoje) < hoje).map((x) => x.pagamento.valor)))} icone={<Wallet size={20} />} tom="perigo" onClick={() => { setMes(hoje.slice(0, 7)); setSo(so === 'vencida' ? '' : 'vencida'); }} />
      </div>
      <div className="form-filtro">
        <Campo rotulo="Mês"><input id="men-mes" type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></Campo>
        <Campo rotulo="Situação"><select id="men-sit" value={so} onChange={(e) => setSo(e.target.value as typeof so)}><option value="">Todas</option><option value="aberto">A vencer</option><option value="vencida">Vencidas</option><option value="paga">Pagas</option></select></Campo>
        <Campo rotulo="Cliente ou animal"><input value={q} onChange={(e) => setQ(e.target.value)} /></Campo>
      </div>
      <TabelaMensalidades vendas={visiveis} />
      {mais}
      <small className="muted">As mensalidades aparecem sozinhas 10 dias antes do vencimento, aqui e em Contas a receber.{mes === hoje.slice(0, 7) && antigas.length > 0 && ' As de meses anteriores ainda em aberto também estão nesta lista.'}</small>
    </div>
  );
}

function TabelaMensalidades({ vendas, simples }: { vendas: Venda[]; simples?: boolean }) {
  const pode = usePode();
  const g = useGestao();
  const { db } = useStore();
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const [alvo, setAlvo] = useState<Venda | null>(null);
  const aReceber = alvo?.pagamentos.find((p) => !p.recebido);
  if (!vendas.length) return <p className="aviso-vazio">Nenhuma mensalidade encontrada</p>;
  return (
    <>
      <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Mês</th>{!simples && <><th>Cliente</th><th>Animal</th></>}<th>Vencimento</th><th className="num">Valor</th><th>Status</th><th>Gerenciar</th></tr></thead><tbody>
        {vendas.map((v) => { const s = SITUACAO[situacaoVenda(v)]; const c = clientes.get(v.clienteId ?? ''); const aberto = v.pagamentos.find((p) => !p.recebido); return (
          <tr key={v.id}><td>{v.competencia!.split('-').reverse().join('/')}</td>
            {!simples && <><td><a href={`#/cliente/${v.clienteId}`}>{v.clienteNome}</a></td><td><a href={`#/pet/${v.petId}/plano`}>{pets.get(v.petId ?? '')?.nome ?? '—'}</a></td></>}
            <td>{aberto ? fmtDia(aberto.vencimento) : `Pago em ${fmtDia(v.quitadaEm)}`}</td><td className="num"><b>{moeda(totalVenda(v))}</b>{aberto && recebido(v) > 0 && <small className="bloco muted">falta {moeda(saldoVenda(v))}</small>}</td>
            <td><b className={`txt-${s.tom}`}>{s.r === 'A prazo' ? 'A vencer' : s.r}</b></td>
            <td><div className="acoes-linha">{aberto && pode.vender && <button className="btn btn-sm btn-sucesso" onClick={() => setAlvo(v)}>Receber</button>}{aberto && c && pode.vender && <BotaoZap telefone={c.telefone} rotulo="Cobrar" texto={preencher(g.mensagens.cobranca, { tutor: c.nome.split(' ')[0], valor: moeda(aberto.valor), data: fmtDia(aberto.vencimento), clinica: db.config.clinica })} />}{pode.vender && <a className="btn-icone" href={`#/venda/${v.id}`} title="Visualizar" aria-label={`Ver mensalidade ${v.competencia}`}><Search size={17} /></a>}</div></td></tr>); })}
      </tbody></table></div>
      {alvo && aReceber && <ReceberModal venda={alvo} pagamento={aReceber} onFechar={() => setAlvo(null)} />}
    </>
  );
}

// ───────── Assinantes
function Assinantes() {
  const pode = usePode();
  const { x } = usePlanos();
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<Assinatura['status'] | ''>('ativa');
  const [form, setForm] = useState<Partial<Assinatura> | null>(null);
  const ativas = x.assinaturas.filter((a) => a.status === 'ativa');
  const lista = x.assinaturas.filter((a) => (!status || a.status === status) && normalizar(`${clientes.get(a.clienteId)?.nome ?? ''} ${pets.get(a.petId)?.nome ?? ''} ${x.planos.get(a.planoId)?.nome ?? ''}`).includes(normalizar(q))).sort((a, b) => (clientes.get(a.clienteId)?.nome ?? '').localeCompare(clientes.get(b.clienteId)?.nome ?? ''));
  const { visiveis, mais } = useLimite(lista);
  return (
    <div className="aba-conteudo">
      <div className="stats stats-4"><Stat rotulo="Animais com plano ativo" valor={ativas.length} icone={<Users size={20} />} tom="info" />{pode.vender && <Stat rotulo="Mensalidades por mês" valor={moeda(soma(ativas.map((a) => a.valor)))} icone={<CreditCard size={20} />} tom="ok" />}</div>
      <div className="linha-inline">{pode.vender && <button className="btn btn-primario" onClick={() => setForm({})}><Plus size={16} /> Novo assinante</button>}<select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="ativa">Ativos</option><option value="suspensa">Suspensos</option><option value="cancelada">Cancelados</option><option value="">Todos</option></select><CampoBusca valor={q} onChange={setQ} placeholder="Cliente, animal ou plano" /></div>
      {!lista.length ? <p className="aviso-vazio">Nenhum assinante encontrado</p> : <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Animal</th><th>Cliente</th><th>Plano</th><th>Desde</th><th>Vence dia</th><th className="num">Mensalidade</th><th>Situação</th></tr></thead><tbody>
        {visiveis.map((a) => { const n = mensalidadesVencidas(a, x.vendas, x.hoje).length; return <tr key={a.id}><td><a href={`#/pet/${a.petId}/plano`}>{pets.get(a.petId)?.nome ?? '—'}</a></td><td><a href={`#/cliente/${a.clienteId}`}>{clientes.get(a.clienteId)?.nome ?? '—'}</a></td><td>{x.planos.get(a.planoId)?.nome ?? '—'}</td><td>{fmtDia(a.inicio)}</td><td>{+a.primeiroVencimento.slice(8)}</td><td className="num">{moeda(a.valor)}</td><td><Badge tom={STATUS[a.status].tom}>{STATUS[a.status].r}</Badge>{n > 0 && <> <Badge tom="perigo">{n} vencida(s)</Badge></>}</td></tr>; })}
      </tbody></table></div>}{mais}
      {form && <AssinaturaForm inicial={form} onFechar={() => setForm(null)} />}
    </div>
  );
}

export function AssinaturaForm({ inicial, onFechar }: { inicial: Partial<Assinatura>; onFechar: () => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const mensalidades = useMensalidades();
  const { x } = usePlanos();
  const vendaveis = [...x.planos.values()].filter((p) => p.ativo || p.id === inicial.planoId).sort((a, b) => a.nome.localeCompare(b.nome));
  const [f, setF] = useState<Partial<Assinatura>>(() => ({ inicio: dia(), primeiroVencimento: dia(), planoId: vendaveis.length === 1 ? vendaveis[0].id : undefined, valor: vendaveis.length === 1 ? vendaveis[0].valor : 0, ...inicial }));
  const set = (y: Partial<Assinatura>) => setF((a) => ({ ...a, ...y }));
  const plano = x.planos.get(f.planoId ?? '');
  const passadas = !f.id && f.primeiroVencimento && f.primeiroVencimento < dia();
  const salvar = () => {
    if (!f.clienteId || !f.petId) return toast('Escolha o cliente e o animal', 'erro');
    if (!plano) return toast('Escolha o plano', 'erro');
    if (!f.inicio || !f.primeiroVencimento) return toast('Informe as datas', 'erro');
    const outra = assinaturaDoPet(x.assinaturas, f.petId);
    if (outra && outra.id !== f.id) return toast('Este animal já tem um plano', 'erro');
    const a: Assinatura = { ...(f as Assinatura), id: f.id ?? novoId(), status: f.status ?? 'ativa', valor: f.valor ?? 0, obs: f.obs?.trim() || undefined, criadoEm: f.criadoEm ?? new Date().toISOString() };
    const cobrancas = mensalidades([a]);
    gravar([{ colecao: 'assinaturas', dados: a }, ...cobrancas]);
    toast(f.id ? 'Plano atualizado' : `Plano contratado${cobrancas.length ? ` e ${cobrancas.length} mensalidade(s) lançada(s)` : ''}`);
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Alterar plano do animal' : 'Contratar plano de saúde'} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-salvar-assinatura" className="btn btn-primario" onClick={salvar}>Salvar</button></>}>
      {!vendaveis.length ? <p className="aviso-vazio">Cadastre primeiro um plano em <a href="#/planos/planos" onClick={onFechar}>Listar → Planos de Saúde</a>.</p> : <div className="grade-form g3">
        {!inicial.petId && <div className="campo span-3"><span className="campo-rotulo">Cliente e animal *</span><SeletorCliente clienteId={f.clienteId} petId={f.petId} onChange={(c, p) => set({ clienteId: c?.id, petId: p?.id })} /></div>}
        <Campo rotulo="Plano *"><select id="ass-plano" value={f.planoId ?? ''} onChange={(e) => set({ planoId: e.target.value, valor: x.planos.get(e.target.value)?.valor ?? 0 })}><option value="">Escolha</option>{vendaveis.map((p) => <option key={p.id} value={p.id}>{p.nome} ({moeda(p.valor)})</option>)}</select></Campo>
        <Campo rotulo="Mensalidade (R$)" dica="Mude se combinou outro valor"><Num id="ass-valor" casas={2} valor={f.valor} onChange={(valor) => set({ valor })} /></Campo>
        <Campo rotulo="Início do plano" dica="Conta a carência e o ano"><input id="ass-inicio" type="date" value={f.inicio} onChange={(e) => set({ inicio: e.target.value })} /></Campo>
        <Campo rotulo="Primeiro vencimento" dica={f.id ? 'Mude para trocar o dia das próximas' : 'As próximas vencem no mesmo dia'}><input id="ass-venc" type="date" value={f.primeiroVencimento} onChange={(e) => set({ primeiroVencimento: e.target.value, ...(f.id && { cobrarDesde: dia() }) })} /></Campo>
        <Campo rotulo="Observações" span={2}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        {passadas && <div className="alerta-box span-3"><span>O primeiro vencimento já passou: as mensalidades desde {fmtDia(f.primeiroVencimento)} vão ser lançadas como em aberto. Se o cliente já pagou as antigas, use a data da próxima.</span></div>}
        {plano && <div className="span-3"><b>Cobre:</b><ul className="lista-cobertura">{plano.coberturas.map((c) => <li key={c.id}>{textoCobertura(c, x.produtos)}</li>)}</ul></div>}
      </div>}
    </Modal>
  );
}

// ───────── Cadastro dos planos
function ListaPlanos() {
  const pode = usePode();
  const { x } = usePlanos();
  const [form, setForm] = useState<Partial<Plano> | null>(null);
  const lista = [...x.planos.values()].sort((a, b) => Number(b.ativo) - Number(a.ativo) || a.nome.localeCompare(b.nome));
  return (
    <div className="aba-conteudo">
      {pode.configurar ? <button className="btn btn-primario alinha-inicio" onClick={() => setForm({})}><Plus size={16} /> Cadastrar plano</button> : <small className="muted">Só o administrador altera os planos.</small>}
      {!lista.length ? <p className="aviso-vazio">Nenhum plano cadastrado</p> : <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Plano</th><th className="num">Mensalidade</th><th>O que cobre</th><th className="num">Animais</th>{pode.configurar && <th>Gerenciar</th>}</tr></thead><tbody>
        {lista.map((p) => <tr key={p.id}><td><b>{p.nome}</b>{!p.ativo && <> <Badge>Inativo</Badge></>}{p.obs && <small className="bloco muted">{p.obs}</small>}</td><td className="num">{moeda(p.valor)}</td><td>{p.coberturas.map((c) => <div key={c.id}>{textoCobertura(c, x.produtos)}</div>)}</td><td className="num">{x.assinaturas.filter((a) => a.planoId === p.id && a.status === 'ativa').length}</td>{pode.configurar && <td><button className="btn-icone" aria-label={`Editar ${p.nome}`} title="Editar" onClick={() => setForm(p)}><Pencil size={16} /></button></td>}</tr>)}
      </tbody></table></div>}
      {form && <PlanoForm inicial={form} onFechar={() => setForm(null)} />}
    </div>
  );
}

function PlanoForm({ inicial, onFechar }: { inicial: Partial<Plano>; onFechar: () => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const produtos = useMapa('produtos');
  const assinaturas = useLista('assinaturas');
  const nova = (): Cobertura => ({ id: novoId(), alvo: '', descontoPct: 100, periodo: 'ano' });
  const [f, setF] = useState<Partial<Plano>>(() => ({ ativo: true, toleranciaDias: 5, coberturas: [nova()], ...inicial }));
  const [reajustar, setReajustar] = useState(false);
  const set = (y: Partial<Plano>) => setF((a) => ({ ...a, ...y }));
  const cobs = f.coberturas ?? [];
  const cob = (id: string, y: Partial<Cobertura>) => set({ coberturas: cobs.map((c) => (c.id === id ? { ...c, ...y } : c)) });
  const itens = useMemo(() => [...produtos.values()].filter((p) => p.ativo && !p.id.startsWith('plano-')).sort((a, b) => a.nome.localeCompare(b.nome)), [produtos]);
  const categorias = [...new Set(itens.map((p) => p.categoria))].sort((a, b) => a.localeCompare(b));
  const outroValor = assinaturas.filter((a) => a.planoId === f.id && a.status !== 'cancelada' && a.valor !== f.valor).length;
  const salvar = () => {
    if (!f.nome?.trim()) return toast('Informe o nome do plano', 'erro');
    if (!(f.valor! > 0)) return toast('Informe o valor da mensalidade', 'erro');
    const coberturas = cobs.filter((c) => c.alvo);
    if (!coberturas.length) return toast('Escolha pelo menos um item coberto', 'erro');
    if (coberturas.some((c) => !(c.descontoPct > 0 && c.descontoPct <= 100))) return toast('O desconto precisa ficar entre 1% e 100%', 'erro');
    const p: Plano = { id: f.id ?? novoId(), nome: f.nome.trim(), valor: f.valor!, coberturas: coberturas.map((c) => ({ ...c, limite: c.limite || undefined, carenciaDias: c.carenciaDias || undefined })), toleranciaDias: f.toleranciaDias ?? 0, obs: f.obs?.trim() || undefined, ativo: f.ativo !== false, criadoEm: f.criadoEm ?? new Date().toISOString() };
    gravar(salvarPlano(p, produtos.get(servicoDoPlano(p.id)), assinaturas, reajustar, new Date().toISOString()));
    toast('Plano salvo');
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? `Editar ${inicial.nome}` : 'Cadastrar plano de saúde'} rodape={<><label className="check flex1"><input type="checkbox" checked={f.ativo !== false} onChange={(e) => set({ ativo: e.target.checked })} /> Aceita novos assinantes</label><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-salvar-plano" className="btn btn-primario" onClick={salvar}>Salvar plano</button></>}>
      <div className="aba-conteudo">
        <div className="grade-form g3">
          <Campo rotulo="Nome do plano *"><input id="pl-nome" value={f.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></Campo>
          <Campo rotulo="Mensalidade (R$) *"><Num id="pl-valor" casas={2} valor={f.valor} onChange={(valor) => set({ valor })} /></Campo>
          <Campo rotulo="Tolerância de atraso (dias)" dica="Depois disso o desconto para até pagar"><Num id="pl-tol" valor={f.toleranciaDias} onChange={(toleranciaDias) => set({ toleranciaDias })} /></Campo>
        </div>
        {!!f.id && outroValor > 0 && <label className="check"><input type="checkbox" checked={reajustar} onChange={(e) => setReajustar(e.target.checked)} /> Cobrar {moeda(f.valor ?? 0)} também dos {outroValor} assinante(s) que hoje pagam outro valor</label>}
        <h3>O que o plano cobre</h3>
        {cobs.map((c, n) => (
          <div key={c.id} className="linha-cobertura">
            <Campo rotulo="Item, categoria ou grupo"><select aria-label={`Cobertura ${n + 1}`} value={c.alvo} onChange={(e) => cob(c.id, { alvo: e.target.value })}><option value="">Escolha</option>
              {c.alvo && !itens.some((p) => `p:${p.id}` === c.alvo) && !categorias.some((k) => `c:${k}` === c.alvo) && !c.alvo.startsWith('g:') && <option value={c.alvo}>{nomeAlvo(c.alvo, produtos)}</option>}
              <optgroup label="Grupos inteiros">{Object.entries(GRUPOS_ITEM).map(([k, r]) => <option key={k} value={`g:${k}`}>{r}</option>)}</optgroup><optgroup label="Categorias">{categorias.map((k) => <option key={k} value={`c:${k}`}>Tudo em {k}</option>)}</optgroup><optgroup label="Itens">{itens.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.nome}</option>)}</optgroup></select></Campo>
            <Campo rotulo="Desconto (%)"><Num aria-label={`Desconto ${n + 1}`} valor={c.descontoPct} onChange={(descontoPct) => cob(c.id, { descontoPct })} /></Campo>
            <Campo rotulo="Quantas vezes"><Num aria-label={`Limite ${n + 1}`} placeholder="À vontade" valor={c.limite} onChange={(limite) => cob(c.id, { limite: limite || undefined })} /></Campo>
            <Campo rotulo="A cada"><select aria-label={`Período ${n + 1}`} value={c.periodo} onChange={(e) => cob(c.id, { periodo: e.target.value as Cobertura['periodo'] })}><option value="ano">Ano</option><option value="mes">Mês</option></select></Campo>
            <Campo rotulo="Carência (dias)"><Num aria-label={`Carência ${n + 1}`} placeholder="Sem" valor={c.carenciaDias} onChange={(carenciaDias) => cob(c.id, { carenciaDias: carenciaDias || undefined })} /></Campo>
            <button className="btn-icone perigo" aria-label={`Remover cobertura ${n + 1}`} onClick={() => set({ coberturas: cobs.filter((y) => y.id !== c.id) })}><Trash2 size={16} /></button>
          </div>))}
        <button className="btn btn-secundario alinha-inicio" onClick={() => set({ coberturas: [...cobs, nova()] })}><Plus size={15} /> Adicionar cobertura</button>
        <small className="muted">Desconto de 100% sai de graça no ticket. Se um item entra em mais de uma linha, vale primeiro a do item, depois a da categoria e por último a do grupo.</small>
        <Campo rotulo="Observações"><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
      </div>
    </Modal>
  );
}

// ───────── Na ficha do animal
export function PlanoDoPet({ pet }: { pet: Pet }) {
  const { gravar } = useDados();
  const pode = usePode();
  const confirmar = useConfirmar();
  const toast = useToast();
  const mensalidades = useMensalidades();
  const { x, situacao } = usePlanos();
  const [form, setForm] = useState<Partial<Assinatura> | null>(null);
  const s = situacao(pet.id);
  const antigas = x.assinaturas.filter((a) => a.petId === pet.id && a.status === 'cancelada');
  const minhas = x.vendas.filter((v) => v.assinaturaId && v.petId === pet.id && v.status !== 'cancelada').sort((a, b) => b.competencia!.localeCompare(a.competencia!));
  const mudar = async (status: Assinatura['status']) => {
    if (!s) return;
    if (status !== 'ativa' && !(await confirmar({ titulo: status === 'suspensa' ? 'Suspender o plano?' : 'Cancelar o plano?', texto: 'O desconto e as próximas mensalidades param. As que já estão em aberto continuam em Contas a receber.', botao: status === 'suspensa' ? 'Suspender' : 'Cancelar plano', perigo: true }))) return;
    const a: Assinatura = { ...s.a, status, ...(status === 'cancelada' && { canceladaEm: dia() }), ...(status === 'ativa' && { cobrarDesde: dia() }) };
    gravar([{ colecao: 'assinaturas', dados: a }, ...mensalidades([a])]);
    toast(status === 'ativa' ? 'Plano reativado' : status === 'suspensa' ? 'Plano suspenso' : 'Plano cancelado');
  };
  return (
    <div className="aba-conteudo">
      <h2>Plano de Saúde</h2>
      {!s ? <>{pode.vender && !pet.obitoEm && <button className="btn btn-primario alinha-inicio" onClick={() => setForm({ clienteId: pet.clienteId, petId: pet.id })}><HeartPulse size={16} /> Contratar plano</button>}<p className="aviso-vazio">Este animal não tem plano de saúde</p></> : <>
        <div className="linha-inline"><b className="plano-nome">{s.plano.nome}</b><Badge tom={STATUS[s.a.status].tom}>{STATUS[s.a.status].r}</Badge><span>{moeda(s.a.valor)} por mês, vence dia {+s.a.primeiroVencimento.slice(8)}</span><span className="muted">desde {fmtDia(s.a.inicio)}</span></div>
        {s.bloqueio === 'vencido' && <div className="alerta-box"><span>Mensalidade vencida: o desconto do plano está parado até o pagamento.</span></div>}
        {s.bloqueio === 'futuro' && <div className="alerta-box info"><span>O plano começa a valer em {fmtDia(s.a.inicio)}.</span></div>}
        {s.a.obs && <p className="sem-margem">{s.a.obs}</p>}
        <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Cobertura</th><th>Usado</th><th>Situação</th></tr></thead><tbody>{s.plano.coberturas.map((c) => { const n = usado(s.a, c, x.vendas, x.hoje); const livre = fimCarencia(s.a.inicio, c.carenciaDias, x.hoje); const renova = somaMeses(inicioPeriodo(s.a, c.periodo, x.hoje), c.periodo === 'mes' ? 1 : 12); return <tr key={c.id}><td>{textoCobertura(c, x.produtos)}</td><td>{n.toLocaleString('pt-BR')}{c.limite ? ` de ${c.limite.toLocaleString('pt-BR')}` : ''}</td><td>{livre ? <span className="txt-alerta">Em carência até {livre}</span> : c.limite && n >= c.limite ? <span className="txt-perigo">Esgotado, renova em {fmtDia(renova)}</span> : <span className="txt-ok">Liberado</span>}</td></tr>; })}</tbody></table></div>
        {pode.vender && <div className="acoes"><button className="btn btn-primario" onClick={() => setForm(s.a)}>Alterar</button>{s.a.status === 'ativa' ? <button className="btn btn-secundario" onClick={() => mudar('suspensa')}>Suspender</button> : <button className="btn btn-sucesso" onClick={() => mudar('ativa')}>Reativar</button>}<button className="btn btn-perigo" onClick={() => mudar('cancelada')}>Cancelar plano</button></div>}
      </>}
      {pode.vender && minhas.length > 0 && <><h3>Mensalidades</h3><TabelaMensalidades vendas={minhas.slice(0, 24)} simples /></>}
      {antigas.length > 0 && <small className="muted">Planos anteriores: {antigas.map((a) => `${x.planos.get(a.planoId)?.nome ?? 'plano'} (${fmtDia(a.inicio)} a ${fmtDia(a.canceladaEm)})`).join('; ')}</small>}
      {form && <AssinaturaForm inicial={form} onFechar={() => setForm(null)} />}
    </div>
  );
}
/** Data em que a carência acaba, se ainda não acabou */
const fimCarencia = (inicio: string, dias: number | undefined, hoje: string) => (dias && somaDias(inicio, dias) > hoje ? fmtDia(somaDias(inicio, dias)) : '');
