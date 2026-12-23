import { useState } from 'react';
import { Save } from 'lucide-react';
import { NUVEM } from '../../lib/supabase';
import { useStore, nomesVeterinarios } from '../../store';
import { Campo, Chips, Vazio, useToast } from '../../components/ui';
import SeletorDiagnostico from '../../components/SeletorDiagnostico';
import { ir } from '../../router';
import { fromLocalInput, toLocalInput } from '../../utils/format';
import { usePode } from '../../auth';
import { normalizar } from '../../data/diagnosticos';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { MolduraPet } from './PetFicha';
import { itemDe } from './Vendas';
import { moeda, Num, SelProfissional } from '../comum';
import { lancarNoTicket, novoId } from '../regras';
import { usePlanos } from '../usoPlano';
import type { Atendimento, Operacao } from '../tipos';

const TIPOS = ['Consulta', 'Retorno', 'Emergência', 'Cirurgia', 'Vacinação', 'Procedimento', 'Exame'];

export default function Atender({ petId, editarId, agendamentoId, tipo }: { petId: string; editarId?: string; agendamentoId?: string; tipo?: string }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const toast = useToast();
  const pet = useMapa('pets').get(petId);
  const existente = useMapa('atendimentos').get(editarId ?? '');
  const agendamento = useMapa('agendamentos').get(agendamentoId ?? '');
  const vets = nomesVeterinarios(db.config);
  const [f, setF] = useState<Atendimento>(() => existente ?? {
    id: novoId(), petId, clienteId: pet?.clienteId ?? '', data: new Date().toISOString(), tipo: tipo ?? (agendamento?.tipo === 'retorno' ? 'Retorno' : agendamento?.tipo === 'cirurgia' ? 'Cirurgia' : 'Consulta'),
    veterinario: vets.includes(db.usuarioAtual) ? db.usuarioAtual : agendamento?.profissional ?? vets[0] ?? '', diagnosticos: [], queixa: agendamento?.obs, agendamentoId,
  });
  const pode = usePode();
  const vendas = useLista('vendas');
  const { aplicar } = usePlanos();
  const cliente = useMapa('clientes').get(pet?.clienteId ?? '');
  const servicos = useLista('produtos').filter((p) => p.ativo && p.tipo === 'servico' && !p.sessoesPacote).sort((a, b) => a.nome.localeCompare(b.nome));
  /** serviço cobrado: o que tem o mesmo nome do tipo, até a pessoa escolher outro */
  const [escolhido, setEscolhido] = useState<string>();
  const cobrar = !existente && pode.vender && !!cliente;
  const servico = cobrar ? servicos.find((p) => p.id === (escolhido ?? servicos.find((x) => normalizar(x.nome).startsWith(normalizar(f.tipo)))?.id)) : undefined;
  if (!pet) return <div className="pagina"><Vazio titulo="Pet não encontrado" /></div>;
  const set = (x: Partial<Atendimento>) => setF((a) => ({ ...a, ...x }));
  const salvar = (depois: 'ficha' | 'receita' | 'venda') => {
    if (!f.veterinario) return toast('Informe o médico-veterinário', 'erro');
    if (![f.queixa, f.anamnese, f.exameFisico, f.conduta, f.diagnosticos.length].some(Boolean)) return toast('Preencha pelo menos a queixa, o exame ou a conduta', 'erro');
    const ops: Operacao[] = [{ colecao: 'atendimentos', dados: { ...f, retornoEm: f.retornoEm || undefined } }];
    if (f.peso && f.peso !== pet.pesos[pet.pesos.length - 1]?.kg) ops.push({ colecao: 'pets', dados: { ...pet, pesos: [...pet.pesos, { id: novoId(), data: f.data, kg: f.peso }] } });
    if (agendamento && agendamento.status !== 'concluido') ops.push({ colecao: 'agendamentos', dados: { ...agendamento, status: 'concluido' } });
    if (f.retornoEm && f.retornoEm !== existente?.retornoEm) ops.push({ colecao: 'agendamentos', dados: { id: `ret-${f.id}`, clienteId: pet.clienteId, petId, tipo: 'retorno', inicio: new Date(`${f.retornoEm}T${String(g.horaAbre).padStart(2, '0')}:00`).toISOString(), duracaoMin: g.duracaoPadraoMin, profissional: f.veterinario, status: 'agendado', obs: 'Retorno criado pelo atendimento: confirmar o horário', criadoEm: new Date().toISOString() } });
    if (servico) ops.push({ colecao: 'vendas', dados: aplicar(lancarNoTicket(vendas, cliente!, petId, [itemDe(servico, { origem: `at:${f.id}`, profissional: f.veterinario })], db.usuarioAtual || f.veterinario, new Date().toISOString())) });
    gravar(ops);
    toast(servico ? `Atendimento salvo e ${servico.nome} lançado no ticket` : 'Atendimento salvo');
    ir(`/pet/${pet.id}/${depois === 'venda' ? 'ticket' : depois === 'receita' ? 'receituario' : f.tipo === 'Cirurgia' ? 'cirurgias' : 'consultas'}`);
  };
  const area = (k: 'queixa' | 'anamnese' | 'exameFisico' | 'exames' | 'conduta', rotulo: string, linhas: number, dica = '') => <Campo rotulo={rotulo} span={4}><textarea id={`at-${k}`} rows={linhas} value={f[k] ?? ''} placeholder={dica} onChange={(e) => set({ [k]: e.target.value })} /></Campo>;
  return (
    <MolduraPet pet={pet} ativa={f.tipo === 'Cirurgia' ? 'cirurgias' : 'consultas'}>
      <h2>{existente ? 'Editar atendimento' : f.tipo === 'Cirurgia' ? 'Registrar cirurgia' : 'Registrar consulta'}</h2>
      {!vets.length && <div className="alerta-box"><span>Nenhum médico-veterinário cadastrado. <a href={NUVEM ? '#/usuarios' : '#/profissionais'}>Cadastrar agora</a></span></div>}
      <section className="cartao"><div className="grade-form g4">
        <Campo rotulo="Tipo" span={4}><Chips<string> permitirLimpar={false} valor={f.tipo} onChange={(v) => v && set({ tipo: v })} opcoes={TIPOS.map((t) => ({ v: t, r: t }))} /></Campo>
        <Campo rotulo="Data e hora" span={2}><input type="datetime-local" value={toLocalInput(f.data)} onChange={(e) => e.target.value && set({ data: fromLocalInput(e.target.value) })} /></Campo>
        <Campo rotulo="Médico-veterinário" span={2}><SelProfissional valor={f.veterinario} onChange={(v) => set({ veterinario: v ?? '' })} vazio="Selecione" /></Campo>
        {area('queixa', 'Queixa principal', 2)}{area('anamnese', 'Anamnese', 4, 'Início, evolução, alimentação, vacinação, medicações em uso…')}
      </div></section>
      <section className="cartao"><h2 className="cartao-titulo">Exame físico</h2><div className="grade-form g4">
        <Campo rotulo="Peso (kg)"><Num id="at-peso" valor={f.peso} onChange={(n) => set({ peso: n || undefined })} /></Campo>
        <Campo rotulo="Temperatura (°C)"><Num valor={f.temperatura} onChange={(n) => set({ temperatura: n || undefined })} /></Campo>
        <Campo rotulo="FC (bpm)"><Num valor={f.fc} onChange={(n) => set({ fc: n || undefined })} /></Campo>
        <Campo rotulo="FR (mpm)"><Num valor={f.fr} onChange={(n) => set({ fr: n || undefined })} /></Campo>
        <Campo rotulo="Mucosas" span={2}><Chips<string> valor={f.mucosas} onChange={(v) => set({ mucosas: v })} opcoes={['normocoradas', 'hipocoradas', 'congestas', 'ictéricas', 'cianóticas'].map((v) => ({ v, r: v }))} /></Campo>
        <Campo rotulo="Hidratação" span={2}><Chips<string> valor={f.hidratacao} onChange={(v) => set({ hidratacao: v })} opcoes={['normal', 'leve', 'moderada', 'grave'].map((v) => ({ v, r: v === 'normal' ? 'normal' : `desidratação ${v}` }))} /></Campo>
        {area('exameFisico', 'Achados do exame', 3)}
      </div></section>
      <section className="cartao"><h2 className="cartao-titulo">Diagnóstico e conduta</h2><SeletorDiagnostico valor={f.diagnosticos} onChange={(v) => set({ diagnosticos: v })} /><div className="grade-form g4 mt">
        {area('exames', 'Exames solicitados', 2)}{area('conduta', 'Conduta e tratamento', 4)}
        <Campo rotulo="Retorno em" dica="Já entra na agenda"><input type="date" value={f.retornoEm ?? ''} onChange={(e) => set({ retornoEm: e.target.value })} /></Campo>
      </div></section>
      {cobrar && servicos.length > 0 && <Campo rotulo="Serviço a lançar no ticket"><select id="at-servico" value={servico?.id ?? ''} onChange={(e) => setEscolhido(e.target.value)}><option value="">Não lançar</option>{servicos.map((p) => <option key={p.id} value={p.id}>{p.nome} ({moeda(p.preco)})</option>)}</select></Campo>}
      <div className="acoes"><button className="btn btn-sucesso" onClick={() => salvar('ficha')}><Save size={16} /> Salvar</button><button className="btn btn-primario" onClick={() => salvar('receita')}>Salvar e fazer receita</button>{pode.vender && <button className="btn btn-primario" onClick={() => salvar('venda')}>Salvar e abrir ticket</button>}<button className="btn btn-perigo" onClick={() => history.back()}>Cancelar</button></div>
    </MolduraPet>
  );
}
