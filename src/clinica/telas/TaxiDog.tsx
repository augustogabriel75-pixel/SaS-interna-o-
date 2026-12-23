import { useMemo, useState } from 'react';
import { MapPin, Pencil, Plus, Printer, Receipt } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Campo, Chips, Modal, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { BotaoZap, Cabecalho, Num, opcoes, SeletorCliente, SelProfissional, useUsuario } from '../comum';
import { cobrancaTaxi, enderecoDe, horaTransporte, novoTransporte, origemTaxi, proximoStatus, servicoTaxi } from '../planos';
import { usePlanos } from '../usoPlano';
import { dia, fmtDia, lancarNoTicket, moeda, soma, somaDias } from '../regras';
import type { Operacao, Transporte } from '../tipos';
import { itemDe } from './Vendas';

export const TIPOS_TAXI: Record<Transporte['tipo'], string> = { ida_volta: 'Buscar e levar', buscar: 'Só buscar', levar: 'Só levar' };
export const STATUS_TAXI: Record<Transporte['status'], { r: string; tom: 'neutro' | 'info' | 'roxo' | 'alerta' | 'ok' }> = {
  agendado: { r: 'Agendado', tom: 'neutro' }, buscando: { r: 'Indo buscar', tom: 'info' }, na_clinica: { r: 'Na clínica', tom: 'alerta' }, levando: { r: 'Indo levar', tom: 'info' }, concluido: { r: 'Concluído', tom: 'ok' }, cancelado: { r: 'Cancelado', tom: 'neutro' },
};
const PASSO: Partial<Record<Transporte['status'], string>> = { buscando: 'Sair para buscar', na_clinica: 'Chegou à clínica', levando: 'Sair para levar', concluido: 'Concluir' };
const mapa = (e: string, cidade?: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([e, cidade && !e.includes(cidade) && cidade].filter(Boolean).join(', '))}`;

export default function TaxiDog({ dataInicial }: { dataInicial?: string }) {
  const { gravar } = useDados();
  const { db, agora } = useStore();
  const g = useGestao();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const confirmar = useConfirmar();
  const { aplicar } = usePlanos();
  const todos = useLista('transportes');
  const vendas = useLista('vendas');
  const produtos = useLista('produtos');
  const clientes = useMapa('clientes');
  const pets = useMapa('pets');
  const hoje = dia(agora);
  const [data, setData] = useState(dataInicial ?? hoje);
  const [form, setForm] = useState<Partial<Transporte> | null>(null);
  const doDia = useMemo(() => todos.filter((t) => t.data === data).sort((a, b) => Number(['concluido', 'cancelado'].includes(a.status)) - Number(['concluido', 'cancelado'].includes(b.status)) || horaTransporte(a).localeCompare(horaTransporte(b))), [todos, data]);
  const validos = doDia.filter((t) => t.status !== 'cancelado');
  const esquecidos = todos.filter((t) => t.data < hoje && !['concluido', 'cancelado'].includes(t.status));

  const cobrar = (t: Transporte) => {
    const c = clientes.get(t.clienteId);
    if (!c) return toast('Cliente não encontrado', 'erro');
    if (!t.petId) return toast('Escolha o animal da viagem para cobrar no ticket dele', 'erro');
    const quando = new Date().toISOString();
    const { produto, novo } = servicoTaxi(produtos, quando);
    const ops: Operacao[] = novo ? [{ colecao: 'produtos', dados: { ...produto, preco: t.valor } }] : [];
    ops.push({ colecao: 'vendas', dados: aplicar(lancarNoTicket(vendas, c, t.petId, [itemDe(produto, { preco: t.valor, origem: origemTaxi(t.id), profissional: t.motorista })], eu, quando)) });
    gravar(ops);
    toast('Taxi Dog lançado no ticket do animal');
  };
  const imprimir = () => imprimirDocumento(`Taxi Dog — ${fmtDia(data)}`, `<h2>Taxi Dog de ${fmtDia(data)}</h2><table><tr><th>Buscar</th><th>Levar</th><th>Animal</th><th>Cliente</th><th>Endereço</th><th>Motorista</th></tr>${validos.map((t) => { const c = clientes.get(t.clienteId); return `<tr><td>${t.tipo !== 'levar' ? t.horaBusca ?? '—' : '—'}</td><td>${t.tipo !== 'buscar' ? t.horaEntrega ?? '—' : '—'}</td><td>${textoParaHtml(pets.get(t.petId ?? '')?.nome ?? '—')}</td><td>${textoParaHtml(`${c?.nome ?? ''} ${c?.telefone ?? ''}`)}</td><td>${textoParaHtml(`${t.endereco}${t.obs ? ` (${t.obs})` : ''}`)}</td><td>${textoParaHtml(t.motorista ?? '')}</td></tr>`; }).join('')}</table>`, db.config);

  return (
    <div className="pagina">
      <Cabecalho titulo="Taxi Dog" sub={`${validos.length} viagem(ns) em ${fmtDia(data)}${pode.vender ? `, ${moeda(soma(validos.map((t) => t.valor)))}` : ''}`}>
        {validos.length > 0 && <button className="btn btn-secundario" onClick={imprimir}><Printer size={16} /> Imprimir roteiro</button>}
        <button className="btn btn-sucesso" onClick={() => setForm({ data })}><Plus size={17} /> Nova viagem</button>
      </Cabecalho>
      <div className="agenda-barra"><div className="acoes"><div className="grupo-bt"><button onClick={() => setData(somaDias(data, -1))}>Anterior</button><button onClick={() => setData(somaDias(data, 1))}>Próximo</button></div><button className="bt-claro" onClick={() => setData(hoje)}>Hoje</button><input type="date" className="input-data" aria-label="Ir para a data" value={data} onChange={(e) => e.target.value && setData(e.target.value)} /></div></div>
      {esquecidos.length > 0 && <div className="alerta-box"><span>{esquecidos.length} viagem(ns) de dias anteriores sem concluir: {[...new Set(esquecidos.map((t) => t.data))].sort().slice(-5).map((d) => <button key={d} className="link" onClick={() => setData(d)}>{fmtDia(d)} </button>)}</span></div>}
      {!doDia.length ? <p className="aviso-vazio">Nenhuma viagem nesta data</p> : <div className="tabela-wrap"><table className="tabela tabela-taxi"><thead><tr><th>Buscar</th><th>Levar</th><th>Animal</th><th>Endereço</th><th>Motorista</th>{pode.vender && <th className="num">Valor</th>}<th>Situação</th><th>Gerenciar</th></tr></thead><tbody>
        {doDia.map((t) => {
          const c = clientes.get(t.clienteId); const p = pets.get(t.petId ?? ''); const prox = proximoStatus(t); const v = cobrancaTaxi(t.id, vendas); const s = STATUS_TAXI[t.status];
          const levar = ['na_clinica', 'levando', 'concluido'].includes(t.status) || t.tipo === 'levar';
          return (
            <tr key={t.id} className={t.status === 'cancelado' ? 'apagado' : ''}>
              <td data-r="Buscar"><b>{t.tipo !== 'levar' ? t.horaBusca || '—' : '—'}</b></td><td data-r="Levar"><b>{t.tipo !== 'buscar' ? t.horaEntrega || '—' : '—'}</b></td>
              <td data-r="Animal">{p ? <a href={`#/pet/${p.id}`}>{p.nome}</a> : '—'}<small className="bloco muted">{c?.nome}</small></td>
              <td className="td-endereco" data-r="Endereço">{t.endereco ? <a href={mapa(t.endereco, c?.cidade)} target="_blank" rel="noreferrer"><MapPin size={14} /> {t.endereco}</a> : <span className="txt-perigo">Sem endereço</span>}{t.obs && <small className="bloco muted">{t.obs}</small>}</td>
              <td data-r="Motorista">{t.motorista ?? '—'}</td>
              {pode.vender && <td className="num" data-r="Valor">{moeda(t.valor)}{v ? <small className="bloco"><a href={`#/venda/${v.id}`}>ticket nº {v.numero ?? '…'}</a></small> : t.status !== 'cancelado' && t.valor > 0 && <small className="bloco txt-alerta">não cobrado</small>}</td>}
              <td data-r="Situação"><Badge tom={s.tom}>{s.r}</Badge></td>
              <td><div className="acoes-linha">
                {prox && <button className="btn btn-sm btn-primario" onClick={() => gravar({ colecao: 'transportes', dados: { ...t, status: prox } })}>{PASSO[prox]}</button>}
                {['buscando', 'levando'].includes(t.status) && <BotaoZap telefone={c?.telefone} bloqueado={c?.naoContatar} rotulo="Avisar" texto={preencher(g.mensagens.taxi, { tutor: c?.nome.split(' ')[0], pet: p?.nome ?? 'seu pet', clinica: db.config.clinica, item: levar ? 'levar' : 'buscar', data: fmtDia(t.data), hora: horaTransporte(t) })} />}
                {pode.vender && !v && t.status !== 'cancelado' && t.valor > 0 && <button className="btn btn-sm btn-sucesso" onClick={() => cobrar(t)}><Receipt size={14} /> Cobrar</button>}
                <button className="btn-icone" aria-label={`Editar viagem de ${p?.nome ?? c?.nome ?? ''}`} title="Editar" onClick={() => setForm(t)}><Pencil size={16} /></button>
              </div></td>
            </tr>);
        })}
      </tbody></table></div>}
      {form && <TaxiForm inicial={form} onFechar={() => setForm(null)} onCancelar={async (t) => {
        const v = cobrancaTaxi(t.id, vendas);
        if (!(await confirmar({ titulo: 'Cancelar esta viagem?', texto: v ? `Ela já está no ticket nº ${v.numero ?? '…'}: tire o item de lá também.` : undefined, botao: 'Cancelar viagem', perigo: true }))) return;
        gravar({ colecao: 'transportes', dados: { ...t, status: 'cancelado' } }); setForm(null);
        if (v?.status === 'aberta') ir(`/venda/${v.id}`);
      }} />}
    </div>
  );
}

function TaxiForm({ inicial, onFechar, onCancelar }: { inicial: Partial<Transporte>; onFechar: () => void; onCancelar: (t: Transporte) => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const clientes = useMapa('clientes');
  const produtos = useLista('produtos');
  const [f, setF] = useState<Partial<Transporte>>(() => ({ tipo: 'ida_volta', data: dia(), valor: servicoTaxi(produtos, '').produto.preco, ...inicial }));
  const set = (x: Partial<Transporte>) => setF((a) => ({ ...a, ...x }));
  const salvar = () => {
    if (!f.clienteId) return toast('Escolha o cliente', 'erro');
    if (!f.data) return toast('Informe a data', 'erro');
    if (!f.endereco?.trim()) return toast('Informe o endereço', 'erro');
    const t = { ...f, endereco: f.endereco.trim(), horaBusca: f.tipo !== 'levar' ? f.horaBusca || undefined : undefined, horaEntrega: f.tipo !== 'buscar' ? f.horaEntrega || undefined : undefined, obs: f.obs?.trim() || undefined } as Transporte;
    gravar({ colecao: 'transportes', dados: f.id ? t : novoTransporte(t, new Date().toISOString()) });
    toast(f.id ? 'Viagem atualizada' : 'Viagem marcada');
    onFechar();
  };
  const finalizada = f.status === 'cancelado' || f.status === 'concluido';
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Editar viagem' : 'Nova viagem do Taxi Dog'} rodape={<>{f.id && !finalizada ? <button className="btn btn-perigo" onClick={() => onCancelar(f as Transporte)}>Cancelar viagem</button> : null}<span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Fechar</button><button id="btn-salvar-taxi" className="btn btn-primario" onClick={salvar}>Salvar viagem</button></>}>
      <div className="grade-form g3">
        <div className="campo span-3"><span className="campo-rotulo">Cliente e animal *</span><SeletorCliente clienteId={f.clienteId} petId={f.petId} onChange={(c, p) => set({ clienteId: c?.id, petId: p?.id, ...(c?.id !== f.clienteId && { endereco: enderecoDe(c) }) })} /></div>
        <Campo rotulo="Viagem" span={3}><Chips<Transporte['tipo']> permitirLimpar={false} valor={f.tipo} onChange={(tipo) => tipo && set({ tipo })} opcoes={opcoes(TIPOS_TAXI)} /></Campo>
        <Campo rotulo="Data *"><input id="tx-data" type="date" value={f.data} onChange={(e) => set({ data: e.target.value })} /></Campo>
        {f.tipo !== 'levar' && <Campo rotulo="Buscar às"><input id="tx-busca" type="time" value={f.horaBusca ?? ''} onChange={(e) => set({ horaBusca: e.target.value })} /></Campo>}
        {f.tipo !== 'buscar' && <Campo rotulo="Levar às"><input id="tx-entrega" type="time" value={f.horaEntrega ?? ''} onChange={(e) => set({ horaEntrega: e.target.value })} /></Campo>}
        <Campo rotulo="Endereço *" span={3} dica={f.clienteId && !enderecoDe(clientes.get(f.clienteId)) ? 'O cadastro do cliente está sem endereço' : undefined}><input id="tx-endereco" value={f.endereco ?? ''} onChange={(e) => set({ endereco: e.target.value })} /></Campo>
        <Campo rotulo="Motorista"><SelProfissional valor={f.motorista} onChange={(motorista) => set({ motorista })} vazio="A definir" /></Campo>
        <Campo rotulo="Valor (R$)"><Num id="tx-valor" casas={2} valor={f.valor} onChange={(valor) => set({ valor })} /></Campo>
        {f.id && <Campo rotulo="Situação"><select value={f.status} onChange={(e) => set({ status: e.target.value as Transporte['status'] })}>{opcoes(STATUS_TAXI).map((o) => <option key={o.v} value={o.v}>{o.r}</option>)}</select></Campo>}
        <Campo rotulo="Observações" span={3}><input value={f.obs ?? ''} placeholder="Ponto de referência, portão, comportamento do animal" onChange={(e) => set({ obs: e.target.value })} /></Campo>
      </div>
    </Modal>
  );
}
