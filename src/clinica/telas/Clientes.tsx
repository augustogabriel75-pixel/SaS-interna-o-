import { useMemo, useState } from 'react';
import { CalendarPlus, PawPrint, Pencil, Phone, Plus, ShoppingCart, Trash2, UserPlus, Users } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtDataHora } from '../../utils/format';
import { useDados, useLista, useMapa } from '../dados';
import { avatarDe, BotaoZap, Cabecalho, CampoBusca, ESPECIES, FORMAS, IconePet, SITUACAO, STATUS_AGENDA, TIPOS_AGENDA, useBuscaClientes, useLimite, useUsuario } from '../comum';
import { ClienteForm, PetForm } from '../Cadastros';
import { AgendaForm } from './AgendaClinica';
import { contasReceber, dia, fmtDia, idadeTexto, moeda, novoId, saldoVenda, situacaoVenda, soma, totalVenda } from '../regras';
import type { Pacote } from '../tipos';

export default function Clientes() {
  const [q, setQ] = useState('');
  const [novo, setNovo] = useState(false);
  const total = useLista('clientes').length;
  const achados = useBuscaClientes(q, 100_000);
  const { visiveis, mais } = useLimite(achados);
  return (
    <div className="pagina">
      <Cabecalho titulo="Clientes e pets" sub={`${total.toLocaleString('pt-BR')} cliente(s) cadastrado(s)`}>
        <button className="btn btn-primario" onClick={() => setNovo(true)}><UserPlus size={18} /> Novo cliente</button>
      </Cabecalho>
      <div className="filtros cartao"><CampoBusca valor={q} onChange={setQ} placeholder="Tutor, pet, telefone, CPF ou microchip" /></div>
      {!achados.length ? <Vazio icone={<Users size={36} />} titulo={total ? 'Ninguém encontrado' : 'Nenhum cliente ainda'} texto={total ? undefined : 'Cadastre o primeiro ou traga a lista do sistema antigo em Importar dados.'} /> : (
        <div className="cartao tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Tutor</th><th>Contato</th><th>Pets</th></tr></thead>
            <tbody>
              {visiveis.map(({ cliente: c, pets }) => (
                <tr key={c.id} className="clicavel" onClick={() => ir(`/cliente/${c.id}`)}>
                  <td><a href={`#/cliente/${c.id}`}><strong>{c.nome}</strong></a>{c.naoContatar && <small className="bloco muted">Não contatar</small>}</td>
                  <td>{c.telefone || '—'}<small className="bloco muted">{c.email}</small></td>
                  <td><div className="chips">{pets.map((p) => <a key={p.id} className="chip chip-estatico" href={`#/pet/${p.id}`} onClick={(e) => e.stopPropagation()}><IconePet especie={p.especie} size={13} /> {p.nome}{p.obitoEm ? ' †' : ''}</a>)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mais}
      {novo && <ClienteForm onFechar={() => setNovo(false)} onSalvo={(c) => ir(`/cliente/${c.id}`)} />}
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
        {pode.vender && <button className="btn btn-primario" onClick={() => ir(`/venda/nova?cliente=${c.id}`)}><ShoppingCart size={16} /> Nova venda</button>}
        <button className="btn btn-secundario" onClick={() => setModal('agenda')}><CalendarPlus size={16} /> Agendar</button>
        <button className="btn btn-secundario" onClick={() => setModal('pet')}><Plus size={16} /> Novo pet</button>
      </div>

      <div className="grade-equipe">
        {pets.map((p) => (
          <a key={p.id} className="cartao cel-pac cartao-link" href={`#/pet/${p.id}`}>
            <span className={`avatar ${avatarDe(p.especie)}`}><IconePet especie={p.especie} /></span>
            <span><strong>{p.nome}{p.obitoEm && ' †'}</strong><small>{[ESPECIES[p.especie], p.raca, idadeTexto(p.nascimento), p.pesos.length && `${p.pesos[p.pesos.length - 1].kg.toLocaleString('pt-BR')} kg`].filter(Boolean).join(' • ')}</small></span>
          </a>
        ))}
        {!pets.length && <Vazio icone={<PawPrint size={30} />} titulo="Nenhum pet cadastrado" />}
      </div>

      {pacotes.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo">Pacotes</h2>
          <div className="lista-simples">{pacotes.map((p) => (
            <div key={p.id} className="item-simples"><span className="flex1"><b>{p.nome}</b> {nomePet(p.petId)} — {p.usos.length} de {p.sessoes} usada(s) • comprado em {fmtDia(p.data)}</span>
              {p.usos.length < p.sessoes ? <button className="btn btn-sm btn-secundario" onClick={() => setUsar(p)}>Usar uma sessão</button> : <Badge>Concluído</Badge>}</div>
          ))}</div>
        </section>
      )}

      <div className="grade-resumo">
        <section className="cartao">
          <div className="secao-cab"><h2 className="cartao-titulo">Vendas</h2><small className="muted">{finalizadas.length} venda(s) • {moeda(soma(finalizadas.map(totalVenda)))}</small></div>
          <div className="lista-simples">
            {vendas.slice(0, 15).map((v) => { const s = SITUACAO[situacaoVenda(v)]; return (
              <a key={v.id} className="item-simples item-link" href={`#/venda/${v.id}`}><span className="flex1"><b>Nº {v.numero ?? '…'}</b> {fmtDia(v.data)}<small className="bloco muted">{v.itens.map((i) => i.nome).join(', ').slice(0, 80)}</small></span><Badge tom={s.tom}>{s.r}</Badge><b>{moeda(saldoVenda(v) > 0 && v.status === 'finalizada' ? saldoVenda(v) : totalVenda(v))}</b></a>
            ); })}
            {!vendas.length && <p className="muted">Nenhuma venda.</p>}
          </div>
        </section>
        <section className="cartao">
          <h2 className="cartao-titulo">Agendamentos</h2>
          <div className="lista-simples">
            {agenda.slice(0, 12).map((a) => <div key={a.id} className="item-simples"><span className="flex1"><b>{fmtDataHora(a.inicio)}</b> {TIPOS_AGENDA[a.tipo].r} {nomePet(a.petId)}</span><Badge tom={STATUS_AGENDA[a.status].tom}>{STATUS_AGENDA[a.status].r}</Badge></div>)}
            {!agenda.length && <p className="muted">Nenhum horário.</p>}
          </div>
        </section>
      </div>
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
