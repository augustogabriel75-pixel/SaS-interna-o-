import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, BedDouble, CalendarPlus, ClipboardList, Download, FileText, FlaskConical, Paperclip, Pencil, Printer, Scale, ShoppingCart, Stethoscope, Syringe, Trash2 } from 'lucide-react';
import { usePode } from '../../auth';
import { NUVEM, supabase } from '../../lib/supabase';
import { assinatura, useStore } from '../../store';
import { Abas, Badge, Campo, Chips, Modal, Vazio, useConfirmar, useToast } from '../../components/ui';
import { ir } from '../../router';
import { fmtDataHora } from '../../utils/format';
import { imprimirDocumento, textoParaHtml } from '../../utils/imprimir';
import { preencher } from '../config';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { avatarDe, BotaoZap, Num, ESPECIES, IconePet, SelProfissional, TIPOS_RETORNO, useUsuario } from '../comum';
import { PetForm } from '../Cadastros';
import { AgendaForm } from './AgendaClinica';
import { diasEntre, dia, fmtDia, idadeTexto, novoId, somaDias, ultimosPorGrupo } from '../regras';
import type { Anexo, Atendimento, Cliente, Documento, Pet, Preventivo, TipoDocumento, TipoRetorno } from '../tipos';

type Aba = 'prontuario' | 'vacinas' | 'documentos' | 'arquivos' | 'peso';
const ABAS: Aba[] = ['prontuario', 'vacinas', 'documentos', 'arquivos', 'peso'];

export default function PetFicha({ id, aba }: { id: string; aba?: string }) {
  const pode = usePode();
  const pet = useMapa('pets').get(id);
  const cliente = useMapa('clientes').get(pet?.clienteId ?? '');
  const { db } = useStore();
  const [modal, setModal] = useState<'editar' | 'agenda' | null>(null);
  if (!pet) return <div className="pagina"><Vazio titulo="Pet não encontrado" acao={<a className="btn btn-primario" href="#/clientes">Ver clientes</a>} /></div>;
  const ativa = ABAS.includes(aba as Aba) ? (aba as Aba) : 'prontuario';
  const peso = pet.pesos[pet.pesos.length - 1];
  const internado = db.pacientes.find((p) => p.petId === id && p.status === 'internado');
  return (
    <div className="pagina">
      <div className="cab-paciente cartao">
        <div className={`avatar avatar-lg ${avatarDe(pet.especie)}`}><IconePet especie={pet.especie} size={28} /></div>
        <div className="cp-info">
          <div className="cp-nome"><h1>{pet.nome}</h1>{pet.obitoEm && <Badge>Óbito em {fmtDia(pet.obitoEm)}</Badge>}{internado && <a href={`#/paciente/${internado.id}`}><Badge tom="info"><BedDouble size={12} /> Internado</Badge></a>}</div>
          <div className="cp-dados"><span>{[ESPECIES[pet.especie], pet.raca, pet.sexo === 'macho' ? 'Macho' : 'Fêmea', pet.castrado && (pet.sexo === 'macho' ? 'castrado' : 'castrada'), idadeTexto(pet.nascimento)].filter(Boolean).join(' • ')}</span>{peso && <span className="cp-peso">{peso.kg.toLocaleString('pt-BR')} kg</span>}</div>
          {(pet.pelagem || pet.microchip) && <div className="cp-dados muted">{pet.pelagem && <span>{pet.pelagem}</span>}{pet.microchip && <span>Microchip {pet.microchip}</span>}</div>}
        </div>
        <div className="cp-acoes">
          <div className="cp-tutor"><small>Tutor</small><a href={`#/cliente/${pet.clienteId}`}><strong>{cliente?.nome ?? '—'}</strong></a><small>{cliente?.telefone}</small></div>
          <button className="btn btn-sm btn-secundario" onClick={() => setModal('editar')}><Pencil size={14} /> Editar</button>
        </div>
      </div>
      {(pet.alergias || pet.obs) && <div className="alerta-box"><AlertTriangle size={16} /><span>{pet.alergias && <><b>Alergias:</b> {pet.alergias}. </>}{pet.obs}</span></div>}
      <div className="acoes">
        {pode.atender && <button className="btn btn-primario" onClick={() => ir(`/atender/${pet.id}`)}><Stethoscope size={16} /> Novo atendimento</button>}
        <button className="btn btn-secundario" onClick={() => setModal('agenda')}><CalendarPlus size={16} /> Agendar</button>
        {pode.vender && <button className="btn btn-secundario" onClick={() => ir(`/venda/nova?cliente=${pet.clienteId}&pet=${pet.id}`)}><ShoppingCart size={16} /> Venda</button>}
        {pode.internar && !internado && ['canina', 'felina'].includes(pet.especie) && <button className="btn btn-secundario" onClick={() => ir(`/internar?pet=${pet.id}`)}><BedDouble size={16} /> Internar</button>}
      </div>
      <Abas<Aba> ativa={ativa} onChange={(a) => ir(`/pet/${pet.id}/${a}`)} abas={[
        { id: 'prontuario', rotulo: 'Prontuário', icone: <ClipboardList size={16} /> },
        { id: 'vacinas', rotulo: 'Vacinas e retornos', icone: <Syringe size={16} /> },
        { id: 'documentos', rotulo: 'Receitas e documentos', icone: <FileText size={16} /> },
        { id: 'arquivos', rotulo: 'Exames e arquivos', icone: <Paperclip size={16} /> },
        { id: 'peso', rotulo: 'Peso', icone: <Scale size={16} /> },
      ]} />
      {ativa === 'prontuario' && <Prontuario pet={pet} />}
      {ativa === 'vacinas' && <Vacinas pet={pet} cliente={cliente} />}
      {ativa === 'documentos' && <Documentos pet={pet} cliente={cliente} />}
      {ativa === 'arquivos' && <Arquivos pet={pet} />}
      {ativa === 'peso' && <Pesos pet={pet} />}
      {modal === 'editar' && <PetForm clienteId={pet.clienteId} existente={pet} onFechar={() => setModal(null)} />}
      {modal === 'agenda' && <AgendaForm inicial={{ clienteId: pet.clienteId, petId: pet.id }} onFechar={() => setModal(null)} />}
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

function Prontuario({ pet }: { pet: Pet }) {
  const { db } = useStore();
  const { gravar } = useDados();
  const pode = usePode();
  const confirmar = useConfirmar();
  const cliente = useMapa('clientes').get(pet.clienteId);
  const atend = useLista('atendimentos').filter((a) => a.petId === pet.id);
  const docs = useLista('documentos').filter((d) => d.petId === pet.id);
  const prev = useLista('preventivos').filter((d) => d.petId === pet.id && !d.cancelado);
  const intern = db.pacientes.filter((p) => p.petId === pet.id);
  const eventos = [
    ...atend.map((a) => ({ data: a.data, k: a.id, el: (
      <details className="tl-item" key={a.id} open={a === atend[atend.length - 1]}>
        <summary className="tl-cab"><Badge tom="info">{a.tipo}</Badge><b>{fmtDataHora(a.data)}</b><span className="muted">{a.veterinario}</span>{a.diagnosticos.length > 0 && <span>{a.diagnosticos.join(', ')}</span>}</summary>
        <div className="tl-corpo">
          {linha('Queixa', a.queixa)}{linha('Anamnese', a.anamnese)}
          {linha('Parâmetros', [a.peso && `${a.peso} kg`, a.temperatura && `${a.temperatura} °C`, a.fc && `FC ${a.fc}`, a.fr && `FR ${a.fr}`, a.mucosas && `mucosas ${a.mucosas}`, a.hidratacao && `hidratação ${a.hidratacao}`].filter(Boolean).join(' • '))}
          {linha('Exame físico', a.exameFisico)}{linha('Exames solicitados', a.exames)}{linha('Conduta', a.conduta)}{linha('Retorno', a.retornoEm && fmtDia(a.retornoEm))}
          <div className="acoes">
            <button className="btn btn-sm btn-secundario" onClick={() => imprimirDocumento(`${a.tipo} — ${pet.nome}`, atendimentoHtml(a, pet, cliente, assinatura(db.config, a.veterinario)), db.config)}><Printer size={14} /> Imprimir</button>
            {pode.atender && <button className="btn btn-sm btn-secundario" onClick={() => ir(`/atender/${pet.id}?editar=${a.id}`)}><Pencil size={14} /> Editar</button>}
            {pode.gerir && <button className="btn-icone perigo" aria-label="Excluir atendimento" onClick={async () => (await confirmar({ titulo: 'Excluir este atendimento?', botao: 'Excluir', perigo: true })) && gravar({ colecao: 'atendimentos', dados: a, excluir: true })}><Trash2 size={15} /></button>}
          </div>
        </div>
      </details>) })),
    ...intern.map((p) => ({ data: p.dataEntrada, k: p.id, el: <div className="tl-item" key={p.id}><div className="tl-cab"><Badge tom="alerta">Internação</Badge><b>{fmtDataHora(p.dataEntrada)}</b><a href={`#/paciente/${p.id}`}>{p.diagnosticos.join(', ') || p.queixa || 'Abrir ficha'}</a><span className="muted">{p.status === 'internado' ? 'em andamento' : p.alta ? `saída em ${fmtDia(p.alta.data)}` : ''}</span></div></div> })),
    ...docs.map((d) => ({ data: d.data, k: d.id, el: <div className="tl-item" key={d.id}><div className="tl-cab"><Badge>Documento</Badge><b>{fmtDataHora(d.data)}</b><a href={`#/pet/${pet.id}/documentos`}>{d.titulo}</a><span className="muted">{d.autor}</span></div></div> })),
    ...prev.map((d) => ({ data: `${d.data}T12:00`, k: d.id, el: <div className="tl-item" key={d.id}><div className="tl-cab"><Badge tom="ok">{TIPOS_RETORNO[d.tipo]}</Badge><b>{fmtDia(d.data)}</b>{d.nome}{d.lote && <span className="muted">lote {d.lote}</span>}</div></div> })),
  ].sort((a, b) => b.data.localeCompare(a.data));
  if (!eventos.length) return <Vazio icone={<ClipboardList size={34} />} titulo="Prontuário vazio" texto="Os atendimentos, vacinas, internações e documentos aparecem aqui em ordem." />;
  return <div className="cartao timeline">{eventos.map((e) => e.el)}</div>;
}

function Vacinas({ pet, cliente }: { pet: Pet; cliente?: Cliente }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const pode = usePode();
  const confirmar = useConfirmar();
  const lista = useLista('preventivos').filter((p) => p.petId === pet.id && !p.cancelado).sort((a, b) => b.data.localeCompare(a.data));
  const atuais = new Set(ultimosPorGrupo(lista).map((p) => p.id));
  const [form, setForm] = useState<Partial<Preventivo> | null>(null);
  const hoje = dia();
  const carteira = () => imprimirDocumento(`Carteira de vacinação — ${pet.nome}`, `<h2>Carteira de vacinação e prevenção</h2>${cabecalhoPet(pet, cliente)}<table><tr><th>Data</th><th>Produto</th><th>Tipo</th><th>Lote / validade</th><th>Aplicado por</th><th>Próxima</th></tr>${lista.map((p) => `<tr><td>${fmtDia(p.data)}</td><td>${textoParaHtml(p.nome)}</td><td>${TIPOS_RETORNO[p.tipo]}</td><td>${textoParaHtml([p.lote, p.validade && fmtDia(p.validade)].filter(Boolean).join(' / '))}</td><td>${textoParaHtml(p.aplicadoPor ? assinatura(db.config, p.aplicadoPor) : '')}</td><td>${fmtDia(p.proximaEm)}</td></tr>`).join('')}</table>`, db.config);
  return (
    <div className="aba-conteudo">
      <div className="secao-cab"><h2>Vacinas, vermífugos e antiparasitários</h2><div className="acoes">{lista.length > 0 && <button className="btn btn-secundario" onClick={carteira}><Printer size={16} /> Carteira</button>}<button className="btn btn-primario" onClick={() => setForm({ petId: pet.id, clienteId: pet.clienteId })}><Syringe size={16} /> Registrar aplicação</button></div></div>
      {!lista.length ? <Vazio icone={<Syringe size={34} />} titulo="Nenhum registro" texto="Itens recorrentes vendidos para este pet entram aqui sozinhos." /> : (
        <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Produto</th><th>Data</th><th>Próxima</th><th>Lote</th><th>Por</th><th /></tr></thead><tbody>
          {lista.map((p) => { const d = p.proximaEm && diasEntre(hoje, p.proximaEm); return (
            <tr key={p.id}>
              <td><strong>{p.nome}</strong><small className="bloco muted">{TIPOS_RETORNO[p.tipo]}{p.grupo !== p.nome ? ` • ${p.grupo}` : ''}</small></td><td>{fmtDia(p.data)}</td>
              <td>{!p.proximaEm ? '—' : !atuais.has(p.id) ? <span className="muted">{fmtDia(p.proximaEm)} (renovado)</span> : <>{fmtDia(p.proximaEm)} {p.dispensado ? <Badge>Dispensado</Badge> : <Badge tom={(d as number) < 0 ? 'perigo' : (d as number) <= 15 ? 'alerta' : 'ok'}>{(d as number) < 0 ? `vencido há ${-(d as number)} d` : `em ${d} d`}</Badge>}</>}</td>
              <td>{p.lote ?? '—'}{p.validade && <small className="bloco muted">val. {fmtDia(p.validade)}</small>}</td><td>{p.aplicadoPor ?? '—'}</td>
              <td><div className="acoes-linha"><button className="btn-icone" aria-label="Editar" onClick={() => setForm(p)}><Pencil size={15} /></button>{pode.atender && <button className="btn-icone perigo" aria-label="Excluir" onClick={async () => (await confirmar({ titulo: `Excluir o registro de ${p.nome}?`, botao: 'Excluir', perigo: true })) && gravar({ colecao: 'preventivos', dados: { ...p, cancelado: true } })}><Trash2 size={15} /></button>}</div></td>
            </tr>); })}
        </tbody></table></div>
      )}
      {form && <PreventivoForm inicial={form} onFechar={() => setForm(null)} />}
    </div>
  );
}

/** Registro de vacina/antiparasitário aplicado, com data do próximo */
export function PreventivoForm({ inicial, onFechar }: { inicial: Partial<Preventivo>; onFechar: () => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const produtos = useLista('produtos').filter((p) => p.ativo && (p.recorrenciaDias || p.categoria === 'Vacinas' || p.categoria === 'Antiparasitários'));
  const historico = useLista('preventivos');
  const eu = useUsuario();
  const [f, setF] = useState<Partial<Preventivo>>(() => ({ tipo: 'vacina', data: dia(), aplicadoPor: eu, ...inicial }));
  const set = (x: Partial<Preventivo>) => setF((a) => ({ ...a, ...x }));
  const nome = (v: string) => {
    const p = produtos.find((x) => x.nome === v);
    if (p) set({ nome: v, produtoId: p.id, tipo: p.tipoRetorno ?? f.tipo, grupo: p.grupoRetorno || p.nome, proximaEm: p.recorrenciaDias ? somaDias(f.data!, p.recorrenciaDias) : f.proximaEm });
    else set({ nome: v, produtoId: undefined, grupo: historico.find((h) => h.nome === v)?.grupo ?? v });
  };
  const salvar = () => {
    if (!f.nome?.trim()) return toast('Informe o produto', 'erro');
    if (f.proximaEm && f.proximaEm <= f.data!) return toast('A próxima data precisa ser depois da aplicação', 'erro');
    gravar({ colecao: 'preventivos', dados: { ...(f as Preventivo), id: f.id ?? novoId(), nome: f.nome.trim(), grupo: f.grupo?.trim() || f.nome.trim(), proximaEm: f.proximaEm || undefined, validade: f.validade || undefined } });
    toast('Registro salvo');
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={f.id ? 'Editar registro' : 'Registrar aplicação'} rodape={<><small className="muted flex1">Não movimenta o estoque: para cobrar e dar baixa, lance uma venda.</small><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar</button></>}>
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

const TIPOS_DOC: Record<TipoDocumento, string> = { receita: 'Receita', atestado: 'Atestado', termo: 'Termo / autorização', exame: 'Pedido de exame', outro: 'Outro' };

function Documentos({ pet, cliente }: { pet: Pet; cliente?: Cliente }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const pode = usePode();
  const eu = useUsuario();
  const toast = useToast();
  const confirmar = useConfirmar();
  const [f, setF] = useState<Documento | null>(null);
  const lista = useLista('documentos').filter((d) => d.petId === pet.id).sort((a, b) => b.data.localeCompare(a.data));
  const clinicos: TipoDocumento[] = ['receita', 'atestado'];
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
      <div className="cartao"><h2 className="cartao-titulo">Novo documento</h2><div className="chips">
        {pode.atender && <button className="chip" onClick={() => novo('receita', 'Receita', 'USO ORAL\n\n1. ')}>Receita</button>}
        <button className="chip" onClick={() => novo('exame', 'Pedido de exames', '• Hemograma completo\n• ')}>Pedido de exames</button>
        {g.termos.filter((t) => pode.atender || !clinicos.includes(t.tipo)).map((t) => <button key={t.id} className="chip" onClick={() => novo(t.tipo, t.titulo, t.texto)}>{t.titulo}</button>)}
        <button className="chip" onClick={() => novo('outro', 'Documento')}>Em branco</button>
      </div></div>
      {!lista.length ? <Vazio icone={<FileText size={34} />} titulo="Nenhum documento" /> : <div className="cartao lista-simples">{lista.map((d) => (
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
      <div className="secao-cab"><h2>Exames, raio-X, fotos e laudos</h2><button className="btn btn-primario" disabled={enviando} onClick={() => ref.current?.click()}><Paperclip size={16} /> {enviando ? 'Enviando…' : 'Anexar arquivo'}</button><input ref={ref} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.dcm" onChange={(e) => enviar(e.target.files)} /></div>
      {!lista.length ? <Vazio icone={<FlaskConical size={34} />} titulo="Nenhum arquivo" texto="Anexe resultados em PDF, imagens de raio-X e ultrassom (até 20 MB cada)." /> : <div className="cartao lista-simples">{lista.map((a) => (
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
    <div className="cartao">
      <div className="linha-inline mb"><Num valor={kg || undefined} onChange={setKg} placeholder="Peso em kg" aria-label="Peso em kg" /><button className="btn btn-primario" disabled={!(kg > 0)} onClick={() => { gravar({ colecao: 'pets', dados: { ...pet, pesos: [...pet.pesos, { id: novoId(), data: new Date().toISOString(), kg }] } }); setKg(0); }}>Registrar peso</button></div>
      <table className="tabela tabela-compacta"><thead><tr><th>Data</th><th>Peso</th><th>Variação</th></tr></thead><tbody>
        {lista.map((p, i) => { const v = lista[i + 1] && ((p.kg - lista[i + 1].kg) / lista[i + 1].kg) * 100; return <tr key={p.id}><td>{fmtDia(p.data)}</td><td><b>{p.kg.toLocaleString('pt-BR')} kg</b></td><td className={v && Math.abs(v) >= 10 ? 'txt-perigo' : 'muted'}>{v ? `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—'}</td></tr>; })}
        {!lista.length && <tr><td colSpan={3} className="muted">Nenhum peso registrado.</td></tr>}
      </tbody></table>
    </div>
  );
}
