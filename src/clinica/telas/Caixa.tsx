import { useState } from 'react';
import { Banknote, Lock, Unlock } from 'lucide-react';
import { Badge, Campo, Modal, Vazio, useToast } from '../../components/ui';
import { fmtDataHora } from '../../utils/format';
import { useDados, useLista } from '../dados';
import { Cabecalho, FORMAS, Num, useCaixaAberto, useLimite, useUsuario } from '../comum';
import { caixaEsperado, moeda, novoId, r2, recebidoNoCaixa, soma } from '../regras';
import type { Caixa, FormaPagamento } from '../tipos';

export default function CaixaTela() {
  const { gravar } = useDados();
  const toast = useToast();
  const eu = useUsuario();
  const aberto = useCaixaAberto();
  const vendas = useLista('vendas');
  const caixas = useLista('caixas').filter((c) => c.fechadoEm).sort((a, b) => b.abertoEm.localeCompare(a.abertoEm));
  const [inicial, setInicial] = useState(0);
  const [mov, setMov] = useState<{ tipo: 'sangria' | 'suprimento'; valor: number; motivo: string } | null>(null);
  const [fechar, setFechar] = useState<{ contado?: number; obs: string } | null>(null);
  const { visiveis, mais } = useLimite(caixas, 30);
  const esperado = aberto ? caixaEsperado(aberto, vendas) : 0;
  const formas = aberto ? [...recebidoNoCaixa(aberto, vendas)] : [];
  const dif = fechar?.contado === undefined ? 0 : r2(fechar.contado - esperado);

  const registrar = () => {
    if (!mov || !(mov.valor > 0) || !mov.motivo.trim()) return toast('Informe o valor e o motivo', 'erro');
    if (mov.tipo === 'sangria' && mov.valor > esperado) return toast(`Só há ${moeda(esperado)} em dinheiro no caixa`, 'erro');
    gravar({ colecao: 'caixas', dados: { ...aberto!, movimentos: [...aberto!.movimentos, { id: novoId(), ...mov, motivo: mov.motivo.trim(), data: new Date().toISOString(), por: eu }] } });
    setMov(null);
  };
  return (
    <div className="pagina">
      <Cabecalho titulo="Caixa" sub={aberto ? `Aberto em ${fmtDataHora(aberto.abertoEm)} por ${aberto.abertoPor}` : 'Fechado'}>
        {aberto && <><button className="btn btn-secundario" onClick={() => setMov({ tipo: 'suprimento', valor: 0, motivo: '' })}>Colocar dinheiro</button><button className="btn btn-secundario" onClick={() => setMov({ tipo: 'sangria', valor: 0, motivo: '' })}>Retirar dinheiro</button><button className="btn btn-primario" onClick={() => setFechar({ obs: '' })}><Lock size={16} /> Fechar caixa</button></>}
      </Cabecalho>
      {!aberto ? (
        <section className="cartao"><h2 className="cartao-titulo">Abrir o caixa</h2><div className="linha-inline"><label className="campo"><span className="campo-rotulo">Dinheiro na gaveta agora</span><Num id="cx-inicial" casas={2} valor={inicial} onChange={setInicial} /></label><button className="btn btn-primario" onClick={() => { gravar({ colecao: 'caixas', dados: { id: novoId(), abertoEm: new Date().toISOString(), abertoPor: eu, valorInicial: inicial, movimentos: [] } }); toast('Caixa aberto'); }}><Unlock size={16} /> Abrir caixa</button></div></section>
      ) : (
        <div className="grade-resumo">
          <section className="cartao"><h2 className="cartao-titulo">Recebido desde a abertura</h2>
            <div className="lista-simples">{formas.map(([f, v]) => <div key={f} className="item-simples"><span className="flex1">{FORMAS[f as FormaPagamento]}</span><b>{moeda(v)}</b></div>)}{!formas.length && <p className="muted">Nada recebido ainda.</p>}{formas.length > 0 && <div className="item-simples"><b className="flex1">Total</b><b>{moeda(soma(formas.map(([, v]) => v)))}</b></div>}</div>
          </section>
          <section className="cartao"><h2 className="cartao-titulo">Dinheiro na gaveta</h2>
            <div className="lista-simples"><div className="item-simples"><span className="flex1">Abertura</span>{moeda(aberto.valorInicial)}</div><div className="item-simples"><span className="flex1">Vendas em dinheiro</span>{moeda(formas.find(([f]) => f === 'dinheiro')?.[1] ?? 0)}</div>
              {aberto.movimentos.map((m) => <div key={m.id} className="item-simples"><span className="flex1">{m.motivo}<small className="bloco muted">{fmtDataHora(m.data)} • {m.por}</small></span><span className={m.tipo === 'sangria' ? 'txt-perigo' : ''}>{m.tipo === 'sangria' ? '− ' : ''}{moeda(m.valor)}</span></div>)}
              <div className="item-simples"><b className="flex1">Deve haver</b><b>{moeda(esperado)}</b></div></div>
          </section>
        </div>
      )}
      <h2 className="cartao-titulo">Fechamentos anteriores</h2>
      {!caixas.length ? <Vazio icone={<Banknote size={32} />} titulo="Nenhum caixa fechado ainda" /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Abertura</th><th>Fechamento</th><th className="num">Esperado</th><th className="num">Contado</th><th>Diferença</th><th>Obs.</th></tr></thead><tbody>
        {visiveis.map((c) => { const d = r2((c.valorContado ?? 0) - (c.valorEsperado ?? 0)); return <tr key={c.id}><td>{fmtDataHora(c.abertoEm)}<small className="bloco muted">{c.abertoPor}</small></td><td>{fmtDataHora(c.fechadoEm!)}<small className="bloco muted">{c.fechadoPor}</small></td><td className="num">{moeda(c.valorEsperado ?? 0)}</td><td className="num">{moeda(c.valorContado ?? 0)}</td><td><Badge tom={d === 0 ? 'ok' : d < 0 ? 'perigo' : 'alerta'}>{d === 0 ? 'Bateu' : d < 0 ? `Faltou ${moeda(-d)}` : `Sobrou ${moeda(d)}`}</Badge></td><td>{c.obs}</td></tr>; })}
      </tbody></table></div>}
      {mais}
      <Modal aberto={!!mov} onFechar={() => setMov(null)} titulo={mov?.tipo === 'sangria' ? 'Retirar dinheiro do caixa' : 'Colocar dinheiro no caixa'} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setMov(null)}>Cancelar</button><button className="btn btn-primario" onClick={registrar}>Registrar</button></>}>
        {mov && <div className="grade-form g2"><Campo rotulo="Valor *"><Num casas={2} valor={mov.valor || undefined} onChange={(valor) => setMov({ ...mov, valor })} /></Campo><Campo rotulo="Motivo *"><input value={mov.motivo} placeholder={mov.tipo === 'sangria' ? 'Depósito, compra de gelo…' : 'Troco'} onChange={(e) => setMov({ ...mov, motivo: e.target.value })} /></Campo></div>}
      </Modal>
      <Modal aberto={!!fechar} onFechar={() => setFechar(null)} titulo="Fechar o caixa" rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setFechar(null)}>Voltar</button><button id="btn-fechar-caixa" className="btn btn-primario" disabled={fechar?.contado === undefined} onClick={() => { const c: Caixa = { ...aberto!, fechadoEm: new Date().toISOString(), fechadoPor: eu, valorContado: fechar!.contado, valorEsperado: esperado, obs: fechar!.obs.trim() || undefined }; gravar({ colecao: 'caixas', dados: c }); toast('Caixa fechado'); setFechar(null); }}>Fechar caixa</button></>}>
        {fechar && aberto && <div className="grade-form g1">
          <Campo rotulo="Dinheiro contado na gaveta *" dica={`O sistema espera ${moeda(esperado)}`}><Num id="cx-contado" casas={2} valor={fechar.contado} onChange={(contado) => setFechar({ ...fechar, contado })} /></Campo>
          {dif !== 0 && <div className="alerta-box"><span>{dif < 0 ? 'Falta' : 'Sobra'} de <b>{moeda(Math.abs(dif))}</b>. Confira antes de fechar.</span></div>}
          <Campo rotulo="Observações"><input value={fechar.obs} onChange={(e) => setFechar({ ...fechar, obs: e.target.value })} /></Campo>
        </div>}
      </Modal>
    </div>
  );
}
