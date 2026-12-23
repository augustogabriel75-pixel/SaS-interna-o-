import { useState } from 'react';
import { Badge, Campo, Chips, Modal, useToast } from '../components/ui';
import { RACAS_CAES, RACAS_GATOS } from '../data/diagnosticos';
import { soDigitos } from '../utils/format';
import { useDados, useLista } from './dados';
import { ESPECIES, Num } from './comum';
import { documentoValido, idadeTexto, novoId } from './regras';
import type { Cliente, EspeciePet, Operacao, Pet } from './tipos';

const limpo = (s?: string) => s?.trim() || undefined;

export function CamposPet({ f, set, prefixo = 'pet' }: { f: Partial<Pet> & { pesoAtual?: number }; set: (x: Partial<Pet> & { pesoAtual?: number }) => void; prefixo?: string }) {
  const racas = f.especie === 'felina' ? RACAS_GATOS : f.especie === 'canina' ? RACAS_CAES : [];
  return (
    <>
      <Campo rotulo="Nome do pet *"><input id={`${prefixo}-nome`} value={f.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></Campo>
      <Campo rotulo="Espécie"><select value={f.especie} onChange={(e) => set({ especie: e.target.value as EspeciePet, raca: 'SRD' })}>{Object.entries(ESPECIES).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select></Campo>
      <Campo rotulo="Raça"><input list={`${prefixo}-racas`} value={f.raca ?? ''} onChange={(e) => set({ raca: e.target.value })} /><datalist id={`${prefixo}-racas`}>{racas.map((r) => <option key={r} value={r} />)}</datalist></Campo>
      <Campo rotulo="Nascimento" dica={idadeTexto(f.nascimento)}><input type="date" value={f.nascimento ?? ''} onChange={(e) => set({ nascimento: e.target.value })} /></Campo>
      <Campo rotulo="Sexo"><Chips<'macho' | 'femea'> permitirLimpar={false} valor={f.sexo} onChange={(v) => v && set({ sexo: v })} opcoes={[{ v: 'macho', r: 'Macho' }, { v: 'femea', r: 'Fêmea' }]} /></Campo>
      <Campo rotulo="Castrado(a)"><Chips<boolean> permitirLimpar={false} valor={!!f.castrado} onChange={(v) => set({ castrado: !!v })} opcoes={[{ v: true, r: 'Sim' }, { v: false, r: 'Não' }]} /></Campo>
    </>
  );
}

const petNovo = (): Partial<Pet> & { pesoAtual?: number } => ({ especie: 'canina', raca: 'SRD', sexo: 'macho', castrado: false });

function montarPet(f: Partial<Pet> & { pesoAtual?: number }, clienteId: string, existente?: Pet): Pet {
  const { pesoAtual, ...r } = f;
  const pesos = existente?.pesos ?? [];
  return {
    ...(existente ?? {}), ...(r as Pet), id: existente?.id ?? novoId(), clienteId, nome: f.nome!.trim(), raca: f.raca?.trim() || 'SRD', nascimento: limpo(f.nascimento),
    pesos: pesoAtual && pesoAtual !== pesos[pesos.length - 1]?.kg ? [...pesos, { id: novoId(), data: new Date().toISOString(), kg: pesoAtual }] : pesos,
    criadoEm: existente?.criadoEm ?? new Date().toISOString(),
  };
}

export function ClienteForm({ existente, inicial, onFechar, onSalvo }: { existente?: Cliente; inicial?: Partial<Cliente>; onFechar: () => void; onSalvo?: (c: Cliente, p?: Pet) => void }) {
  const { gravar } = useDados();
  const clientes = useLista('clientes');
  const toast = useToast();
  const [f, setF] = useState<Partial<Cliente>>(() => existente ?? { nome: '', telefone: '', ...inicial });
  const [pet, setPet] = useState(petNovo);
  const [id] = useState(() => existente?.id ?? novoId());
  const set = (x: Partial<Cliente>) => setF((a) => ({ ...a, ...x }));

  const cep = async (v: string) => {
    set({ cep: v });
    if (soDigitos(v).length !== 8) return;
    try {
      const r = (await (await fetch(`https://viacep.com.br/ws/${soDigitos(v)}/json/`)).json()) as { erro?: boolean; logradouro: string; bairro: string; localidade: string; uf: string; ibge: string };
      if (!r.erro) setF((a) => ({ ...a, logradouro: r.logradouro || a.logradouro, bairro: r.bairro || a.bairro, cidade: r.localidade, uf: r.uf, codigoMunicipio: r.ibge }));
    } catch { /* sem internet: preenche à mão */ }
  };

  const tel = soDigitos(f.telefone ?? '');
  const doc = soDigitos(f.cpfCnpj ?? '');
  const igual = clientes.find((c) => c.id !== id && ((tel.length >= 8 && soDigitos(c.telefone).endsWith(tel.slice(-8))) || (doc.length >= 11 && soDigitos(c.cpfCnpj ?? '') === doc)));

  const salvar = () => {
    if (!f.nome?.trim()) return toast('Informe o nome do cliente', 'erro');
    if (doc && !documentoValido(doc)) return toast('CPF ou CNPJ inválido: confira os números', 'erro');
    const c: Cliente = { ...(f as Cliente), id, nome: f.nome.trim(), telefone: f.telefone?.trim() ?? '', nascimento: limpo(f.nascimento), criadoEm: existente?.criadoEm ?? new Date().toISOString() };
    const p = !existente && pet.nome?.trim() ? montarPet(pet, id) : undefined;
    gravar([{ colecao: 'clientes', dados: c }, ...(p ? [{ colecao: 'pets', dados: p } satisfies Operacao] : [])]);
    toast(existente ? 'Cadastro atualizado' : `${c.nome} cadastrado(a)`);
    (onSalvo ?? onFechar)(c, p);
  };

  return (
    <Modal aberto largo onFechar={onFechar} titulo={existente ? `Editar ${existente.nome}` : 'Novo cliente'} rodape={<><span className="flex1" /><button type="button" className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button type="button" className="btn btn-primario" onClick={salvar}>Salvar cliente</button></>}>
      <div className="grade-form g3">
        <Campo rotulo="Nome completo *" span={2}><input id="cli-nome" autoFocus value={f.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></Campo>
        <Campo rotulo="WhatsApp / telefone"><input id="cli-tel" inputMode="tel" value={f.telefone ?? ''} onChange={(e) => set({ telefone: e.target.value })} placeholder="(63) 99999-9999" /></Campo>
        <Campo rotulo="CPF / CNPJ" dica={doc.length >= 11 && !documentoValido(doc) ? <Badge tom="perigo">Inválido</Badge> : 'Sai na nota fiscal'}><input id="cli-doc" inputMode="numeric" value={f.cpfCnpj ?? ''} onChange={(e) => set({ cpfCnpj: e.target.value })} /></Campo>
        <Campo rotulo="E-mail"><input type="email" value={f.email ?? ''} onChange={(e) => set({ email: e.target.value })} /></Campo>
        <Campo rotulo="Nascimento"><input type="date" value={f.nascimento ?? ''} onChange={(e) => set({ nascimento: e.target.value })} /></Campo>
        {igual && <div className="alerta-box span-4"><span>Já existe cadastro com este telefone ou CPF: <a href={`#/cliente/${igual.id}`} onClick={onFechar}><b>{igual.nome}</b></a></span></div>}
        <Campo rotulo="CEP"><input inputMode="numeric" value={f.cep ?? ''} onChange={(e) => cep(e.target.value)} /></Campo>
        <Campo rotulo="Endereço"><input value={f.logradouro ?? ''} onChange={(e) => set({ logradouro: e.target.value })} /></Campo>
        <Campo rotulo="Número"><input value={f.numero ?? ''} onChange={(e) => set({ numero: e.target.value })} /></Campo>
        <Campo rotulo="Bairro"><input value={f.bairro ?? ''} onChange={(e) => set({ bairro: e.target.value })} /></Campo>
        <Campo rotulo="Cidade"><input value={f.cidade ?? ''} onChange={(e) => set({ cidade: e.target.value })} /></Campo>
        <Campo rotulo="UF"><input maxLength={2} value={f.uf ?? ''} onChange={(e) => set({ uf: e.target.value.toUpperCase() })} /></Campo>
        <Campo rotulo="Como conheceu a clínica"><input list="origens" value={f.origem ?? ''} onChange={(e) => set({ origem: e.target.value })} /><datalist id="origens">{['Indicação', 'Instagram', 'Google', 'Passou em frente', 'Outro cliente'].map((o) => <option key={o} value={o} />)}</datalist></Campo>
        <Campo rotulo="Observações" span={2}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        {existente && <label className="check span-4"><input type="checkbox" checked={!!f.naoContatar} onChange={(e) => set({ naoContatar: e.target.checked })} /> Pediu para não receber mensagens</label>}
      </div>
      {!existente && (
        <>
          <h4>Primeiro pet (opcional)</h4>
          <div className="grade-form g3">
            <CamposPet f={pet} set={(x) => setPet((a) => ({ ...a, ...x }))} />
            <Campo rotulo="Peso (kg)"><Num valor={pet.pesoAtual} onChange={(n) => setPet((a) => ({ ...a, pesoAtual: n || undefined }))} /></Campo>
          </div>
        </>
      )}
    </Modal>
  );
}

export function PetForm({ clienteId, existente, onFechar, onSalvo }: { clienteId: string; existente?: Pet; onFechar: () => void; onSalvo?: (p: Pet) => void }) {
  const { gravar } = useDados();
  const toast = useToast();
  const [f, setF] = useState<Partial<Pet> & { pesoAtual?: number }>(() => (existente ? { ...existente, pesoAtual: existente.pesos[existente.pesos.length - 1]?.kg } : petNovo()));
  const set = (x: typeof f) => setF((a) => ({ ...a, ...x }));
  const salvar = () => {
    if (!f.nome?.trim()) return toast('Informe o nome do pet', 'erro');
    const p = montarPet({ ...f, obitoEm: limpo(f.obitoEm) }, clienteId, existente);
    gravar({ colecao: 'pets', dados: p });
    toast(existente ? 'Cadastro atualizado' : `${p.nome} cadastrado(a)`);
    onSalvo?.(p);
    onFechar();
  };
  return (
    <Modal aberto largo onFechar={onFechar} titulo={existente ? `Editar ${existente.nome}` : 'Novo pet'} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button className="btn btn-primario" onClick={salvar}>Salvar pet</button></>}>
      <div className="grade-form g3">
        <CamposPet f={f} set={set} />
        <Campo rotulo="Peso (kg)"><Num valor={f.pesoAtual} onChange={(n) => set({ pesoAtual: n || undefined })} /></Campo>
        <Campo rotulo="Pelagem / cor"><input value={f.pelagem ?? ''} onChange={(e) => set({ pelagem: e.target.value })} /></Campo>
        <Campo rotulo="Microchip"><input value={f.microchip ?? ''} onChange={(e) => set({ microchip: e.target.value })} /></Campo>
        <Campo rotulo="Alergias" span={2}><input value={f.alergias ?? ''} onChange={(e) => set({ alergias: e.target.value })} /></Campo>
        {existente && <Campo rotulo="Data do óbito" dica="Para de gerar retornos e mensagens"><input type="date" value={f.obitoEm ?? ''} onChange={(e) => set({ obitoEm: e.target.value })} /></Campo>}
        <Campo rotulo="Observações" span={3}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} placeholder="Temperamento, doenças crônicas, cuidados…" /></Campo>
      </div>
    </Modal>
  );
}
