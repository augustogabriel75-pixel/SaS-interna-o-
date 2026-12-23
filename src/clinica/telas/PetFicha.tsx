import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AlertTriangle, BedDouble, CalendarPlus, Download, FileText, FlaskConical, Paperclip, Pencil, Printer, Scale, Stethoscope, StickyNote, Syringe, Trash2, UserRound } from 'lucide-react';
import { usePode } from '../../auth';
import { NUVEM, supabase } from '../../lib/supabase';
import { assinatura, useStore } from '../../store';
import { Badge, Campo, Chips, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtDataHora } from '../../utils/format';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { avatarDe, BotaoZap, Num, ESPECIES, IconePet, SelProfissional, STATUS_AGENDA, TIPOS_AGENDA, TIPOS_RETORNO, useUsuario } from '../comum';
import { ClienteForm, PetForm } from '../Cadastros';
import Conta from './Conta';
import { Editor, itemDe, TabelaTickets } from './Vendas';
import { AgendaForm } from './AgendaClinica';
import { contasReceber, diasEntre, dia, fmtDia, idadeTexto, lancarNoTicket, moeda, novoId, soma, somaDias, totalVenda, ultimosPorGrupo } from '../regras';
import type { Anexo, Atendimento, Cliente, Documento, Operacao, Pet, Preventivo, TipoDocumento, TipoRetorno } from '../tipos';

const SECOES = [
  ['geral', 'Geral'], ['agendamentos', 'Agendamentos'], ['consultas', 'Consultas'], ['anotacoes', 'Anotações'], ['receituario', 'Receituário'], ['exames', 'Exames / Anexos'], ['vacinas', 'Vacinas'],
  ['vermifugos', 'Vermífugos / Antipulgas'], ['cirurgias', 'Cirurgias'], ['pesagens', 'Pesagens'], ['pacotes', 'Pacotes'], ['documentos', 'Imprimir documentos'], ['internacao', 'Internação'],
] as const;

/** Cabeçalho da ficha: animal e cliente lado a lado e a fileira de botões */
export function MolduraPet({ pet, ativa, children }: { pet: Pet; ativa: string; children: ReactNode }) {
  const pode = usePode();
  const { db } = useStore();
  const cliente = useMapa('clientes').get(pet.clienteId);
  const vendas = useLista('vendas').filter((v) => v.clienteId === pet.clienteId);
  const [modal, setModal] = useState<'animal' | 'cliente' | null>(null);
  const peso = pet.pesos[pet.pesos.length - 1];
  const internado = db.pacientes.find((p) => p.petId === pet.id && p.status === 'internado');
  const devendo = soma(contasReceber(vendas).map((x) => x.pagamento.valor)) + soma(vendas.filter((v) => v.status === 'aberta').map(totalVenda));
  const dado = (r: string, v?: ReactNode) => (v ? <span><b>{r}:</b> {v}</span> : null);
  return (
    <div className="pagina">
      <div className="ficha-cartoes">
        <section className="cartao ficha-cartao">
          <div className={`avatar ficha-foto ${avatarDe(pet.especie)}`}><IconePet especie={pet.especie} size={46} /></div>
          <div className="ficha-dados">
            <h1>{pet.nome} {pet.obitoEm && <Badge>Óbito em {fmtDia(pet.obitoEm)}</Badge>}{internado && <a href={`#/paciente/${internado.id}`}><Badge tom="info"><BedDouble size={12} /> Internado</Badge></a>}</h1>
            <div className="ficha-linha">{dado('Espécie', ESPECIES[pet.especie])}{dado('Raça', pet.raca)}{dado('Sexo', `${pet.sexo === 'macho' ? 'Macho' : 'Fêmea'}${pet.castrado ? (pet.sexo === 'macho' ? ', castrado' : ', castrada') : ''}`)}{dado('Idade', idadeTexto(pet.nascimento))}{dado('Peso', peso && <span className="cp-peso">{peso.kg.toLocaleString('pt-BR')} kg</span>)}{dado('Pelagem', pet.pelagem)}{dado('Microchip', pet.microchip)}</div>
            <button className="link" onClick={() => setModal('animal')}>Editar dados do animal</button>
          </div>
        </section>
        <section className="cartao ficha-cartao">
          <div className="avatar ficha-foto avatar-prof"><UserRound size={46} /></div>
          <div className="ficha-dados">
            <h2><a href={`#/cliente/${pet.clienteId}`}>{cliente?.nome ?? 'Cliente não encontrado'}</a></h2>
            <div className="ficha-linha">{dado('Celular', cliente?.telefone)}{dado('CPF', cliente?.cpfCnpj)}{dado('Endereço', [cliente?.logradouro, cliente?.numero, cliente?.bairro, cliente?.cidade].filter(Boolean).join(', '))}{pode.vender && dado('Financeiro', devendo > 0 ? <b className="txt-perigo">Pendente {moeda(devendo)}</b> : <b className="txt-ok">Liberado</b>)}</div>
            {cliente && <div className="acoes"><button className="link" onClick={() => setModal('cliente')}>Editar dados do cliente</button><BotaoZap telefone={cliente.telefone} texto={`Olá, ${cliente.nome.split(' ')[0]}! Aqui é da ${db.config.clinica}.`} /></div>}
          </div>
        </section>
      </div>
      {(pet.alergias || pet.obs) && <div className="alerta-box"><AlertTriangle size={16} /><span>{pet.alergias && <><b>Alergias:</b> {pet.alergias}. </>}{pet.obs}</span></div>}
      <div className="ficha-botoes">
        <div>{SECOES.map(([k, r]) => <a key={k} href={`#/pet/${pet.id}${k === 'geral' ? '' : `/${k}`}`} className={`bt-ficha ${ativa === k ? 'ativo' : ''}`} aria-current={ativa === k ? 'page' : undefined}>{r}</a>)}</div>
        {pode.vender && <div className="ficha-dir"><a href={`#/pet/${pet.id}/financeiro`} className={`bt-ficha ${ativa === 'financeiro' ? 'ativo' : ''}`}>Financeiro</a><a href={`#/pet/${pet.id}/ticket`} className={`bt-ficha bt-ticket ${ativa === 'ticket' ? 'ativo' : ''}`}>Registrar Ticket</a></div>}
      </div>
      {children}
      {modal === 'animal' && <PetForm clienteId={pet.clienteId} existente={pet} onFechar={() => setModal(null)} />}
      {modal === 'cliente' && cliente && <ClienteForm existente={cliente} onFechar={() => setModal(null)} />}
    </div>
  );
}

export default function PetFicha({ id, aba = 'geral' }: { id: string; aba?: string }) {
  const pode = usePode();
  const pet = useMapa('pets').get(id);
  const cliente = useMapa('clientes').get(pet?.clienteId ?? '');
  if (!pet) return <div className="pagina"><Vazio titulo="Animal não encontrado" acao={<a className="btn btn-primario" href="#/clientes">Listar clientes</a>} /></div>;
  const tela = aba === 'agendamentos' ? <Agendamentos pet={pet} />
    : aba === 'consultas' ? <Atendimentos pet={pet} />
    : aba === 'cirurgias' ? <Atendimentos pet={pet} cirurgia />
    : aba === 'anotacoes' ? <Anotacoes pet={pet} />
    : aba === 'receituario' ? <Documentos pet={pet} cliente={cliente} titulo="Receituário" tipos={['receita']} />
    : aba === 'exames' ? <><Documentos pet={pet} cliente={cliente} titulo="Pedidos de exame" tipos={['exame']} /><Arquivos pet={pet} /></>
    : aba === 'vacinas' ? <Vacinas pet={pet} cliente={cliente} />
    : aba === 'vermifugos' ? <Vacinas pet={pet} cliente={cliente} outros />
    : aba === 'pesagens' ? <Pesos pet={pet} />
    : aba === 'pacotes' ? <Pacotes pet={pet} />
    : aba === 'documentos' ? <Documentos pet={pet} cliente={cliente} titulo="Atestados, termos e outros documentos" tipos={['atestado', 'termo', 'outro']} />
    : aba === 'internacao' ? <Internacoes pet={pet} />
    : aba === 'financeiro' && pode.vender ? <FinanceiroPet pet={pet} />
    : aba === 'ticket' && pode.vender ? <RegistrarTicket pet={pet} />
    : null;
  return <MolduraPet pet={pet} ativa={tela ? aba : 'geral'}>{tela ?? <Prontuario pet={pet} />}</MolduraPet>;
}

// ───────── Ticket
function RegistrarTicket({ pet }: { pet: Pet }) {
  const vendas = useLista('vendas');
  const mapa = useMapa('vendas');
  const abertoDe = () => vendas.find((v) => v.status === 'aberta' && v.petId === pet.id && !v.internacaoId)?.id;
  // escolhido ao abrir a tela: um ticket pendente continua de onde parou
  const [alvo, setAlvo] = useState(() => ({ id: abertoDe(), n: 0 }));
  return <Editor key={`${alvo.id}-${alvo.n}`} naFicha existente={alvo.id ? mapa.get(alvo.id) : undefined} clienteId={pet.clienteId} petId={pet.id} onNovo={() => setAlvo({ id: undefined, n: alvo.n + 1 })} />;
}

function FinanceiroPet({ pet }: { pet: Pet }) {
  const vendas = useLista('vendas').filter((v) => v.clienteId === pet.clienteId && (v.petId === pet.id || v.itens.some((i) => i.petId === pet.id))).sort((a, b) => b.data.localeCompare(a.data));
  return <div className="aba-conteudo"><div className="secao-cab"><h2>Financeiro - Tickets de {pet.nome}</h2><a className="link" href={`#/cliente/${pet.clienteId}`}>Exibir todos os tickets do cliente</a></div>{vendas.length ? <TabelaTickets vendas={vendas} semCliente /> : <p className="muted">Nenhum ticket registrado.</p>}</div>;
}

// ───────── Agendamentos, pacotes, internações e anotações
function Agendamentos({ pet }: { pet: Pet }) {
  const lista = useLista('agendamentos').filter((a) => a.petId === pet.id).sort((a, b) => b.inicio.localeCompare(a.inicio));
  const [form, setForm] = useState(false);
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>Agendamentos</h2><button className="btn btn-sucesso" onClick={() => setForm(true)}><CalendarPlus size={16} /> Registrar agendamento</button></div>
      {lista.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Tipo</th><th>Profissional</th><th>Situação</th><th>Observações</th></tr></thead><tbody>{lista.map((a) => <tr key={a.id}><td>{fmtDataHora(a.inicio)}</td><td>{TIPOS_AGENDA[a.tipo].r}</td><td>{a.profissional ?? '—'}</td><td><b className={`txt-${STATUS_AGENDA[a.status].tom}`}>{STATUS_AGENDA[a.status].r}</b></td><td>{a.obs}</td></tr>)}</tbody></table></div> : <p className="muted">Nenhum agendamento.</p>}
      {form && <AgendaForm inicial={{ clienteId: pet.clienteId, petId: pet.id }} onFechar={() => setForm(false)} />}
    </div>
  );
}

function Pacotes({ pet }: { pet: Pet }) {
  const { gravar } = useDados();
  const pode = usePode();
  const eu = useUsuario();
  const confirmar = useConfirmar();
  const lista = useLista('pacotes').filter((p) => p.clienteId === pet.clienteId && (!p.petId || p.petId === pet.id) && !p.cancelado);
  return (
    <div className="aba-conteudo"><h2>Pacotes de serviços</h2>
      {lista.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Pacote</th><th>Comprado em</th><th>Usadas</th><th>Gerenciar</th></tr></thead><tbody>{lista.map((p) => (
        <tr key={p.id}><td><b>{p.nome}</b>{p.usos.length > 0 && <small className="bloco muted">Usos: {p.usos.map((u) => fmtDia(dia(u.data))).join(', ')}</small>}</td><td>{fmtDia(p.data)}</td><td>{p.usos.length} de {p.sessoes}</td>
          <td>{p.usos.length >= p.sessoes ? <span className="muted">Concluído</span> : pode.vender && <button className="btn btn-sm btn-primario" onClick={async () => (await confirmar({ titulo: `Usar uma sessão de ${p.nome}?`, texto: `Vão restar ${p.sessoes - p.usos.length - 1}.`, botao: 'Registrar uso' })) && gravar({ colecao: 'pacotes', dados: { ...p, usos: [...p.usos, { id: novoId(), data: new Date().toISOString(), por: eu }] } })}>Usar uma sessão</button>}</td></tr>))}</tbody></table></div> : <p className="muted">Nenhum pacote. Eles aparecem aqui quando um serviço em pacote é vendido.</p>}
    </div>
  );
}

function Internacoes({ pet }: { pet: Pet }) {
  const pode = usePode();
  const { db } = useStore();
  const lista = db.pacientes.filter((p) => p.petId === pet.id).sort((a, b) => b.dataEntrada.localeCompare(a.dataEntrada));
  const atual = lista.find((p) => p.status === 'internado');
  const [conta, setConta] = useState(atual?.id);
  const escolhida = lista.find((p) => p.id === conta);
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>Internação</h2>{pode.internar && !atual && ['canina', 'felina'].includes(pet.especie) && <a className="btn btn-sucesso" href={`#/internar?pet=${pet.id}`}><BedDouble size={16} /> Internar</a>}</div>
      {lista.length ? <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Entrada</th><th>Saída</th><th>Motivo</th><th>Gerenciar</th></tr></thead><tbody>{lista.map((p) => <tr key={p.id}><td>{fmtDataHora(p.dataEntrada)}</td><td>{p.status === 'internado' ? <b className="txt-info">Internado</b> : p.alta ? fmtDataHora(p.alta.data) : '—'}</td><td>{p.diagnosticos.join(', ') || p.queixa}</td><td><div className="acoes"><a className="btn btn-sm btn-primario" href={`#/paciente/${p.id}`}>Abrir internação</a>{pode.vender && <button className="btn btn-sm btn-secundario" onClick={() => setConta(conta === p.id ? undefined : p.id)}>Conta</button>}</div></td></tr>)}</tbody></table></div> : <p className="muted">Nunca foi internado.</p>}
      {escolhida && pode.vender && <Conta key={escolhida.id} p={escolhida} />}
    </div>
  );
}

function Anotacoes({ pet }: { pet: Pet }) {
  const { gravar } = useDados();
  const pode = usePode();
  const eu = useUsuario();
  const confirmar = useConfirmar();
  const [texto, setTexto] = useState('');
  const lista = useLista('documentos').filter((d) => d.petId === pet.id && d.tipo === 'anotacao').sort((a, b) => b.data.localeCompare(a.data));
  return (
    <div className="aba-conteudo"><h2>Anotações</h2>
      <Campo rotulo="Nova anotação"><textarea id="nota-texto" rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} /></Campo>
      <button className="btn btn-sucesso alinha-inicio" disabled={!texto.trim()} onClick={() => { gravar({ colecao: 'documentos', dados: { id: novoId(), clienteId: pet.clienteId, petId: pet.id, tipo: 'anotacao', titulo: 'Anotação', texto: texto.trim(), data: new Date().toISOString(), autor: eu } }); setTexto(''); }}>Cadastrar anotação</button>
      {lista.length > 0 && <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Anotação</th><th>Por</th><th /></tr></thead><tbody>{lista.map((d) => <tr key={d.id}><td>{fmtDataHora(d.data)}</td><td className="pre">{d.texto}</td><td>{d.autor}</td><td>{pode.gerir && <button className="btn-icone perigo" aria-label="Excluir anotação" onClick={async () => (await confirmar({ titulo: 'Excluir esta anotação?', botao: 'Excluir', perigo: true })) && gravar({ colecao: 'documentos', dados: d, excluir: true })}><Trash2 size={15} /></button>}</td></tr>)}</tbody></table></div>}
    </div>
  );
}

function Atendimentos({ pet, cirurgia }: { pet: Pet; cirurgia?: boolean }) {
  const pode = usePode();
  const lista = useLista('atendimentos').filter((a) => a.petId === pet.id && (a.tipo === 'Cirurgia') === !!cirurgia).sort((a, b) => b.data.localeCompare(a.data));
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>{cirurgia ? 'Cirurgias' : 'Consultas'}</h2>{pode.atender && <a className="btn btn-sucesso" href={`#/atender/${pet.id}${cirurgia ? '?tipo=Cirurgia' : ''}`}><Stethoscope size={16} /> {cirurgia ? 'Registrar cirurgia' : 'Registrar consulta'}</a>}</div>
      {lista.length ? <div className="timeline">{lista.map((a, i) => <ItemAtendimento key={a.id} a={a} pet={pet} aberto={i === 0} />)}</div> : <p className="muted">Nada registrado ainda.</p>}
    </div>
  );
}

const linha = (r: string, v?: string | number) => (v ? <p className="sem-margem pre"><b>{r}:</b> {v}</p> : null);

export function atendimentoHtml(a: Atendimento, pet: Pet, cliente: Cliente | undefined, assin: string) {
  const s = (t: string, v?: string) => (v ? `<h3>${t}</h3><div>${textoParaHtml(v)}</div>` : '');
  const params = [a.peso && `Peso ${a.peso} kg`, a.temperatura && `T ${a.temperatura} °C`, a.fc && `FC ${a.fc} bpm`, a.fr && `FR ${a.fr} mpm`, a.mucosas && `Mucosas ${a.mucosas}`, a.hidratacao && `Hidratação ${a.hidratacao}`].filter(Boolean).join(' • ');
  return `<h2>${textoParaHtml(a.tipo)}</h2>${cabecalhoPet(pet, cliente)}${s('Queixa', a.queixa)}${s('Anamnese', a.anamnese)}${s('Exame físico', [params, a.exameFisico].filter(Boolean).join('\n'))}${s('Diagnóstico', a.diagnosticos.join(', '))}${s('Exames solicitados', a.exames)}${s('Conduta', a.conduta)}${s('Retorno', a.retornoEm && fmtDia(a.retornoEm))}<div class="assin"><div>${textoParaHtml(assin).replace(' — ', '<br>')}</div></div>`;
}
export const cabecalhoPet = (pet: Pet, c?: Cliente) => `<div class="grade"><div><b>Paciente:</b> ${textoParaHtml(pet.nome)}</div><div><b>Tutor:</b> ${textoParaHtml(c?.nome ?? '')}</div><div><b>Espécie/raça:</b> ${ESPECIES[pet.especie]} • ${textoParaHtml(pet.raca)}</div><div><b>Telefone:</b> ${textoParaHtml(c?.telefone ?? '')}</div><div><b>Sexo/idade:</b> ${pet.sexo === 'macho' ? 'Macho' : 'Fêmea'}${pet.nascimento ? ` • ${idadeTexto(pet.nascimento)}` : ''}</div><div><b>Peso:</b> ${pet.pesos.length ? `${pet.pesos[pet.pesos.length - 1].kg.toLocaleString('pt-BR')} kg` : '—'}</div></div>`;

function ItemAtendimento({ a, pet, aberto }: { a: Atendimento; pet: Pet; aberto?: boolean }) {
  const { db } = useStore();
  const { gravar } = useDados();
  const pode = usePode();
  const confirmar = useConfirmar();
  const cliente = useMapa('clientes').get(pet.clienteId);
  return (
    <details className="tl-item" style={cor('atendimento')} open={aberto}>
      <summary className="tl-cab"><b>{fmtDataHora(a.data)}</b><span className="tl-tipo">{a.tipo}</span><span className="muted">{a.veterinario}</span>{a.diagnosticos.length > 0 && <span>{a.diagnosticos.join(', ')}</span>}</summary>
      <div className="tl-corpo">
        {linha('Queixa', a.queixa)}{linha('Anamnese', a.anamnese)}
        {linha('Parâmetros', [a.peso && `${a.peso.toLocaleString('pt-BR')} kg`, a.temperatura && `${a.temperatura.toLocaleString('pt-BR')} °C`, a.fc && `FC ${a.fc}`, a.fr && `FR ${a.fr}`, a.mucosas && `mucosas ${a.mucosas}`, a.hidratacao && `hidratação ${a.hidratacao}`].filter(Boolean).join(' • '))}
        {linha('Exame físico', a.exameFisico)}{linha('Exames solicitados', a.exames)}{linha('Conduta', a.conduta)}{linha('Retorno', a.retornoEm && fmtDia(a.retornoEm))}
        <div className="acoes">
          <button className="btn btn-sm btn-secundario" onClick={() => imprimirDocumento(`${a.tipo} — ${pet.nome}`, atendimentoHtml(a, pet, cliente, assinatura(db.config, a.veterinario)), db.config)}><Printer size={14} /> Imprimir</button>
          {pode.atender && <button className="btn btn-sm btn-secundario" onClick={() => ir(`/atender/${pet.id}?editar=${a.id}`)}><Pencil size={14} /> Editar</button>}
          {pode.gerir && <button className="btn-icone perigo" aria-label="Excluir atendimento" onClick={async () => (await confirmar({ titulo: 'Excluir este atendimento?', botao: 'Excluir', perigo: true })) && gravar({ colecao: 'atendimentos', dados: a, excluir: true })}><Trash2 size={15} /></button>}
        </div>
      </div>
    </details>
  );
}

const TIPOS_LINHA = {
  atendimento: { r: 'Atendimento', i: Stethoscope, c: '#0369a1' }, prevencao: { r: 'Vacina e prevenção', i: Syringe, c: '#15803d' }, documento: { r: 'Receita e documento', i: FileText, c: '#7c3aed' }, arquivo: { r: 'Exame', i: FlaskConical, c: '#0f766e' },
  peso: { r: 'Peso', i: Scale, c: '#b45309' }, anotacao: { r: 'Anotação', i: StickyNote, c: '#57534e' }, internacao: { r: 'Internação', i: BedDouble, c: '#be123c' },
};
type TipoLinha = keyof typeof TIPOS_LINHA;
const cor = (t: TipoLinha) => ({ '--cor': TIPOS_LINHA[t].c }) as CSSProperties;

/** Linha do tempo com tudo o que aconteceu com o animal; os ícones ligam e desligam cada tipo */
function Prontuario({ pet }: { pet: Pet }) {
  const { db } = useStore();
  const [fora, setFora] = useState<TipoLinha[]>([]);
  const atend = useLista('atendimentos').filter((a) => a.petId === pet.id).sort((a, b) => b.data.localeCompare(a.data));
  const docs = useLista('documentos').filter((d) => d.petId === pet.id);
  const prev = useLista('preventivos').filter((d) => d.petId === pet.id && !d.cancelado);
  const arqs = useLista('anexos').filter((d) => d.petId === pet.id);
  const simples = (tipo: TipoLinha, id: string, data: string, quando: string, corpo: ReactNode) => ({ tipo, data, el: <div className="tl-item" style={cor(tipo)} key={id}><div className="tl-cab"><b>{quando}</b><span className="tl-tipo">{TIPOS_LINHA[tipo].r}</span>{corpo}</div></div> });
  const eventos = [
    ...atend.map((a, i) => ({ tipo: 'atendimento' as TipoLinha, data: a.data, el: <ItemAtendimento key={a.id} a={a} pet={pet} aberto={i === 0} /> })),
    ...db.pacientes.filter((p) => p.petId === pet.id).map((p) => simples('internacao', p.id, p.dataEntrada, fmtDataHora(p.dataEntrada), <><a href={`#/pet/${pet.id}/internacao`}>{p.diagnosticos.join(', ') || p.queixa || 'Ver'}</a><span className="muted">{p.status === 'internado' ? 'em andamento' : p.alta ? `saída em ${fmtDia(p.alta.data)}` : ''}</span></>)),
    ...docs.map((d) => (d.tipo === 'anotacao' ? simples('anotacao', d.id, d.data, fmtDataHora(d.data), <span className="pre sem-margem">{d.texto}</span>) : simples('documento', d.id, d.data, fmtDataHora(d.data), <><a href={`#/pet/${pet.id}/${d.tipo === 'receita' ? 'receituario' : d.tipo === 'exame' ? 'exames' : 'documentos'}`}>{d.titulo}</a><span className="muted">{d.autor}</span></>))),
    ...arqs.map((d) => simples('arquivo', d.id, d.data, fmtDataHora(d.data), <a href={`#/pet/${pet.id}/exames`}>{d.nome}</a>)),
    ...prev.map((d) => simples('prevencao', d.id, `${d.data}T12:00`, fmtDia(d.data), <><span>{TIPOS_RETORNO[d.tipo]}: {d.nome}</span>{d.lote && <span className="muted">lote {d.lote}</span>}</>)),
    ...pet.pesos.map((x) => simples('peso', x.id, x.data, fmtDia(x.data), <span>{x.kg.toLocaleString('pt-BR')} kg</span>)),
  ].sort((a, b) => b.data.localeCompare(a.data));
  const tipos = (Object.keys(TIPOS_LINHA) as TipoLinha[]).filter((t) => eventos.some((e) => e.tipo === t));
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>Histórico do animal</h2><div className="tl-filtros">{tipos.map((t) => { const { i: I, r } = TIPOS_LINHA[t]; const on = !fora.includes(t); return <button key={t} style={cor(t)} className={on ? 'ativo' : ''} aria-pressed={on} title={`${on ? 'Esconder' : 'Mostrar'} ${r}`} aria-label={r} onClick={() => setFora(on ? [...fora, t] : fora.filter((x) => x !== t))}><I size={17} /></button>; })}</div></div>
      {eventos.length ? <div className="timeline">{eventos.filter((e) => !fora.includes(e.tipo)).map((e) => e.el)}</div> : <p className="muted">Nada registrado ainda. Use os botões acima para registrar consulta, vacina, receita ou exame.</p>}
    </div>
  );
}

function Vacinas({ pet, cliente, outros }: { pet: Pet; cliente?: Cliente; outros?: boolean }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const pode = usePode();
  const confirmar = useConfirmar();
  const lista = useLista('preventivos').filter((p) => p.petId === pet.id && !p.cancelado && (p.tipo !== 'vacina') === !!outros).sort((a, b) => b.data.localeCompare(a.data));
  const atuais = new Set(ultimosPorGrupo(lista).map((p) => p.id));
  const [form, setForm] = useState<Partial<Preventivo> | null>(null);
  const hoje = dia();
  const carteira = () => imprimirDocumento(`Carteira de vacinação — ${pet.nome}`, `<h2>Carteira de vacinação e prevenção</h2>${cabecalhoPet(pet, cliente)}<table><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Lote / validade</th><th>Aplicado por</th><th>Próxima</th></tr>${lista.map((p) => `<tr><td>${fmtDia(p.data)}</td><td>${textoParaHtml(p.nome)}</td><td>${TIPOS_RETORNO[p.tipo]}</td><td>${textoParaHtml([p.lote, p.validade && fmtDia(p.validade)].filter(Boolean).join(' / '))}</td><td>${textoParaHtml(p.aplicadoPor ? assinatura(db.config, p.aplicadoPor) : '')}</td><td>${fmtDia(p.proximaEm)}</td></tr>`).join('')}</table>`, db.config);
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>{outros ? 'Vermífugos, antipulgas e outros recorrentes' : 'Vacinas'}</h2><div className="acoes">{lista.length > 0 && <button className="btn btn-secundario" onClick={carteira}><Printer size={16} /> Carteira</button>}<button className="btn btn-sucesso" onClick={() => setForm({ petId: pet.id, clienteId: pet.clienteId, tipo: outros ? 'antiparasitario' : 'vacina' })}><Syringe size={16} /> {outros ? 'Registrar aplicação' : 'Registrar vacina'}</button></div></div>
      {!lista.length ? <p className="muted">Nenhum registro. Itens recorrentes vendidos para este animal entram aqui sozinhos.</p> : (
        <div className="tabela-wrap"><table className="tabela"><thead><tr><th>Produto</th><th>Data</th><th>Próxima</th><th>Lote</th><th>Por</th><th /></tr></thead><tbody>
          {lista.map((p) => { const d = p.proximaEm && diasEntre(hoje, p.proximaEm); return (
            <tr key={p.id}>
              <td><strong>{p.nome}</strong><small className="bloco muted">{TIPOS_RETORNO[p.tipo]}{p.grupo !== p.nome ? ` • ${p.grupo}` : ''}</small></td><td>{fmtDia(p.data)}</td>
              <td>{!p.proximaEm ? '—' : !atuais.has(p.id) ? <span className="muted">{fmtDia(p.proximaEm)} (renovado)</span> : <>{fmtDia(p.proximaEm)} {p.dispensado ? <Badge>Dispensado</Badge> : <Badge tom={(d as number) < 0 ? 'perigo' : (d as number) <= 15 ? 'alerta' : 'ok'}>{(d as number) < 0 ? `vencido há ${-(d as number)} d` : `em ${d} d`}</Badge>}</>}</td>
              <td>{p.lote ?? '—'}{p.validade && <small className="bloco muted">val. {fmtDia(p.validade)}</small>}</td><td>{p.aplicadoPor ?? '—'}</td>
              <td><div className="acoes-linha"><button className="btn-icone" aria-label="Editar" onClick={() => setForm(p)}><Pencil size={15} /></button>{pode.atender && <button className="btn-icone perigo" aria-label="Excluir" onClick={async () => (await confirmar({ titulo: `Excluir o registro de ${p.nome}?`, botao: 'Excluir', perigo: true })) && gravar({ colecao: 'preventivos', dados: { ...p, cancelado: true } })}><Trash2 size={15} /></button>}</div></td>
            </tr>); })}
        </tbody></table></div>
      )}
      {form && <PreventivoForm inicial={form} noTicket onFechar={() => setForm(null)} />}
    </div>
  );
}

/** Registro de vacina/antiparasitário aplicado, com data do próximo */
export function PreventivoForm({ inicial, noTicket, onFechar }: { inicial: Partial<Preventivo>; noTicket?: boolean; onFechar: () => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const produtos = useLista('produtos').filter((p) => p.ativo && (p.recorrenciaDias || p.categoria === 'Vacinas' || p.categoria === 'Antiparasitários'));
  const historico = useLista('preventivos');
  const pode = usePode();
  const vendas = useLista('vendas');
  const cliente = useMapa('clientes').get(inicial.clienteId ?? '');
  const [cobrar, setCobrar] = useState(!!noTicket);
  const eu = useUsuario();
  const [f, setF] = useState<Partial<Preventivo>>(() => ({ tipo: 'vacina', data: dia(), aplicadoPor: eu, ...inicial }));
  const set = (x: Partial<Preventivo>) => setF((a) => ({ ...a, ...x }));
  const nome = (v: string) => {
    const p = produtos.find((x) => x.nome === v);
    if (p) set({ nome: v, produtoId: p.id, tipo: p.tipoRetorno ?? f.tipo, grupo: p.grupoRetorno || p.nome, proximaEm: p.recorrenciaDias ? somaDias(f.data!, p.recorrenciaDias) : f.proximaEm });
    else set({ nome: v, produtoId: undefined, grupo: historico.find((h) => h.nome === v)?.grupo ?? v });
  };
  const produto = !f.id && pode.vender && cliente ? produtos.find((p) => p.id === f.produtoId) : undefined;
  const salvar = () => {
    if (!f.nome?.trim()) return toast('Informe o produto', 'erro');
    if (f.proximaEm && f.proximaEm <= f.data!) return toast('A próxima data precisa ser depois da aplicação', 'erro');
    const id = f.id ?? novoId();
    const ops: Operacao[] = [{ colecao: 'preventivos', dados: { ...(f as Preventivo), id, nome: f.nome.trim(), grupo: f.grupo?.trim() || f.nome.trim(), proximaEm: f.proximaEm || undefined, validade: f.validade || undefined } }];
    if (produto && cobrar) ops.push({ colecao: 'vendas', dados: lancarNoTicket(vendas, cliente!, f.petId!, [itemDe(produto, { origem: `prev:${id}`, profissional: f.aplicadoPor })], eu, new Date().toISOString()) });
    gravar(ops);
    toast(produto && cobrar ? 'Registrado e lançado no ticket' : 'Registro salvo');
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Editar registro' : 'Registrar aplicação'} rodape={<>{produto ? <label className="check flex1"><input type="checkbox" checked={cobrar} onChange={(e) => setCobrar(e.target.checked)} /> Lançar no ticket ({moeda(produto.preco)})</label> : <span className="flex1" />}<button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar</button></>}>
      <div className="grade-form g3">
        <Campo rotulo="Tipo" span={4}><Chips<TipoRetorno> permitirLimpar={false} valor={f.tipo} onChange={(v) => v && set({ tipo: v })} opcoes={Object.entries(TIPOS_RETORNO).map(([v, r]) => ({ v: v as TipoRetorno, r }))} /></Campo>
        <Campo rotulo="Produto *" span={2}><input id="prev-nome" list="prev-produtos" value={f.nome ?? ''} onChange={(e) => nome(e.target.value)} /><datalist id="prev-produtos">{[...new Set([...produtos.map((p) => p.nome), ...historico.map((h) => h.nome)])].map((n) => <option key={n} value={n} />)}</datalist></Campo>
        <Campo rotulo="Grupo do aviso" dica="Um novo do mesmo grupo encerra o aviso anterior"><input value={f.grupo ?? ''} onChange={(e) => set({ grupo: e.target.value })} /></Campo>
        <Campo rotulo="Data da aplicação"><input type="date" value={f.data} onChange={(e) => e.target.value && set({ data: e.target.value })} /></Campo>
        <Campo rotulo="Próxima em" dica={<span className="chips">{[21, 30, 90, 180, 365].map((n) => <button type="button" key={n} className="link" onClick={() => set({ proximaEm: somaDias(f.data!, n) })}>{n === 365 ? '1 ano' : `${n} d`}</button>)}</span>}><input id="prev-proxima" type="date" value={f.proximaEm ?? ''} onChange={(e) => set({ proximaEm: e.target.value })} /></Campo>
        <Campo rotulo="Aplicado por"><SelProfissional valor={f.aplicadoPor} onChange={(v) => set({ aplicadoPor: v })} /></Campo>
        <Campo rotulo="Lote"><input value={f.lote ?? ''} onChange={(e) => set({ lote: e.target.value })} /></Campo>
        <Campo rotulo="Validade"><input type="date" value={f.validade ?? ''} onChange={(e) => set({ validade: e.target.value })} /></Campo>
        <Campo rotulo="Observações"><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
      </div>
    </Modal>
  );
}

const TIPOS_DOC: Record<TipoDocumento, string> = { receita: 'Receita', atestado: 'Atestado', termo: 'Termo / autorização', exame: 'Pedido de exame', anotacao: 'Anotação', outro: 'Outro' };

function Documentos({ pet, cliente, titulo, tipos }: { pet: Pet; cliente?: Cliente; titulo: string; tipos: TipoDocumento[] }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const confirmar = useConfirmar();
  const [f, setF] = useState<Documento | null>(null);
  const lista = useLista('documentos').filter((d) => d.petId === pet.id && tipos.includes(d.tipo)).sort((a, b) => b.data.localeCompare(a.data));
  const clinicos: TipoDocumento[] = ['receita', 'atestado'];
  const modelos = [
    { tipo: 'receita' as const, titulo: 'Receita', texto: 'USO ORAL\n\n1. ' }, { tipo: 'exame' as const, titulo: 'Pedido de exames', texto: '• Hemograma completo\n• ' }, ...g.termos, { tipo: 'outro' as const, titulo: 'Documento em branco', texto: '' },
  ].filter((m) => tipos.includes(m.tipo) && (pode.atender || !clinicos.includes(m.tipo)));
  const novo = (tipo: TipoDocumento, titulo: string, texto = '') => setF({ id: novoId(), clienteId: pet.clienteId, petId: pet.id, tipo, titulo, data: new Date().toISOString(), autor: eu, texto: preencher(texto, { tutor: cliente?.nome, cpf: cliente?.cpfCnpj, pet: pet.nome, especie: ESPECIES[pet.especie], raca: pet.raca, sexo: pet.sexo === 'macho' ? 'macho' : 'fêmea', idade: idadeTexto(pet.nascimento) || 'idade não informada', clinica: db.config.clinica }) });
  const imprimir = (d: Documento) => {
    const ass = d.tipo === 'termo' ? `<div class="assin"><div>${textoParaHtml(cliente?.nome ?? '')}<br>CPF ${textoParaHtml(cliente?.cpfCnpj || '____________________')}</div></div>` : '';
    imprimirDocumento(`${d.titulo} — ${pet.nome}`, `<h2>${textoParaHtml(d.titulo)}</h2>${cabecalhoPet(pet, cliente)}<div style="margin-top:18px">${textoParaHtml(d.texto)}</div><p style="margin-top:30px">${textoParaHtml(db.config.endereco)}, ${fmtDia(d.data)}</p>${ass}<div class="assin"><div>${textoParaHtml(assinatura(db.config, d.autor)).replace(' — ', '<br>')}</div></div>`, db.config);
  };
  const salvar = (tambemImprimir: boolean) => {
    if (!f!.texto.trim()) return toast('O documento está vazio', 'erro');
    gravar({ colecao: 'documentos', dados: f! });
    toast('Documento salvo');
    if (tambemImprimir) imprimir(f!);
    setF(null);
  };
  return (
    <div className="aba-conteudo">
      <h2>{titulo}</h2>
      {modelos.length > 0 && <Campo rotulo="Selecione o modelo para começar"><select id="doc-modelo" value="" onChange={(e) => { const m = modelos[+e.target.value]; if (m) novo(m.tipo, m.titulo, m.texto); }}><option value="" />{modelos.map((m, i) => <option key={i} value={i}>{m.titulo}</option>)}</select></Campo>}
      {!lista.length ? <p className="muted">Nada registrado ainda.</p> : <div className="lista-simples">{lista.map((d) => (
        <div key={d.id} className="item-simples"><span className="flex1"><b>{d.titulo}</b><small className="bloco muted">{fmtDataHora(d.data)} • {d.autor}</small></span>
          <button className="btn btn-sm btn-secundario" onClick={() => imprimir(d)}><Printer size={14} /> Imprimir</button>
          {cliente && <BotaoZap telefone={cliente.telefone} texto={`*${d.titulo}* — ${pet.nome}\n\n${d.texto}\n\n_${assinatura(db.config, d.autor)}_\n${db.config.clinica}`} rotulo="Enviar" />}
          {(pode.atender || !clinicos.includes(d.tipo)) && <button className="btn-icone" aria-label="Editar" onClick={() => setF(d)}><Pencil size={15} /></button>}
          {pode.gerir && <button className="btn-icone perigo" aria-label="Excluir" onClick={async () => (await confirmar({ titulo: `Excluir ${d.titulo}?`, botao: 'Excluir', perigo: true })) && gravar({ colecao: 'documentos', dados: d, excluir: true })}><Trash2 size={15} /></button>}
        </div>))}</div>}
      <Modal aberto={!!f} largo onFechar={() => setF(null)} titulo={f ? TIPOS_DOC[f.tipo] : ''} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setF(null)}>Cancelar</button><button className="btn btn-secundario" onClick={() => salvar(false)}>Salvar</button><button className="btn btn-primario" onClick={() => salvar(true)}><Printer size={16} /> Salvar e imprimir</button></>}>
        {f && <div className="grade-form g1"><Campo rotulo="Título"><input value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></Campo><Campo rotulo="Texto"><textarea id="doc-texto" rows={14} value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo></div>}
      </Modal>
    </div>
  );
}

function Arquivos({ pet }: { pet: Pet }) {
  const { gravar } = useDados();
  const eu = useUsuario();
  const pode = usePode();
  const toast = useToast();
  const confirmar = useConfirmar();
  const ref = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const lista = useLista('anexos').filter((a) => a.petId === pet.id).sort((a, b) => b.data.localeCompare(a.data));
  const enviar = async (fs: FileList | null) => {
    if (!fs?.length) return;
    setEnviando(true);
    try {
      for (const arq of Array.from(fs)) {
        if (arq.size > 20 * 1024 * 1024) { toast(`${arq.name} passa de 20 MB`, 'erro'); continue; }
        const a: Anexo = { id: novoId(), petId: pet.id, clienteId: pet.clienteId, nome: arq.name, tipo: arq.type, tamanho: arq.size, data: new Date().toISOString(), por: eu };
        if (NUVEM) {
          a.caminho = `${pet.id}/${a.id}-${arq.name.normalize('NFD').replace(/[^\w.-]+/g, '_').slice(-80)}`;
          const { error } = await supabase.storage.from('anexos').upload(a.caminho, arq, { contentType: arq.type || undefined });
          if (error) { toast(navigator.onLine ? `Não foi possível enviar ${arq.name}: ${error.message}` : 'Enviar arquivos precisa de internet', 'erro'); continue; }
        } else a.conteudo = await new Promise<string>((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = erro; r.readAsDataURL(arq); });
        gravar({ colecao: 'anexos', dados: a });
        toast(`${arq.name} anexado`);
      }
    } finally {
      setEnviando(false);
      if (ref.current) ref.current.value = '';
    }
  };
  const abrir = async (a: Anexo) => {
    let url = a.conteudo && URL.createObjectURL(await (await fetch(a.conteudo)).blob());
    if (a.caminho) {
      const { data, error } = await supabase.storage.from('anexos').createSignedUrl(a.caminho, 600, { download: a.nome });
      if (error) return toast('Não foi possível abrir: verifique a internet', 'erro');
      url = data.signedUrl;
    }
    if (!url) return;
    const l = document.createElement('a');
    l.href = url; l.download = a.nome; l.click();
  };
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>Anexos: resultados, raio-X, fotos e laudos</h2><button className="btn btn-sucesso" disabled={enviando} onClick={() => ref.current?.click()}><Paperclip size={16} /> {enviando ? 'Enviando…' : 'Anexar arquivo'}</button><input ref={ref} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.dcm" onChange={(e) => enviar(e.target.files)} /></div>
      {!lista.length ? <p className="muted">Nenhum arquivo. Anexe resultados em PDF, imagens de raio-X e ultrassom (até 20 MB cada).</p> : <div className="lista-simples">{lista.map((a) => (
        <div key={a.id} className="item-simples"><Paperclip size={16} /><span className="flex1"><b>{a.nome}</b><small className="bloco muted">{fmtDataHora(a.data)} • {a.por} • {(a.tamanho / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB</small></span><button className="btn btn-sm btn-secundario" onClick={() => abrir(a)}><Download size={14} /> Baixar</button>
          {pode.gerir && <button className="btn-icone perigo" aria-label="Excluir" onClick={async () => { if (!(await confirmar({ titulo: `Excluir ${a.nome}?`, botao: 'Excluir', perigo: true }))) return; if (a.caminho) await supabase.storage.from('anexos').remove([a.caminho]); gravar({ colecao: 'anexos', dados: a, excluir: true }); }}><Trash2 size={15} /></button>}</div>
      ))}</div>}
    </div>
  );
}

function Pesos({ pet }: { pet: Pet }) {
  const { gravar } = useDados();
  const [kg, setKg] = useState(0);
  const lista = useMemo(() => [...pet.pesos].sort((a, b) => b.data.localeCompare(a.data)), [pet.pesos]);
  return (
    <div className="aba-conteudo"><h2>Pesagens</h2>
      <div className="linha-inline"><Num valor={kg || undefined} onChange={setKg} placeholder="Peso em kg" aria-label="Peso em kg" /><button className="btn btn-primario" disabled={!(kg > 0)} onClick={() => { gravar({ colecao: 'pets', dados: { ...pet, pesos: [...pet.pesos, { id: novoId(), data: new Date().toISOString(), kg }] } }); setKg(0); }}>Registrar peso</button></div>
      <table className="tabela tabela-compacta"><thead><tr><th>Data</th><th>Peso</th><th>Variação</th></tr></thead><tbody>
        {lista.map((p, i) => { const v = lista[i + 1] && ((p.kg - lista[i + 1].kg) / lista[i + 1].kg) * 100; return <tr key={p.id}><td>{fmtDia(p.data)}</td><td><b>{p.kg.toLocaleString('pt-BR')} kg</b></td><td className={v && Math.abs(v) >= 10 ? 'txt-perigo' : 'muted'}>{v ? `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—'}</td></tr>; })}
        {!lista.length && <tr><td colSpan={3} className="muted">Nenhum peso registrado.</td></tr>}
      </tbody></table>
    </div>
  );
}
