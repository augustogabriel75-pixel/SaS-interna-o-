import { useState } from 'react';
import { Save } from 'lucide-react';
import { NUVEM } from '../../lib/supabase';
import { useStore, nomesVeterinarios } from '../../store';
import { Campo, Chips, Vazio, useToast } from '../../components/ui';
import SeletorDiagnostico from '../../components/SeletorDiagnostico';
import { ir } from '../../router';
import { fromLocalInput, toLocalInput } from '../../utils/format';
import { useDados, useGestao, useMapa } from '../dados';
import { Cabecalho, ESPECIES, Num, SelProfissional } from '../comum';
import { idadeTexto, novoId } from '../regras';
import type { Atendimento, Operacao } from '../tipos';

const TIPOS = ['Consulta', 'Retorno', 'Emergência', 'Cirurgia', 'Vacinação', 'Procedimento', 'Exame'];

export default function Atender({ petId, editarId, agendamentoId }: { petId: string; editarId?: string; agendamentoId?: string }) {
  const { gravar } = useDados();
  const { db } = useStore();
  const g = useGestao();
  const toast = useToast();
  const pet = useMapa('pets').get(petId);
  const existente = useMapa('atendimentos').get(editarId ?? '');
  const agendamento = useMapa('agendamentos').get(agendamentoId ?? '');
  const vets = nomesVeterinarios(db.config);
  const [f, setF] = useState<Atendimento>(() => existente ?? {
    id: novoId(), petId, clienteId: pet?.clienteId ?? '', data: new Date().toISOString(), tipo: agendamento?.tipo === 'retorno' ? 'Retorno' : agendamento?.tipo === 'cirurgia' ? 'Cirurgia' : 'Consulta',
    veterinario: vets.includes(db.usuarioAtual) ? db.usuarioAtual : agendamento?.profissional ?? vets[0] ?? '', diagnosticos: [], queixa: agendamento?.obs, agendamentoId,
  });
  if (!pet) return <div className="pagina"><Vazio titulo="Pet não encontrado" /></div>;
  const set = (x: Partial<Atendimento>) => setF((a) => ({ ...a, ...x }));
  const salvar = (depois: 'ficha' | 'receita' | 'venda') => {
    if (!f.veterinario) return toast('Informe o médico-veterinário', 'erro');
    if (![f.queixa, f.anamnese, f.exameFisico, f.conduta, f.diagnosticos.length].some(Boolean)) return toast('Preencha pelo menos a queixa, o exame ou a conduta', 'erro');
    const ops: Operacao[] = [{ colecao: 'atendimentos', dados: { ...f, retornoEm: f.retornoEm || undefined } }];
    if (f.peso && f.peso !== pet.pesos[pet.pesos.length - 1]?.kg) ops.push({ colecao: 'pets', dados: { ...pet, pesos: [...pet.pesos, { id: novoId(), data: f.data, kg: f.peso }] } });
    if (agendamento && agendamento.status !== 'concluido') ops.push({ colecao: 'agendamentos', dados: { ...agendamento, status: 'concluido' } });
    if (f.retornoEm && f.retornoEm !== existente?.retornoEm) ops.push({ colecao: 'agendamentos', dados: { id: `ret-${f.id}`, clienteId: pet.clienteId, petId, tipo: 'retorno', inicio: new Date(`${f.retornoEm}T${String(g.horaAbre).padStart(2, '0')}:00`).toISOString(), duracaoMin: g.duracaoPadraoMin, profissional: f.veterinario, status: 'agendado', obs: 'Retorno criado pelo atendimento: confirmar o horário', criadoEm: new Date().toISOString() } });
    gravar(ops);
    toast('Atendimento salvo');
    ir(depois === 'venda' ? `/venda/nova?cliente=${pet.clienteId}&pet=${pet.id}` : `/pet/${pet.id}${depois === 'receita' ? '/documentos' : ''}`);
  };
  const area = (k: 'queixa' | 'anamnese' | 'exameFisico' | 'exames' | 'conduta', rotulo: string, linhas: number, dica = '') => <Campo rotulo={rotulo} span={4}><textarea id={`at-${k}`} rows={linhas} value={f[k] ?? ''} placeholder={dica} onChange={(e) => set({ [k]: e.target.value })} /></Campo>;
  return (
    <div className="pagina">
      <Cabecalho titulo={existente ? 'Editar atendimento' : 'Novo atendimento'} sub={`${pet.nome} • ${ESPECIES[pet.especie]} • ${pet.raca}${pet.nascimento ? ` • ${idadeTexto(pet.nascimento)}` : ''}`}>
        <button className="btn btn-fantasma" onClick={() => history.back()}>Cancelar</button>
        <button className="btn btn-primario" onClick={() => salvar('ficha')}><Save size={16} /> Salvar</button>
      </Cabecalho>
      {!vets.length && <div className="alerta-box"><span>Nenhum médico-veterinário cadastrado. <a href={NUVEM ? '#/admin' : '#/equipe'}>Cadastrar agora</a></span></div>}
      {pet.alergias && <div className="alerta-box"><span><b>Alergias:</b> {pet.alergias}</span></div>}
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
      <div className="rodape-form"><button className="btn btn-secundario" onClick={() => salvar('receita')}>Salvar e fazer receita</button><button className="btn btn-secundario" onClick={() => salvar('venda')}>Salvar e cobrar</button><button className="btn btn-primario" onClick={() => salvar('ficha')}><Save size={16} /> Salvar</button></div>
    </div>
  );
}
