import { useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { NUVEM, supabase } from '../../lib/supabase';
import { useStore } from '../../store';
import { Campo, Chips, useToast } from '../../components/ui';
import { gestao, GESTAO_PADRAO } from '../config';
import { useGestao } from '../dados';
import { Num } from '../comum';
import { documentoValido, novoId } from '../regras';
import type { ConfigFiscal, ConfigGestao as CG, TipoDocumento } from '../tipos';

export default function ConfigGestao({ irPara }: { irPara?: string }) {
  useEffect(() => { if (irPara) document.getElementById(`cfg-${irPara}`)?.scrollIntoView(); }, [irPara]);
  const { atualizar } = useStore();
  const g = useGestao();
  // grava sempre a configuração completa: o servidor lê estes campos direto do banco
  const mudar = (fn: (x: CG) => void) => atualizar((d) => { const x = structuredClone(gestao(d.config)); fn(x); d.config.gestao = x; });
  const num = (r: string, k: 'diasSumido' | 'diasAvisoRetorno' | 'diasAvisoValidade' | 'horaAbre' | 'horaFecha' | 'duracaoPadraoMin', dica?: string) => <Campo rotulo={r} dica={dica}><Num valor={g[k]} onChange={(n) => mudar((x) => { x[k] = n; })} /></Campo>;
  const taxa = (r: string, k: keyof CG['taxas']) => <Campo rotulo={r}><Num valor={g.taxas[k]} onChange={(n) => mudar((x) => { x.taxas[k] = n; })} /></Campo>;
  const msg = (r: string, k: keyof CG['mensagens']) => <Campo rotulo={r}><textarea rows={3} value={g.mensagens[k]} onChange={(e) => mudar((x) => { x.mensagens[k] = e.target.value; })} /></Campo>;
  return (
    <>
      <section className="cartao"><h2 className="cartao-titulo">Avisos e agenda</h2><div className="grade-form g3">
        {num('Cliente sumido depois de (dias)', 'diasSumido')}{num('Avisar retorno com antecedência de (dias)', 'diasAvisoRetorno')}{num('Avisar validade com antecedência de (dias)', 'diasAvisoValidade')}
        {num('Agenda abre às (hora)', 'horaAbre')}{num('Agenda fecha às (hora)', 'horaFecha')}{num('Duração padrão (min)', 'duracaoPadraoMin')}
      </div></section>
      <section className="cartao"><h2 className="cartao-titulo">Cadastro de clientes</h2><label className="check"><input id="cfg-cpf" type="checkbox" checked={g.exigirCpf} onChange={(e) => mudar((x) => { x.exigirCpf = e.target.checked; })} /> Exigir CPF e data de nascimento em cliente novo</label><small className="bloco muted">Menor de 18 anos fica sempre bloqueado.</small></section>
      <section className="cartao"><h2 className="cartao-titulo">Taxas da maquininha (%)</h2><div className="grade-form g4">{taxa('Débito', 'debito')}{taxa('Crédito à vista', 'credito')}{taxa('Crédito parcelado', 'creditoParcelado')}{taxa('Pix', 'pix')}</div></section>
      <div id="cfg-notas" />
      <Fiscal f={g.fiscal} mudar={(x) => mudar((y) => { Object.assign(y.fiscal, x); })} />
      <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Mensagens de WhatsApp</h2><button className="btn btn-sm btn-fantasma" onClick={() => mudar((x) => { x.mensagens = { ...GESTAO_PADRAO.mensagens }; })}><RotateCcw size={14} /> Voltar ao padrão</button></div>
        <small className="muted">Use {'{tutor} {pet} {item} {data} {hora} {valor} {clinica}'} que o sistema troca pelos dados.</small>
        <div className="grade-form g2 mt">{msg('Retorno de vacina e outros', 'retorno')}{msg('Cliente sumido', 'sumido')}{msg('Confirmação de horário', 'agenda')}{msg('Aniversário', 'aniversario')}{msg('Cobrança', 'cobranca')}{msg('Taxi Dog a caminho', 'taxi')}</div></section>
      <section className="cartao" id="cfg-modelos"><div className="secao-cab"><h2 className="cartao-titulo">Modelos de receitas, exames, termos e atestados</h2><button className="btn btn-sm btn-secundario" onClick={() => mudar((x) => { x.termos.push({ id: novoId(), titulo: 'Novo modelo', tipo: 'termo', texto: '' }); })}><Plus size={14} /> Novo modelo</button></div>
        <small className="muted">Também aceitam {'{cpf} {especie} {raca} {sexo} {idade}'}.</small>
        {g.termos.map((t, i) => <details key={t.id} className="mt"><summary><b>{t.titulo}</b></summary><div className="grade-form g2 mt"><Campo rotulo="Título"><input value={t.titulo} onChange={(e) => mudar((x) => { x.termos[i].titulo = e.target.value; })} /></Campo><Campo rotulo="Quem assina"><select value={t.tipo} onChange={(e) => mudar((x) => { x.termos[i].tipo = e.target.value as TipoDocumento; })}><option value="termo">Tutor e veterinário (termo)</option><option value="atestado">Só o veterinário (atestado)</option><option value="receita">Só o veterinário (receita)</option><option value="exame">Só o veterinário (pedido de exame)</option></select></Campo><Campo rotulo="Texto" span={2}><textarea rows={7} value={t.texto} onChange={(e) => mudar((x) => { x.termos[i].texto = e.target.value; })} /></Campo></div><button className="btn btn-sm btn-fantasma" onClick={() => mudar((x) => { x.termos.splice(i, 1); })}><Trash2 size={14} /> Remover modelo</button></details>)}
      </section>
      <section className="cartao"><h2 className="cartao-titulo">Categorias</h2><div className="grade-form g2">
        <Categorias r="Produtos e serviços (uma por linha)" v={g.categoriasProduto} onChange={(v) => mudar((x) => { x.categoriasProduto = v; })} /><Categorias r="Despesas (uma por linha)" v={g.categoriasDespesa} onChange={(v) => mudar((x) => { x.categoriasDespesa = v; })} />
      </div></section>
    </>
  );
}

function Categorias({ r, v, onChange }: { r: string; v: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState(v.join('\n'));
  return <Campo rotulo={r}><textarea rows={6} value={t} onChange={(e) => setT(e.target.value)} onBlur={() => onChange([...new Set(t.split('\n').map((x) => x.trim()).filter(Boolean))])} /></Campo>;
}

const jsonOk = (s: string) => { if (!s.trim()) return true; try { const x = JSON.parse(s); return typeof x === 'object' && x && !Array.isArray(x); } catch { return false; } };

function Fiscal({ f, mudar }: { f: ConfigFiscal; mudar: (x: Partial<ConfigFiscal>) => void }) {
  const toast = useToast();
  const [teste, setTeste] = useState<{ homologacao: boolean; producao: boolean } | null>(null);
  const conferir = async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const r = await fetch('/api/notas', { headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` } });
      if (!(r.headers.get('content-type') ?? '').includes('json')) return toast('O emissor de notas não está publicado neste endereço', 'erro');
      const j = await r.json();
      if (!r.ok) return toast(j.erro, 'erro');
      setTeste(j);
    } catch { toast('Sem conexão com o emissor', 'erro'); }
  };
  const txt = (r: string, k: keyof ConfigFiscal, dica?: string) => <Campo rotulo={r} dica={dica}><input value={f[k] as string} onChange={(e) => mudar({ [k]: e.target.value })} /></Campo>;
  const check = (r: string, k: 'ativo' | 'autoProduto' | 'autoServico') => <label className="check"><input id={`fis-${k}`} type="checkbox" checked={f[k]} onChange={(e) => mudar({ [k]: e.target.checked })} /> {r}</label>;
  return (
    <section className="cartao" id="fiscal"><h2 className="cartao-titulo">Nota fiscal</h2>
      <div className="aba-conteudo">
        {check('Emitir notas fiscais pelo sistema', 'ativo')}
        {f.ativo && <>
          {check('Produtos: emitir sozinha quando todos os pagamentos da venda forem marcados como recebidos', 'autoProduto')}
          {check('Serviços: emitir sozinha também (nota da prefeitura, NFS-e)', 'autoServico')}
          {NUVEM ? <div className="linha-inline"><button className="btn btn-sm btn-secundario" onClick={conferir}>Conferir ligação com o emissor</button>{teste && <span className={(f.ambiente === 'producao' ? teste.producao : teste.homologacao) ? 'txt-info' : 'txt-perigo'}>Chave de teste: {teste.homologacao ? 'cadastrada' : 'falta'} • Chave de produção: {teste.producao ? 'cadastrada' : 'falta'}</span>}</div> : <div className="alerta-box info"><span>Na demonstração as notas são simuladas. A emissão real funciona na versão publicada, com a conta do emissor Focus NFe.</span></div>}
          <Campo rotulo="Ambiente"><Chips<ConfigFiscal['ambiente']> permitirLimpar={false} valor={f.ambiente} onChange={(v) => v && mudar({ ambiente: v })} opcoes={[{ v: 'homologacao', r: 'Teste (sem valor fiscal)', tom: 'alerta' }, { v: 'producao', r: 'Produção (vale de verdade)', tom: 'ok' }]} /></Campo>
          <div className="grade-form g3">
            <Campo rotulo="CNPJ da clínica *" dica={f.cnpj && !documentoValido(f.cnpj) ? <span className="txt-perigo">CNPJ inválido</span> : undefined}><input id="fis-cnpj" value={f.cnpj} onChange={(e) => mudar({ cnpj: e.target.value })} /></Campo>
            {txt('Inscrição municipal', 'inscricaoMunicipal')}
            {txt('Código IBGE do município', 'codigoMunicipio', 'Porto Nacional: 1718204')}
            <Campo rotulo="Regime"><select value={f.opcaoSimples} onChange={(e) => mudar({ opcaoSimples: e.target.value as '1' })}><option value="3">Simples Nacional</option><option value="2">MEI</option><option value="1">Não optante</option></select></Campo>
            {txt('CFOP padrão', 'cfopPadrao')}{txt('CSOSN padrão', 'csosnPadrao', '102 = sem ST; 500 = ST já recolhida')}
            {txt('Código de serviço padrão', 'codigoServicoPadrao', '6 números, tabela nacional do ISS')}
          </div>
          <details><summary>Campos avançados (peça ao contador)</summary><div className="grade-form g3 mt">
            {txt('CST PIS/COFINS', 'pisCofinsPadrao')}{txt('CST IBS/CBS', 'cstIbsCbsPadrao')}{txt('Classificação IBS/CBS', 'classTribPadrao')}
            <Campo rotulo="Campos extras por produto (JSON)" dica={!jsonOk(f.extrasItem) ? <span className="txt-perigo">Texto inválido</span> : undefined}><textarea rows={3} value={f.extrasItem} onChange={(e) => mudar({ extrasItem: e.target.value })} /></Campo>
            <Campo rotulo="Campos extras do serviço (JSON)" dica={!jsonOk(f.extrasServico) ? <span className="txt-perigo">Texto inválido</span> : undefined}><textarea rows={3} value={f.extrasServico} onChange={(e) => mudar({ extrasServico: e.target.value })} /></Campo>
          </div></details>
        </>}
      </div>
    </section>
  );
}
