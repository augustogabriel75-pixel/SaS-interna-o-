import { useMemo, useState } from 'react';
import { CalendarPlus, Pencil, Phone, Plus, Search, ShoppingCart, Trash2, UserPlus, Users } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtDataHora } from '../../utils/format';
import { useDados, useLista, useMapa } from '../dados';
import { BotaoZap, Cabecalho, Campo, ESPECIES, FORMAS, IconePet, STATUS_AGENDA, TIPOS_AGENDA, useBuscaClientes, useLimite, useUsuario } from '../comum';
import { ClienteForm, PetForm } from '../Cadastros';
import { AgendaForm } from './AgendaClinica';
import { contasReceber, dia, fmtDia, idadeTexto, moeda, novoId, soma, totalVenda } from '../regras';
import { normalizar } from '../../data/diagnosticos';
import { TabelaTickets } from './Vendas';
import type { Pacote } from '../tipos';

const soDig = (x?: string) => (x ?? '').replace(/\D/g, '');

export default function Clientes({ inicial, cadastrar }: { inicial: string; cadastrar: boolean }) {
  const pode = usePode();
  const [f, setF] = useState({ q: inicial, cliente: '', animal: '', cpf: '', tel: '' });
  const [novo, setNovo] = useState(cadastrar);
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
    return base.filter(({ cliente: c, pets }) => (!nc || normalizar(c.nome).includes(nc)) && (!na || pets.some((p) => normalizar(p.nome).includes(na))) && (!cpf || soDig(c.cpfCnpj).includes(cpf)) && (!tel || soDig(`${c.telefone} ${c.telefone2 ?? ''}`).includes(tel)));
  }, [base, f]);
  const { visiveis, mais } = useLimite(achados);
  const campo = (k: keyof typeof f, r: string, num?: boolean) => <Campo rotulo={r}><input id={`f-${k}`} inputMode={num ? 'numeric' : undefined} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Campo>;
  return (
    <div className="pagina">
      <Cabecalho titulo="Listar clientes" sub={`${achados.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} cliente(s)`}>
        <button className="btn btn-sucesso" onClick={() => setNovo(true)}><UserPlus size={17} /> Cadastrar cliente</button>
      </Cabecalho>
      <div className="form-filtro">{campo('q', 'Busca geral')}{campo('cliente', 'Nome do cliente')}{campo('animal', 'Nome do animal')}{campo('cpf', 'CPF / CNPJ', true)}{campo('tel', 'Celular', true)}</div>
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
      {novo && <ClienteForm onFechar={() => setNovo(false)} onSalvo={(c, p) => ir(p ? `/pet/${p.id}` : `/cliente/${c.id}`)} />}
    </div>
  );
}

export function ClienteFicha({ id }: { id: string }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const confirmar = useConfirmar();
  const c = useMapa('clientes').get(id);
  const pets = useLista('pets').filter((p) => p.clienteId === id);
  const todasVendas = useLista('vendas');
  const vendas = useMemo(() => todasVendas.filter((v) => v.clienteId === id).sort((a, b) => b.data.localeCompare(a.data)), [todasVendas, id]);
  const agenda = useLista('agendamentos').filter((a) => a.clienteId === id).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const pacotes = useLista('pacotes').filter((p) => p.clienteId === id && !p.cancelado);
  const { visiveis, mais } = useLimite(vendas, 20);
  const [modal, setModal] = useState<'editar' | 'pet' | 'agenda' | null>(null);
  const [usar, setUsar] = useState<Pacote | null>(null);
  if (!c) return <div className="pagina"><Vazio titulo="Cliente não encontrado" acao={<a className="btn btn-primario" href="#/clientes">Ver clientes</a>} /></div>;
  const aberto = contasReceber(vendas);
  const finalizadas = vendas.filter((v) => v.status === 'finalizada');
  const nomePet = (pid?: string) => pets.find((p) => p.id === pid)?.nome ?? '';

  const excluir = async () => {
    if (vendas.some((v) => v.status === 'finalizada')) return toast('Este cliente tem vendas registradas e não pode ser excluído', 'erro');
    if (!(await confirmar({ titulo: `Excluir ${c.nome}?`, texto: 'O cadastro do cliente e dos pets sai das listas. Use só para cadastros errados ou de teste.', botao: 'Excluir', perigo: true }))) return;
    gravar([{ colecao: 'clientes', dados: c, excluir: true }, ...pets.map((p) => ({ colecao: 'pets' as const, dados: p, excluir: true }))]);
    ir('/clientes');
  };

  return (
    <div className="pagina">
      <Cabecalho titulo={c.nome} sub={[c.cpfCnpj, c.email, [c.logradouro, c.numero, c.bairro, c.cidade].filter(Boolean).join(', ')].filter(Boolean).join(' • ') || 'Cadastro sem documento e endereço'}>
        {c.telefone && <a className="btn btn-secundario" href={`tel:${c.telefone.replace(/\D/g, '')}`}><Phone size={16} /> {c.telefone}</a>}
        <BotaoZap telefone={c.telefone} texto={`Olá, ${c.nome.split(' ')[0]}! Aqui é da ${db.config.clinica}.`} />
        <button className="btn btn-secundario" onClick={() => setModal('editar')}><Pencil size={16} /> Editar</button>
        {pode.gerir && <button className="btn-icone perigo" onClick={excluir} title="Excluir cliente" aria-label="Excluir cliente"><Trash2 size={18} /></button>}
      </Cabecalho>
      {c.obs && <div className="alerta-box info"><span>{c.obs}</span></div>}
      {aberto.length > 0 && <div className="alerta-box"><span><b>{moeda(soma(aberto.map((x) => x.pagamento.valor)))}</b> em aberto em {aberto.length} parcela(s): {aberto.slice(0, 4).map((x) => `${moeda(x.pagamento.valor)} para ${fmtDia(x.pagamento.vencimento)}`).join(' • ')}</span></div>}

      <div className="acoes">
        {pode.vender && <button className="btn btn-sucesso" onClick={() => ir(`/venda/nova?cliente=${c.id}`)}><ShoppingCart size={16} /> Registrar ticket</button>}
        <button className="btn btn-secundario" onClick={() => setModal('agenda')}><CalendarPlus size={16} /> Agendar</button>
        <button className="btn btn-secundario" onClick={() => setModal('pet')}><Plus size={16} /> Cadastrar animal</button>
      </div>

      <h2>Animais</h2>
      {pets.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Animal</th><th>Espécie e raça</th><th>Idade</th><th>Peso</th><th>Gerenciar</th></tr></thead><tbody>{pets.map((p) => (
        <tr key={p.id}><td><a className="bt-animal" href={`#/pet/${p.id}`}><IconePet especie={p.especie} size={13} /> {p.nome}{p.obitoEm && ' †'}</a></td><td>{[ESPECIES[p.especie], p.raca].filter(Boolean).join(', ')}</td><td>{idadeTexto(p.nascimento) || '—'}</td><td>{p.pesos.length ? `${p.pesos[p.pesos.length - 1].kg.toLocaleString('pt-BR')} kg` : '—'}</td>
          <td><div className="acoes-linha">{pode.vender && !p.obitoEm && <a className="btn btn-sm btn-sucesso" href={`#/pet/${p.id}/ticket`}>Registrar ticket</a>}<a className="btn btn-sm btn-primario" href={`#/pet/${p.id}`}>Abrir ficha</a></div></td></tr>))}</tbody></table></div> : <p className="muted">Nenhum animal cadastrado.</p>}

      {pacotes.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo">Pacotes</h2>
          <div className="lista-simples">{pacotes.map((p) => (
            <div key={p.id} className="item-simples"><span className="flex1"><b>{p.nome}</b> {nomePet(p.petId)} — {p.usos.length} de {p.sessoes} usada(s) • comprado em {fmtDia(p.data)}</span>
              {p.usos.length < p.sessoes ? <button className="btn btn-sm btn-secundario" onClick={() => setUsar(p)}>Usar uma sessão</button> : <Badge>Concluído</Badge>}</div>
          ))}</div>
        </section>
      )}

      {pode.vender && <><div className="secao-cab"><h2>Financeiro</h2><span className="muted">{finalizadas.length} ticket(s) fechado(s), {moeda(soma(finalizadas.map(totalVenda)))}</span></div>
        {vendas.length ? <TabelaTickets vendas={visiveis} semCliente /> : <p className="muted">Nenhum ticket registrado.</p>}{mais}</>}

        <section className="cartao">
          <h2 className="cartao-titulo">Agendamentos</h2>
          <div className="lista-simples">
            {agenda.slice(0, 12).map((a) => <div key={a.id} className="item-simples"><span className="flex1"><b>{fmtDataHora(a.inicio)}</b> {TIPOS_AGENDA[a.tipo].r} {nomePet(a.petId)}</span><Badge tom={STATUS_AGENDA[a.status].tom}>{STATUS_AGENDA[a.status].r}</Badge></div>)}
            {!agenda.length && <p className="muted">Nenhum horário.</p>}
          </div>
        </section>
      <small className="muted">Cliente desde {fmtDia(c.criadoEm)}. Formas de pagamento usadas: {[...new Set(finalizadas.flatMap((v) => v.pagamentos.map((p) => FORMAS[p.forma])))].join(', ') || '—'}.</small>

      {modal === 'editar' && <ClienteForm existente={c} onFechar={() => setModal(null)} />}
      {modal === 'pet' && <PetForm clienteId={c.id} onFechar={() => setModal(null)} />}
      {modal === 'agenda' && <AgendaForm inicial={{ clienteId: c.id, petId: pets.filter((p) => !p.obitoEm).length === 1 ? pets.find((p) => !p.obitoEm)!.id : undefined }} onFechar={() => setModal(null)} />}
      <Modal aberto={!!usar} onFechar={() => setUsar(null)} titulo="Usar uma sessão do pacote" rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setUsar(null)}>Cancelar</button><button className="btn btn-primario" onClick={() => {
        gravar({ colecao: 'pacotes', dados: { ...usar!, usos: [...usar!.usos, { id: novoId(), data: new Date().toISOString(), por: eu }] } });
        toast('Sessão registrada'); setUsar(null);
      }}>Confirmar uso hoje</button></>}>
        {usar && <><p className="sem-margem"><b>{usar.nome}</b>: restam {usar.sessoes - usar.usos.length} sessão(ões).</p>{usar.usos.map((u) => <small key={u.id} className="bloco muted">Usada em {fmtDia(dia(u.data))} ({u.por})</small>)}</>}
      </Modal>
    </div>
  );
}
