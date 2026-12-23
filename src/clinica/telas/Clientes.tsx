import { useMemo, useState, type ReactNode } from 'react';
import { usePlanos } from '../usoPlano';
import { CalendarPlus, Plus, Printer, Search, ShoppingCart, Trash2, UserPlus, Users } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtDataHora } from '../../utils/format';
import { useDados, useLista, useMapa } from '../dados';
import { avatarDe, BotaoZap, Cabecalho, Campo, ESPECIES, FORMAS, IconePet, Num, STATUS_AGENDA, TIPOS_AGENDA, useBuscaClientes, useLimite, useUsuario } from '../comum';
import { ClienteForm, PetForm } from '../Cadastros';
import { AgendaForm } from './AgendaClinica';
import { contasReceber, dia, fmtDia, idadeTexto, moeda, novoId, porExtenso, recebido, soma, totalVenda } from '../regras';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { SECOES } from './PetFicha';
import { normalizar } from '../../data/diagnosticos';
import { Editor, TabelaTickets } from './Vendas';
import type { Cliente, EspeciePet, Pet, Venda } from '../tipos';

const soDig = (x?: string) => (x ?? '').replace(/\D/g, '');

export interface FiltroClientes { q: string; cliente: string; animal: string; cpf: string; tel: string; cart: string; cartPet: string }
export const FILTRO_VAZIO: FiltroClientes = { q: '', cliente: '', animal: '', cpf: '', tel: '', cart: '', cartPet: '' };

export default function Clientes({ params }: { params: URLSearchParams }) {
  const pode = usePode();
  const [f, setF] = useState<FiltroClientes>(() => Object.fromEntries(Object.keys(FILTRO_VAZIO).map((k) => [k, params.get(k) ?? ''])) as unknown as FiltroClientes);
  const total = useLista('clientes').length;
  const vendas = useLista('vendas');
  const base = useBuscaClientes(f.q, 100_000);
  const devendo = useMemo(() => {
    const m = new Map<string, number>();
    const soma1 = (id: string | undefined, n: number) => id && m.set(id, (m.get(id) ?? 0) + n);
    contasReceber(vendas).forEach((x) => soma1(x.venda.clienteId, x.pagamento.valor));
    vendas.forEach((v) => v.status === 'aberta' && soma1(v.clienteId, totalVenda(v)));
    return m;
  }, [vendas]);
  const achados = useMemo(() => {
    const [nc, na, cpf, tel] = [normalizar(f.cliente), normalizar(f.animal), soDig(f.cpf), soDig(f.tel)];
    return base.filter(({ cliente: c, pets }) => (!nc || normalizar(c.nome).includes(nc)) && (!na || pets.some((p) => normalizar(p.nome).includes(na))) && (!cpf || soDig(c.cpfCnpj).includes(cpf)) && (!tel || soDig(`${c.telefone} ${c.telefone2 ?? ''} ${c.telefoneFixo ?? ''}`).includes(tel)) && (!f.cart.trim() || c.codigoAntigo === f.cart.trim()) && (!f.cartPet.trim() || pets.some((p) => p.codigoAntigo === f.cartPet.trim())));
  }, [base, f]);
  const { visiveis, mais } = useLimite(achados);
  const campo = (k: keyof typeof f, r: string, num?: boolean) => <Campo rotulo={r}><input id={`f-${k}`} inputMode={num ? 'numeric' : undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>;
  return (
    <div className="pagina">
      <Cabecalho titulo="Listar clientes" sub={`${achados.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} cliente(s)`}>
        <a className="btn btn-sucesso" href="#/cadastro"><UserPlus size={17} /> Cadastrar cliente</a>
      </Cabecalho>
      <div className="form-filtro">{campo('q', 'Busca geral')}{campo('cliente', 'Nome do cliente')}{campo('animal', 'Nome do animal')}{campo('cpf', 'CPF / CNPJ', true)}{campo('tel', 'Celular', true)}{campo('cart', 'Carteirinha do cliente', true)}{campo('cartPet', 'Carteirinha do animal', true)}</div>
      {!achados.length ? <Vazio icone={<Users size={36} />} titulo={total ? 'Ninguém encontrado' : 'Nenhum cliente ainda'} texto={total ? undefined : 'Cadastre o primeiro ou traga a lista do sistema antigo em Cadastros > Importar.'} /> : (
        <div className="tabela-wrap">
          <table className="tabela tabela-clientes">
            <thead><tr><th>Cliente</th><th>Animais</th><th>Celular</th>{pode.vender && <th>Financeiro</th>}<th>Atendimento</th></tr></thead>
            <tbody>
              {visiveis.map(({ cliente: c, pets }) => { const d = devendo.get(c.id) ?? 0; return (
                <tr key={c.id}>
                  <td><a className="bt-cliente" href={`#/cliente/${c.id}`}>{c.nome}</a></td>
                  <td><div className="chips">{pets.map((p) => <a key={p.id} className="bt-animal" href={`#/pet/${p.id}`}><IconePet especie={p.especie} size={13} /> {p.nome}{p.obitoEm ? ' †' : ''}</a>)}{!pets.length && <span className="muted">—</span>}</div></td>
                  <td>{c.telefone || '—'}</td>
                  {pode.vender && <td><a href={`#/cliente/${c.id}`}>{d > 0 ? <b className="txt-perigo">Pendente {moeda(d)}</b> : <b className="txt-ok">Liberado</b>}</a></td>}
                  <td><a className="btn-icone" href={`#/${pets.length === 1 ? `pet/${pets[0].id}` : `cliente/${c.id}`}`} title="Abrir atendimento" aria-label={`Abrir atendimento de ${c.nome}`}><Search size={18} /></a></td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      )}
      {mais}
    </div>
  );
}

export function CadastroCliente() {
  return <div className="pagina"><h1>Cadastrar Cliente</h1><ClienteForm emPagina onFechar={() => ir('/clientes')} onSalvo={(c, p) => ir(p ? `/pet/${p.id}` : `/cliente/${c.id}`)} /></div>;
}

export function Animais() {
  const clientes = useMapa('clientes');
  const pets = useLista('pets');
  const [q, setQ] = useState('');
  const [esp, setEsp] = useState<EspeciePet>();
  const achados = useMemo(() => { const t = normalizar(q); return pets.filter((p) => (!esp || p.especie === esp) && (!t || normalizar(`${p.nome} ${p.raca} ${p.codigoAntigo ?? ''} ${p.microchip ?? ''} ${clientes.get(p.clienteId)?.nome ?? ''}`).includes(t))).sort((a, b) => a.nome.localeCompare(b.nome)); }, [pets, clientes, q, esp]);
  const { visiveis, mais } = useLimite(achados);
  return (
    <div className="pagina">
      <Cabecalho titulo="Listar animais" sub={`${achados.length.toLocaleString('pt-BR')} de ${pets.length.toLocaleString('pt-BR')} animal(is)`} />
      <div className="form-filtro"><Campo rotulo="Animal, raça, carteirinha, chip ou cliente"><input value={q} onChange={(e) => setQ(e.target.value)} /></Campo><Campo rotulo="Espécie"><select value={esp ?? ''} onChange={(e) => setEsp((e.target.value || undefined) as EspeciePet | undefined)}><option value="">Todas</option>{Object.entries(ESPECIES).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo></div>
      {!achados.length ? <p className="aviso-vazio">Nenhum animal encontrado</p> : <div className="tabela-wrap"><table className="tabela tabela-clientes"><thead><tr><th>Animal</th><th>Carteirinha</th><th>Espécie e raça</th><th>Idade</th><th>Cliente</th></tr></thead><tbody>{visiveis.map((p) => <tr key={p.id}><td><a className="bt-animal" href={`#/pet/${p.id}`}><IconePet especie={p.especie} size={13} /> {p.nome}{p.obitoEm && ' †'}</a></td><td>{p.codigoAntigo ?? '—'}</td><td>{[ESPECIES[p.especie], p.raca].filter(Boolean).join(', ')}</td><td>{idadeTexto(p.nascimento) || '—'}</td><td><a href={`#/cliente/${p.clienteId}`}>{clientes.get(p.clienteId)?.nome ?? '—'}</a></td></tr>)}</tbody></table></div>}
      {mais}
    </div>
  );
}

const ABAS_CLIENTE = [['animais', 'Animais'], ['ticket', 'Registrar novo Ticket', 'vender'], ['financeiro', 'Financeiro', 'vender'], ['orcamento', 'Orçamento', 'vender'], ['agenda', 'Agendamentos e pacotes'], ['anotacoes', 'Anotações'], ['recibo', 'Recibo', 'vender'], ['cadastro', 'Cadastro']] as const;
const ATALHOS_PET = ['consultas', 'vacinas', 'vermifugos', 'receituario', 'exames', 'cirurgias', 'internacao', 'plano', 'documentos'];

export function ClienteFicha({ id, aba = 'animais' }: { id: string; aba?: string }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const pode = usePode();
  const toast = useToast();
  const confirmar = useConfirmar();
  const c = useMapa('clientes').get(id);
  const pets = useLista('pets').filter((p) => p.clienteId === id).sort((a, b) => Number(!!a.obitoEm) - Number(!!b.obitoEm) || a.nome.localeCompare(b.nome));
  const todasVendas = useLista('vendas');
  const vendas = useMemo(() => todasVendas.filter((v) => v.clienteId === id).sort((a, b) => b.data.localeCompare(a.data)), [todasVendas, id]);
  const { visiveis, mais } = useLimite(vendas.filter((v) => v.status !== 'orcamento'), 30);
  const { situacao } = usePlanos();
  const [novoPet, setNovoPet] = useState(false);
  const [editar, setEditar] = useState<Pet | null>(null);
  const [n, setN] = useState(0);
  if (!c) return <div className="pagina"><Vazio titulo="Cliente não encontrado" acao={<a className="btn btn-primario" href="#/clientes">Ver clientes</a>} /></div>;
  const aberto = contasReceber(vendas);
  const pendentes = vendas.filter((v) => v.status === 'aberta');
  const orcamentos = vendas.filter((v) => v.status === 'orcamento');
  const finalizadas = vendas.filter((v) => v.status === 'finalizada');
  const devendo = soma([...aberto.map((x) => x.pagamento.valor), ...pendentes.map(totalVenda)]);
  const abas = ABAS_CLIENTE.filter(([, , exige]) => !exige || pode[exige]);
  const ativa = abas.find(([k]) => k === aba)?.[0] ?? 'animais';
  const dado = (r: string, v?: ReactNode) => (v ? <span><b>{r}:</b> {v}</span> : null);

  const excluir = async () => {
    if (finalizadas.length) return toast('Este cliente tem vendas registradas e não pode ser excluído', 'erro');
    if (!(await confirmar({ titulo: `Excluir ${c.nome}?`, texto: 'O cadastro do cliente e dos pets sai das listas. Use só para cadastros errados ou de teste.', botao: 'Excluir', perigo: true }))) return;
    gravar([{ colecao: 'clientes', dados: c, excluir: true }, ...pets.map((p) => ({ colecao: 'pets' as const, dados: p, excluir: true }))]);
    ir('/clientes');
  };

  return (
    <div className="pagina">
      <div className="ficha-cartoes">
        <section className="ficha-cartao cliente-cartao"><div className="ficha-dados"><h1>{c.nome}</h1>
          <div className="ficha-linha">{dado(soDig(c.cpfCnpj).length > 11 ? 'CNPJ' : 'CPF', c.cpfCnpj)}{dado('Celular', c.telefone && <>{c.telefone}{c.contato && ` (${c.contato})`}</>)}{dado('Outro celular', c.telefone2 && <>{c.telefone2}{c.contato2 && ` (${c.contato2})`}</>)}{dado('Telefone', c.telefoneFixo && <>{c.telefoneFixo}{c.contatoFixo && ` (${c.contatoFixo})`}</>)}<BotaoZap telefone={c.telefone} texto={`Olá, ${c.nome.split(' ')[0]}! Aqui é da ${db.config.clinica}.`} /></div></div></section>
        <section className="ficha-cartao cliente-cartao"><div className="ficha-dados">
          <div className="ficha-linha">{dado('Nº da carteirinha', c.codigoAntigo)}{dado('Cidade', c.cidade)}{dado('Estado', c.uf)}{dado('Endereço', [c.logradouro, c.numero, c.complemento, c.bairro].filter(Boolean).join(', '))}</div>
          <div className="ficha-linha">{pode.vender && dado('Financeiro', devendo > 0 ? <a href={`#/cliente/${id}/financeiro`}><b className="txt-perigo">Pendente {moeda(devendo)}</b></a> : <b className="txt-ok">Liberado</b>)}{dado('Cliente desde', fmtDia(c.criadoEm))}</div></div></section>
      </div>
      {c.obs && ativa !== 'anotacoes' && <div className="alerta-box info"><span className="pre">{c.obs}</span></div>}
      <nav className="abas-cliente" aria-label="Ficha do cliente">{abas.map(([k, r]) => <a key={k} href={`#/cliente/${id}${k === 'animais' ? '' : `/${k}`}`} className={ativa === k ? 'ativo' : ''} aria-current={ativa === k ? 'page' : undefined}>{r}</a>)}</nav>

      {ativa === 'animais' && <div className="aba-conteudo">
        <h2>Animais</h2>
        <button className="btn btn-primario alinha-inicio" onClick={() => setNovoPet(true)}><Plus size={16} /> Adicionar novo animal</button>
        {pets.length ? <div className="cartoes-animal">{pets.map((p) => { const peso = p.pesos[p.pesos.length - 1]; const l = (r: string, v: string) => <div><b>{r}:</b> {v}</div>; return (
          <section key={p.id} className="cartao-animal">
            <div className={`foto-animal ${avatarDe(p.especie)}`}><IconePet especie={p.especie} size={84} /></div>
            <div className="cartao-animal-dados">
              <h3>{p.nome}</h3>
              <a className="btn btn-sucesso" href={`#/pet/${p.id}`}>INICIAR ATENDIMENTO</a>
              {l('Carteirinha', p.codigoAntigo ?? 'Não informada')}{l('Nascimento', p.nascimento ? fmtDia(p.nascimento) : 'Não informado')}{l('Idade', idadeTexto(p.nascimento) || 'Não informada')}{l('Sexo', p.sexo === 'macho' ? 'Macho' : 'Fêmea')}{l('Espécie', ESPECIES[p.especie])}{l('Raça', p.raca || 'Não informada')}{l('Pelagem', p.pelagem || 'Não informada')}{l('Peso', peso ? `${peso.kg.toLocaleString('pt-BR')} kg` : 'Não informado')}{l('Castrado', p.castrado ? 'Sim' : 'Não')}{l('Óbito', p.obitoEm ? fmtDia(p.obitoEm) : 'Não')}{l('Chip', p.microchip || 'Não informado')}{l('Plano de saúde', situacao(p.id)?.plano.nome ?? 'Não tem')}
              <button className="btn btn-primario btn-sm" onClick={() => setEditar(p)}>Editar Dados</button>
            </div>
            <div className="atalhos-animal">{pode.vender && !p.obitoEm && <a href={`#/pet/${p.id}/ticket`}><ShoppingCart size={15} /> Registrar Ticket</a>}{SECOES.filter(([k]) => ATALHOS_PET.includes(k)).map(([k, r, I]) => <a key={k} href={`#/pet/${p.id}/${k}`}><I size={15} /> {r}</a>)}</div>
          </section>); })}</div> : <p className="aviso-vazio">Nenhum animal cadastrado para esse cliente</p>}
      </div>}
      {ativa === 'ticket' && <>
        {pendentes.length > 0 && <div className="alerta-box"><span>Já existe ticket pendente deste cliente: {pendentes.map((v, i) => <span key={v.id}>{i > 0 && ', '}<a href={`#/venda/${v.id}`}><b>nº {v.numero ?? '…'}{v.petId && ` (${pets.find((p) => p.id === v.petId)?.nome ?? ''})`}</b></a></span>)}. Abra para acrescentar itens nele.</span></div>}
        <Editor key={n} naFicha clienteId={id} petId={undefined} onNovo={() => setN(n + 1)} />
      </>}
      {ativa === 'financeiro' && <div className="aba-conteudo"><div className="secao-cab"><h2>Financeiro</h2><span className="muted">{finalizadas.length} ticket(s) fechado(s), {moeda(soma(finalizadas.map(totalVenda)))}</span></div>
        {aberto.length > 0 && <div className="alerta-box"><span><b>{moeda(soma(aberto.map((x) => x.pagamento.valor)))}</b> a prazo em {aberto.length} parcela(s): {aberto.slice(0, 4).map((x) => `${moeda(x.pagamento.valor)} para ${fmtDia(x.pagamento.vencimento)}`).join(' • ')}</span></div>}
        {visiveis.length ? <TabelaTickets vendas={visiveis} semCliente /> : <p className="aviso-vazio">Nenhum ticket encontrado para esse cliente</p>}{mais}
        <small className="muted">Formas de pagamento usadas: {[...new Set(finalizadas.flatMap((v) => v.pagamentos.map((p) => FORMAS[p.forma])))].join(', ') || '—'}.</small></div>}
      {ativa === 'orcamento' && <div className="aba-conteudo"><h2>Orçamentos</h2><a className="btn btn-primario alinha-inicio" href={`#/venda/nova?cliente=${id}&orcamento=1`}><Plus size={16} /> Fazer orçamento</a>{orcamentos.length ? <TabelaTickets vendas={orcamentos} semCliente /> : <p className="aviso-vazio">Nenhum orçamento encontrado para esse cliente</p>}</div>}
      {ativa === 'agenda' && <AgendaPacotes c={c} pets={pets} />}
      {ativa === 'anotacoes' && <AnotacoesCliente key={c.id} c={c} />}
      {ativa === 'recibo' && <Recibo key={c.id} c={c} vendas={finalizadas} pets={pets} />}
      {ativa === 'cadastro' && <><h2>Cadastro</h2><ClienteForm key={n} existente={c} emPagina onFechar={() => setN(n + 1)} />{pode.excluir && <button className="btn btn-perigo alinha-inicio" onClick={excluir}><Trash2 size={16} /> Excluir cliente</button>}</>}

      {(novoPet || editar) && <PetForm clienteId={c.id} existente={editar ?? undefined} onFechar={() => { setNovoPet(false); setEditar(null); }} />}
    </div>
  );
}

function AgendaPacotes({ c, pets }: { c: Cliente; pets: Pet[] }) {
  const { gravar } = useDados();
  const pode = usePode();
  const eu = useUsuario();
  const confirmar = useConfirmar();
  const [form, setForm] = useState(false);
  const agenda = useLista('agendamentos').filter((a) => a.clienteId === c.id).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const pacotes = useLista('pacotes').filter((p) => p.clienteId === c.id && !p.cancelado);
  const nomePet = (pid?: string) => pets.find((p) => p.id === pid)?.nome ?? '';
  const vivos = pets.filter((p) => !p.obitoEm);
  return (
    <div className="aba-conteudo">
      <h2>Agendamentos</h2>
      <button className="btn btn-sucesso alinha-inicio" onClick={() => setForm(true)}><CalendarPlus size={16} /> Adicionar agendamento</button>
      {agenda.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Animal</th><th>Tipo</th><th>Profissional</th><th>Situação</th></tr></thead><tbody>{agenda.slice(0, 40).map((a) => <tr key={a.id}><td>{fmtDataHora(a.inicio)}</td><td>{nomePet(a.petId) || '—'}</td><td>{TIPOS_AGENDA[a.tipo].r}</td><td>{a.profissional ?? '—'}</td><td><b className={`txt-${STATUS_AGENDA[a.status].tom}`}>{STATUS_AGENDA[a.status].r}</b></td></tr>)}</tbody></table></div> : <p className="aviso-vazio">Nenhum agendamento encontrado para esse cliente</p>}
      <h2>Pacotes</h2>
      {pacotes.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Pacote</th><th>Animal</th><th>Comprado em</th><th>Usadas</th><th>Gerenciar</th></tr></thead><tbody>{pacotes.map((p) => <tr key={p.id}><td><b>{p.nome}</b></td><td>{nomePet(p.petId) || '—'}</td><td>{fmtDia(p.data)}</td><td>{p.usos.length} de {p.sessoes}</td><td>{p.usos.length >= p.sessoes ? <span className="muted">Concluído</span> : pode.vender && <button className="btn btn-sm btn-primario" onClick={async () => (await confirmar({ titulo: `Usar uma sessão de ${p.nome}?`, texto: `Vão restar ${p.sessoes - p.usos.length - 1}.`, botao: 'Registrar uso' })) && gravar({ colecao: 'pacotes', dados: { ...p, usos: [...p.usos, { id: novoId(), data: new Date().toISOString(), por: eu }] } })}>Usar uma sessão</button>}</td></tr>)}</tbody></table></div> : <p className="aviso-vazio">Nenhum pacote encontrado para esse cliente</p>}
      {form && <AgendaForm inicial={{ clienteId: c.id, petId: vivos.length === 1 ? vivos[0].id : undefined }} onFechar={() => setForm(false)} />}
    </div>
  );
}

function AnotacoesCliente({ c }: { c: Cliente }) {
  const { gravar } = useDados();
  const toast = useToast();
  const [t, setT] = useState(c.obs ?? '');
  return <div className="aba-conteudo"><h2>Anotações</h2><Campo rotulo="Anotações sobre o cliente" dica="Aparecem no alto da ficha dele"><textarea id="cli-anotacao" rows={7} value={t} onChange={(e) => setT(e.target.value)} /></Campo><button className="btn btn-primario alinha-inicio" disabled={t === (c.obs ?? '')} onClick={() => { gravar({ colecao: 'clientes', dados: { ...c, obs: t.trim() || undefined } }); toast('Anotação salva'); }}>Salvar anotação</button></div>;
}

function Recibo({ c, vendas, pets }: { c: Cliente; vendas: Venda[]; pets: Pet[] }) {
  const { db } = useStore();
  const eu = useUsuario();
  const toast = useToast();
  const pagos = vendas.filter((v) => recebido(v) > 0);
  const [f, setF] = useState({ venda: '', valor: 0, ref: '', forma: 'Pix', data: dia() });
  const usar = (vid: string) => {
    const v = pagos.find((x) => x.id === vid);
    const pet = pets.find((p) => p.id === v?.petId)?.nome;
    setF(v ? { venda: vid, valor: recebido(v), ref: `${v.itens.map((i) => i.nome).join(', ')}${pet ? ` (${pet})` : ''}`, forma: [...new Set(v.pagamentos.filter((p) => p.recebido).map((p) => FORMAS[p.forma]))].join(' e '), data: dia(v.data) } : { ...f, venda: '' });
  };
  const imprimir = () => {
    if (!(f.valor > 0) || !f.ref.trim()) return toast('Informe o valor e a que se refere', 'erro');
    const t = textoParaHtml;
    imprimirDocumento(`Recibo — ${c.nome}`, `<h2 style="display:flex;justify-content:space-between"><span>Recibo</span><span>${moeda(f.valor)}</span></h2><p style="font-size:15px;line-height:1.9">Recebemos de <b>${t(c.nome)}</b>${c.cpfCnpj ? `, CPF/CNPJ ${t(c.cpfCnpj)}` : ''}, a quantia de <b>${moeda(f.valor)}</b> (${porExtenso(f.valor)}), referente a ${t(f.ref.trim())}.</p><p>Forma de pagamento: ${t(f.forma)}</p><p style="margin-top:30px">${t(c.cidade ?? '')}${c.cidade ? ', ' : ''}${fmtDia(f.data)}</p><div class="assin"><div>${t(db.config.clinica)}<br>${t(eu)}</div></div>`, db.config);
  };
  return (
    <div className="aba-conteudo"><h2>Recibo</h2>
      <div className="grade-form g3">
        <Campo rotulo="Preencher com um ticket pago" span={3}><select id="rec-ticket" value={f.venda} onChange={(e) => usar(e.target.value)}><option value="">Preencher à mão</option>{pagos.map((v) => <option key={v.id} value={v.id}>nº {v.numero} de {fmtDia(v.data)}: {moeda(recebido(v))}</option>)}</select></Campo>
        <Campo rotulo="Valor recebido *"><Num id="rec-valor" casas={2} valor={f.valor} onChange={(valor) => setF((x) => ({ ...x, valor }))} /></Campo>
        <Campo rotulo="Forma de pagamento"><input value={f.forma} onChange={(e) => setF({ ...f, forma: e.target.value })} /></Campo>
        <Campo rotulo="Data"><input type="date" value={f.data} onChange={(e) => e.target.value && setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Referente a *" span={3}><input id="rec-ref" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Campo>
      </div>
      <button className="btn btn-primario alinha-inicio" onClick={imprimir}><Printer size={16} /> Imprimir recibo</button>
      <small className="muted">O recibo não substitui a nota fiscal.</small>
    </div>
  );
}
