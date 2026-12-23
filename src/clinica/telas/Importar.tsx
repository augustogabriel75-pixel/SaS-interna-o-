import { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileUp, Upload } from 'lucide-react';
import { useStore } from '../../store';
import { Campo, Chips, useToast } from '../../components/ui';
import { useDados, useLista } from '../dados';
import { baixarCsv, Cabecalho, useUsuario } from '../comum';
import { CAMPOS, decodificar, lerTabela, montarImportacao, sugerirMapa, type Mapa, type TipoImportacao } from '../importar';
import { cadastroDaInternacao } from '../regras';
import type { Operacao } from '../tipos';

const TIPOS: { v: TipoImportacao; r: string }[] = [{ v: 'clientes', r: '1. Clientes' }, { v: 'pets', r: '2. Animais' }, { v: 'produtos', r: '3. Produtos e serviços' }, { v: 'vacinas', r: '4. Vacinas e retornos' }];
const LOTE = 200;

export default function Importar() {
  const { gravar } = useDados();
  const { db, atualizar } = useStore();
  const toast = useToast();
  const eu = useUsuario();
  const clientes = useLista('clientes');
  const pets = useLista('pets');
  const produtos = useLista('produtos');
  const preventivos = useLista('preventivos');
  const movimentos = useLista('movimentos');
  const [tipo, setTipo] = useState<TipoImportacao>('clientes');
  const [tabela, setTabela] = useState<string[][] | null>(null);
  const [mapa, setMapa] = useState<Mapa>({});
  const [ligar, setLigar] = useState(true);
  const [feito, setFeito] = useState('');
  const abrir = (texto: string, t = tipo) => {
    const x = lerTabela(texto);
    if (x.length < 2) return toast('Não achei linhas: a primeira precisa ter os títulos das colunas', 'erro');
    setTabela(x); setMapa(sugerirMapa(t, x[0])); setFeito('');
  };
  const arquivo = async (f?: File) => {
    if (!f) return;
    if (/\.(xlsx?|ods|pdf)$/i.test(f.name)) return toast('Abra a planilha no Excel, selecione tudo (Ctrl+T), copie e cole no quadro abaixo', 'erro');
    abrir(decodificar(await f.arrayBuffer()));
  };
  const previa = useMemo(() => tabela && montarImportacao(tipo, tabela.slice(1), mapa, { clientes, pets, produtos, preventivos, comMovimento: new Set(movimentos.map((m) => m.produtoId)), agora: new Date().toISOString(), por: eu, ligarRetornos: ligar }), [tabela, tipo, mapa, clientes, pets, produtos, preventivos, movimentos, eu, ligar]);
  const faltam = CAMPOS[tipo].filter((c) => c.obrigatorio && mapa[c.k] === undefined);
  const resumo = previa ? [...Object.entries(previa.novos).map(([k, n]) => `${n} ${k} novo(s)`), previa.atualizados && `${previa.atualizados} completado(s)`, previa.repetidos && `${previa.repetidos} já existente(s)`].filter(Boolean).join(' • ') || 'Nada novo' : '';
  const confirmar = () => {
    for (let i = 0; i < previa!.ops.length; i += LOTE) gravar(previa!.ops.slice(i, i + LOTE));
    setFeito(resumo); setTabela(null);
    toast('Importação concluída');
  };
  const soltos = db.pacientes.filter((p) => !p.petId);
  const ligarInternacoes = () => {
    const ops: Operacao[] = [];
    const cs = [...clientes], ps = [...pets];
    const elos = new Map<string, { clienteId: string; petId: string }>();
    for (const p of soltos) {
      if (!p.tutor.nome.trim()) continue;
      const r = cadastroDaInternacao(p, cs, ps, new Date().toISOString());
      r.ops.forEach((o) => { ops.push(o); if (o.colecao === 'clientes') cs.push(o.dados); if (o.colecao === 'pets') ps.push(o.dados); });
      elos.set(p.id, r);
    }
    for (let i = 0; i < ops.length; i += LOTE) gravar(ops.slice(i, i + LOTE));
    atualizar((d) => d.pacientes.forEach((p) => { const e = elos.get(p.id); if (e) { p.clienteId = e.clienteId; p.petId = e.petId; } }));
    toast(`${elos.size} internação(ões) ligada(s) ao cadastro`);
  };

  return (
    <div className="pagina">
      <Cabecalho titulo="Importar dados do sistema antigo" sub="Exporte as listas do sistema atual em Excel ou CSV e traga uma de cada vez, nesta ordem. Pode repetir: o que já existe não duplica." />
      <div className="cartao"><Chips<TipoImportacao> permitirLimpar={false} valor={tipo} onChange={(t) => { if (!t) return; setTipo(t); setFeito(''); if (tabela) setMapa(sugerirMapa(t, tabela[0])); }} opcoes={TIPOS} /></div>
      {feito && <div className="alerta-box info"><CheckCircle2 size={16} /><span>{feito}</span></div>}
      {!tabela ? (
        <section className="cartao aba-conteudo">
          <label className="btn btn-primario alinha-inicio"><FileUp size={16} /> Escolher arquivo CSV<input id="imp-arquivo" type="file" hidden accept=".csv,.txt,.tsv,.xls,.xlsx" onChange={(e) => { void arquivo(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <Campo rotulo="Ou copie as células no Excel (com os títulos) e cole aqui"><textarea id="imp-colar" rows={6} placeholder={tipo === 'clientes' ? 'Nome    Celular    CPF    E-mail…' : tipo === 'pets' ? 'Animal    Proprietário    Espécie    Raça…' : tipo === 'produtos' ? 'Nome    Preço    Custo    Estoque    NCM…' : 'Animal    Proprietário    Vacina    Data    Próxima…'} onChange={(e) => { if (e.target.value.includes('\n')) { abrir(e.target.value); e.target.value = ''; } }} /></Campo>
        </section>
      ) : (
        <>
          <section className="cartao"><h2 className="cartao-titulo">Confira as colunas ({tabela.length - 1} linhas)</h2>
            <div className="grade-form g4">{CAMPOS[tipo].map((c) => <Campo key={c.k} rotulo={c.r + (c.obrigatorio ? ' *' : '')}><select value={mapa[c.k] ?? ''} onChange={(e) => setMapa({ ...mapa, [c.k]: e.target.value === '' ? undefined : +e.target.value })}><option value="">— não tem —</option>{tabela[0].map((h, i) => <option key={i} value={i}>{h || `Coluna ${i + 1}`}{tabela[1][i] ? ` (ex.: ${tabela[1][i].slice(0, 24)})` : ''}</option>)}</select></Campo>)}</div>
            {tipo === 'produtos' && <label className="check mt"><input type="checkbox" checked={ligar} onChange={(e) => setLigar(e.target.checked)} /> Ligar o aviso de retorno em vacinas, vermífugos e carrapaticidas reconhecidos pelo nome</label>}
          </section>
          <section className="cartao"><h2 className="cartao-titulo">Resultado antes de gravar</h2>
            {faltam.length ? <p className="txt-perigo">Falta indicar a coluna: {faltam.map((c) => c.r).join(', ')}</p> : <p id="imp-resumo"><b>{resumo}</b></p>}
            {!faltam.length && previa!.problemas.length > 0 && <details><summary className="txt-alerta">{previa!.problemas.length} linha(s) para conferir</summary><ul>{previa!.problemas.slice(0, 20).map((p) => <li key={p.linha}>Linha {p.linha}: {p.motivo}</li>)}</ul><button className="btn btn-sm btn-secundario" onClick={() => baixarCsv('linhas-com-problema.csv', [['Motivo', ...tabela[0]], ...previa!.problemas.map((p) => [p.motivo, ...tabela[p.linha - 1]])])}><Download size={14} /> Baixar estas linhas para corrigir</button></details>}
          </section>
          <div className="rodape-form"><button className="btn btn-fantasma" onClick={() => setTabela(null)}>Trocar arquivo</button><button id="imp-confirmar" className="btn btn-primario" disabled={faltam.length > 0 || !previa!.ops.length} onClick={confirmar}><Upload size={16} /> Importar</button></div>
        </>
      )}
      {soltos.length > 0 && <section className="cartao linha-equipe"><div><h2 className="cartao-titulo">Internações já registradas aqui</h2><p className="muted sem-margem">{soltos.length} internação(ões) ainda sem ligação com o cadastro de clientes.</p></div><button className="btn btn-secundario" onClick={ligarInternacoes}>Criar cadastro a partir delas</button></section>}
    </div>
  );
}
