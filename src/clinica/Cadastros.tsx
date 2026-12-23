import { useState } from 'react';
import { Circle, CircleCheck, CircleX } from 'lucide-react';
import { Badge, Campo, Chips, Modal, useToast } from '../components/ui';
import { RACAS_CAES, RACAS_GATOS } from '../data/diagnosticos';
import { soDigitos } from '../utils/format';
import { useDados, useGestao, useLista } from './dados';
import { ESPECIES, Num } from './comum';
import { conferirCadastro, dia, documentoValido, idadeTexto, novoId } from './regras';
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

/** `emPagina` mostra o formulário na própria tela em vez de uma janela */
export function ClienteForm({ existente, inicial, emPagina, onFechar, onSalvo }: { existente?: Cliente; inicial?: Partial<Cliente>; emPagina?: boolean; onFechar: () => void; onSalvo?: (c: Cliente, p?: Pet) => void }) {
  const { gravar } = useDados();
  const clientes = useLista('clientes');
  const toast = useToast();
  const [f, setF] = useState<Partial<Cliente>>(() => existente ?? { nome: '', telefone: '', ...inicial });
  const [pet, setPet] = useState(petNovo);
  const [id] = useState(() => existente?.id ?? novoId());
  const set = (x: Partial<Cliente>) => setF((a) => ({ ...a, ...x }));
  const g = useGestao();
  const [cnpj, setCnpj] = useState(() => soDigitos(f.cpfCnpj ?? '').length > 11);
  const conferencia = conferirCadastro(f, clientes, id);
  const menor = !cnpj && conferencia.find((x) => x.id === 'idade')!.ok === false;
  const obrigatorio = !existente && !cnpj && g.exigirCpf ? ' *' : '';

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
    if (cnpj ? doc && doc.length !== 14 : doc && doc.length !== 11) return toast(`Confira se o número é mesmo um ${cnpj ? 'CNPJ' : 'CPF'}`, 'erro');
    if (!cnpj) {
      const problema = conferencia.find((x) => x.ok === false && (x.id !== 'repetido' || !existente || existente.cpfCnpj !== f.cpfCnpj)) ?? (!existente && (g.exigirCpf || doc) ? conferencia.find((x) => x.ok === undefined) : undefined);
      if (problema) return toast(problema.erro ?? problema.r, 'erro');
    }
    const c: Cliente = { ...(f as Cliente), id, nome: f.nome.trim(), telefone: f.telefone?.trim() ?? '', nascimento: limpo(f.nascimento), criadoEm: existente?.criadoEm ?? new Date().toISOString() };
    const p = !existente && pet.nome?.trim() ? montarPet(pet, id) : undefined;
    gravar([{ colecao: 'clientes', dados: c }, ...(p ? [{ colecao: 'pets', dados: p } satisfies Operacao] : [])]);
    toast(existente ? 'Cadastro atualizado' : `${c.nome} cadastrado(a)`);
    (onSalvo ?? onFechar)(c, p);
  };

  const texto = (k: 'rg' | 'email' | 'telefone2' | 'telefoneFixo' | 'contato' | 'contato2' | 'contatoFixo' | 'logradouro' | 'numero' | 'complemento' | 'bairro' | 'cidade' | 'codigoAntigo', rotulo: string, span?: 1 | 2 | 3 | 4) => <Campo rotulo={rotulo} span={span}><input id={`cli-${k}`} inputMode={k.startsWith('telefone') ? 'tel' : undefined} value={f[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} /></Campo>;
  const campos = (
    <>
      <div className="grade-form g4">
        <Campo rotulo="Nome completo *" span={2}><input id="cli-nome" autoFocus={!existente} value={f.nome ?? ''} onChange={(e) => set({ nome: e.target.value })} /></Campo>
        <Campo rotulo={`Data de nascimento${cnpj ? '' : obrigatorio}`}><input id="cli-nascimento" type="date" max={dia()} value={f.nascimento ?? ''} onChange={(e) => set({ nascimento: e.target.value })} /></Campo>
        {texto('codigoAntigo', 'Código da carteirinha')}
        <div className="campo span-4"><div className="linha-inline">{([[false, 'CPF'], [true, 'CNPJ']] as const).map(([v, r]) => <label key={r} className="check"><input type="radio" name="cli-tipo-doc" checked={cnpj === v} onChange={() => setCnpj(v)} /> {r}</label>)}</div></div>
        <Campo rotulo={cnpj ? 'CNPJ' : `CPF${obrigatorio}`} span={cnpj ? 2 : 1} dica={doc.length >= 11 && !documentoValido(doc) ? <Badge tom="perigo">Inválido</Badge> : 'Sai na nota fiscal'}><input id="cli-doc" inputMode="numeric" value={f.cpfCnpj ?? ''} onChange={(e) => set({ cpfCnpj: e.target.value })} /></Campo>
        {!cnpj && texto('rg', 'RG')}
        {texto('email', 'E-mail', 2)}
        <Campo rotulo="Celular / WhatsApp" span={2}><input id="cli-tel" inputMode="tel" value={f.telefone ?? ''} onChange={(e) => set({ telefone: e.target.value })} placeholder="(63) 99999-9999" /></Campo>
        {texto('contato', 'Nome do contato do celular', 2)}
        {igual && <div className="alerta-box span-4"><span>Já existe cadastro com este telefone ou CPF: <a href={`#/cliente/${igual.id}`} onClick={onFechar}><b>{igual.nome}</b></a></span></div>}
        {!cnpj && <div className={`conferencia span-4 ${menor ? 'bloqueada' : ''}`} role="status">
          <b>Conferência do cadastro</b>
          <ul>{conferencia.map((x) => <li key={x.id} className={x.ok ? 'txt-ok' : x.ok === false ? 'txt-perigo' : 'muted'}>{x.ok ? <CircleCheck size={16} /> : x.ok === false ? <CircleX size={16} /> : <Circle size={16} />} {x.r}</li>)}</ul>
          {menor ? <p className="sem-margem"><b>Cadastro bloqueado.</b> O responsável pelo animal precisa ter 18 anos ou mais. Cadastre um adulto da família.</p>
            : <small>O número do CPF não informa a idade: o sistema calcula pela data de nascimento. Para confirmar se a data é mesmo a do CPF, use a <a href="https://www.gov.br/pt-br/servicos/consultar-cadastro-de-pessoas-fisicas" target="_blank" rel="noreferrer">consulta gratuita da Receita Federal</a>, que só mostra o resultado quando os dois combinam.</small>}
        </div>}
        {texto('telefone2', 'Celular (secundário)', 2)}{texto('contato2', 'Nome do contato do celular (secundário)', 2)}
        {texto('telefoneFixo', 'Telefone', 2)}{texto('contatoFixo', 'Nome do contato do telefone', 2)}
        <Campo rotulo="CEP"><input id="cli-cep" inputMode="numeric" value={f.cep ?? ''} onChange={(e) => cep(e.target.value)} /></Campo>
        {texto('logradouro', 'Endereço', 2)}{texto('numero', 'Número')}{texto('complemento', 'Complemento')}{texto('bairro', 'Bairro')}{texto('cidade', 'Cidade')}
        <Campo rotulo="Estado"><input maxLength={2} value={f.uf ?? ''} onChange={(e) => set({ uf: e.target.value.toUpperCase() })} /></Campo>
        <Campo rotulo="Como nos conheceu?" span={2}><input list="origens" value={f.origem ?? ''} onChange={(e) => set({ origem: e.target.value })} /><datalist id="origens">{['Indicação', 'Instagram', 'Google', 'Passou em frente', 'Outro cliente'].map((o) => <option key={o} value={o} />)}</datalist></Campo>
        <Campo rotulo="Observações" span={2}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} /></Campo>
        {existente && <label className="check span-4"><input type="checkbox" checked={!!f.naoContatar} onChange={(e) => set({ naoContatar: e.target.checked })} /> Pediu para não receber mensagens</label>}
      </div>
      {!existente && (
        <>
          <h4>Primeiro animal (opcional)</h4>
          <div className="grade-form g3">
            <CamposPet f={pet} set={(x) => setPet((a) => ({ ...a, ...x }))} />
            <Campo rotulo="Peso (kg)"><Num valor={pet.pesoAtual} onChange={(n) => setPet((a) => ({ ...a, pesoAtual: n || undefined }))} /></Campo>
          </div>
        </>
      )}
    </>
  );
  if (emPagina) return <div className="aba-conteudo">{campos}<div className="acoes"><button type="button" className="btn btn-primario btn-largo" disabled={menor} onClick={salvar}>{existente ? 'Salvar cadastro' : 'Cadastrar cliente'}</button>{!existente && <button type="button" className="btn btn-perigo btn-largo" onClick={onFechar}>Cancelar cadastro</button>}</div></div>;
  return (
    <Modal aberto largo onFechar={onFechar} titulo={existente ? `Editar ${existente.nome}` : 'Novo cliente'} rodape={<><span className="flex1" /><button type="button" className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button type="button" className="btn btn-primario" disabled={menor} onClick={salvar}>Salvar cliente</button></>}>
      {campos}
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
        <Campo rotulo="Carteirinha"><input value={f.codigoAntigo ?? ''} onChange={(e) => set({ codigoAntigo: e.target.value })} /></Campo>
        <Campo rotulo="Microchip"><input value={f.microchip ?? ''} onChange={(e) => set({ microchip: e.target.value })} /></Campo>
        <Campo rotulo="Alergias" span={2}><input value={f.alergias ?? ''} onChange={(e) => set({ alergias: e.target.value })} /></Campo>
        {existente && <Campo rotulo="Data do óbito" dica="Para de gerar retornos e mensagens"><input type="date" value={f.obitoEm ?? ''} onChange={(e) => set({ obitoEm: e.target.value })} /></Campo>}
        <Campo rotulo="Observações" span={3}><input value={f.obs ?? ''} onChange={(e) => set({ obs: e.target.value })} placeholder="Temperamento, doenças crônicas, cuidados…" /></Campo>
      </div>
    </Modal>
  );
}
