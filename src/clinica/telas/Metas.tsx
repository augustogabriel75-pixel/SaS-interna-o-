import { useMemo, useState } from 'react';
import { CalendarDays, Pencil, Target, TrendingUp, Wallet } from 'lucide-react';
import { Badge, Campo, Modal, Stat, useToast } from '../../components/ui';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { Num } from '../comum';
import { faturamentoMensal, fixarMetaDoMes, mesDe, ritmoDoMes, somaMes, sugerirMeta, type Sugestao } from '../metas';
import { dia, moeda, r2 } from '../regras';
import { useAoSincronizar } from '../usoPlano';
import type { Meta } from '../tipos';

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeMes = (m: string) => `${NOMES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const curto = (m: string) => `${NOMES[+m.slice(5) - 1].slice(0, 3)}/${m.slice(2, 4)}`;
const pct = (n: number) => `${(n * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

export function useMetas() {
  const vendas = useLista('vendas');
  const lista = useLista('metas');
  const metas = useMapa('metas');
  const g = useGestao();
  const hoje = dia(useStore().agora);
  return useMemo(() => {
    const fat = faturamentoMensal(vendas, lista);
    const mes = mesDe(hoje);
    return { fat, metas, mes, hoje, bloqueios: g.bloqueios, ritmo: ritmoDoMes(mes, fat, hoje, g.bloqueios) };
  }, [vendas, lista, metas, hoje, g.bloqueios]);
}

/** Na primeira vez que alguém do financeiro abre o sistema no mês, a meta calculada fica fixada */
export function useFixarMeta() {
  const { banco } = useDados();
  const g = useGestao();
  const pode = usePode();
  const mes = dia(useStore().agora).slice(0, 7);
  useAoSincronizar(pode.financeiro, mes, () => fixarMetaDoMes(banco.mapa('metas'), faturamentoMensal(banco.lista('vendas'), banco.lista('metas')), dia(), new Date().toISOString(), g.bloqueios));
}

function Progresso({ feito, meta }: { feito: number; meta: number }) {
  const p = meta > 0 ? feito / meta : 0;
  return <div className="meta-trilho" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, p) * 100)} aria-label="Quanto da meta já foi faturado"><div style={{ width: `${Math.min(100, p * 100)}%` }} className={p >= 1 ? 'bateu' : ''} /></div>;
}

/** Cartão da tela inicial */
export function MetaDoMes() {
  const { metas, mes, ritmo } = useMetas();
  const meta = metas.get(mes)?.valor;
  return (
    <section className="cartao meta-inicio"><div className="linha-inline"><h2 className="cartao-titulo flex1">Meta de {NOMES[+mes.slice(5) - 1]}</h2><a className="link" href="#/financeiro/metas">Abrir metas</a></div>
      {meta ? <><Progresso feito={ritmo.faturado} meta={meta} /><div className="linha-inline"><b>{moeda(ritmo.faturado)}</b><span className="muted">de {moeda(meta)} ({pct(ritmo.faturado / meta)})</span><span>{ritmo.faturado >= meta ? <b className="txt-ok">Meta batida</b> : `Faltam ${moeda(r2(meta - ritmo.faturado))}`}</span></div></> : <p className="muted sem-margem">Ainda sem meta. Informe os meses anteriores para o sistema calcular.</p>}
    </section>
  );
}

function Explica({ s }: { s: Sugestao }) {
  return (
    <ul className="lista-cobertura">
      <li>Média dos últimos meses: <b>{moeda(s.base)}</b> ({s.usados.map((x) => `${curto(x.mes)} ${moeda(x.valor)}${x.projetado ? ' previsto' : ''}`).join(', ')}). O mês mais recente pesa mais.</li>
      {s.sazonal !== 1 && <li>Época do ano: <b>{s.sazonal > 1 ? '+' : '−'}{pct(Math.abs(s.sazonal - 1))}</b>, pelo que aconteceu no mesmo mês do ano passado.</li>}
      <li>Crescimento pedido: <b>+{pct(s.crescimento)}</b>. Fica entre 3% e 10%, conforme a clínica vem crescendo.</li>
      {s.usados.length < 3 && <li className="txt-alerta">Só {s.usados.length} mês(es) de histórico: a meta fica mais certa com três ou mais.</li>}
    </ul>
  );
}

export default function Metas() {
  const { gravar } = useDados();
  const toast = useToast();
  const { fat, metas, mes, hoje, bloqueios, ritmo } = useMetas();
  const [edita, setEdita] = useState<string | null>(null);
  const prox = somaMes(mes, 1);
  const sugAtual = useMemo(() => sugerirMeta(mes, new Map([...fat].filter(([k]) => k < mes)), hoje, bloqueios), [fat, mes, hoje, bloqueios]);
  const sugProx = useMemo(() => sugerirMeta(prox, fat, hoje, bloqueios), [fat, prox, hoje, bloqueios]);
  const atual = metas.get(mes);
  const meta = atual?.valor ?? 0;
  const falta = Math.max(0, r2(meta - ritmo.faturado));
  const definida = metas.get(prox)?.valor;
  const guardar = (id: string, x: Partial<Meta>) => gravar({ colecao: 'metas', dados: { ...(metas.get(id) ?? { id, criadoEm: new Date().toISOString() }), ...x } });
  const meses = Array.from({ length: 12 }, (_, i) => somaMes(mes, i - 11));
  const dados = meses.map((m) => ({ m, total: fat.get(m)?.total ?? 0, meta: metas.get(m)?.valor ?? 0 }));
  const max = Math.max(1, ...dados.map((d) => Math.max(d.total, d.meta)));

  return (
    <div className="aba-conteudo">
      <section className="cartao">
        <div className="secao-cab"><h2 className="cartao-titulo">Meta de {nomeMes(mes)}</h2><button className="btn btn-sm btn-secundario" onClick={() => setEdita(mes)}><Pencil size={14} /> {meta ? 'Mudar meta' : 'Definir meta'}</button></div>
        {meta ? <>
          <div className="meta-numeros"><strong>{moeda(ritmo.faturado)}</strong><span>de {moeda(meta)}</span><Badge tom={ritmo.faturado >= meta ? 'ok' : ritmo.projecao >= meta ? 'info' : 'alerta'}>{ritmo.faturado >= meta ? 'Meta batida' : ritmo.projecao >= meta ? 'No ritmo' : 'Abaixo do ritmo'}</Badge></div>
          <Progresso feito={ritmo.faturado} meta={meta} />
          <div className="stats stats-4 mt meta-quadros">
            <Stat rotulo="Já alcançado" valor={pct(ritmo.faturado / meta)} icone={<Target size={20} />} tom="info" />
            <Stat rotulo="Falta faturar" valor={moeda(falta)} icone={<Wallet size={20} />} tom={falta ? 'alerta' : 'ok'} />
            <Stat rotulo={`Por dia, em ${ritmo.diasRestantes} dia(s) de trabalho`} valor={moeda(falta && ritmo.diasRestantes ? r2(falta / ritmo.diasRestantes) : 0)} icone={<CalendarDays size={20} />} />
            <Stat rotulo="Previsão se continuar assim" valor={moeda(ritmo.projecao)} icone={<TrendingUp size={20} />} tom={ritmo.projecao >= meta ? 'ok' : 'perigo'} />
          </div>
          {ritmo.faturado > 0 && !fat.get(mes)?.completo && <div className="alerta-box mt"><span>O sistema começou a ser usado no meio deste mês, então falta contar o que foi vendido antes. <button className="link" onClick={() => setEdita(mes)}>Informar o que foi faturado fora daqui</button></span></div>}
          {atual?.automatica && sugAtual && sugAtual.valor !== meta && <div className="alerta-box info mt"><span>Com os números de agora, a meta calculada seria {moeda(sugAtual.valor)}. <button className="link" onClick={() => { guardar(mes, { valor: sugAtual.valor, automatica: true }); toast('Meta atualizada'); }}>Usar esta</button></span></div>}
        </> : sugAtual ? <><p>O sistema sugere <b>{moeda(sugAtual.valor)}</b>.</p><button className="btn btn-primario" onClick={() => { guardar(mes, { valor: sugAtual.valor, automatica: true }); toast('Meta definida'); }}>Usar esta meta</button></>
          : <p className="sem-margem">O sistema precisa de pelo menos um mês fechado para calcular. Preencha na tabela abaixo quanto a clínica faturou nos últimos meses, na coluna <b>Fora daqui</b>. Esses valores estão no financeiro do sistema antigo.</p>}
      </section>

      <section className="cartao">
        <div className="secao-cab"><h2 className="cartao-titulo">Próximo mês: {nomeMes(prox)}</h2>{(sugProx || definida) && <button className="btn btn-sm btn-secundario" onClick={() => setEdita(prox)}><Pencil size={14} /> Escolher outro valor</button>}</div>
        {definida ? <div className="meta-numeros"><strong>{moeda(definida)}</strong><Badge tom="ok">Meta definida</Badge></div> : sugProx ? <div className="meta-numeros"><strong id="meta-sugerida">{moeda(sugProx.valor)}</strong><Badge tom="info">Sugestão realista</Badge><button className="btn btn-sm btn-primario" onClick={() => { guardar(prox, { valor: sugProx.valor, automatica: false }); toast('Meta definida'); }}>Definir esta meta</button></div> : <p className="muted sem-margem">A sugestão aparece quando houver histórico.</p>}
        {sugProx && <><b>Como foi calculada{definida && definida !== sugProx.valor ? ` a sugestão de ${moeda(sugProx.valor)}` : ''}</b><Explica s={sugProx} /></>}
        {!definida && sugProx && <small className="muted">Se ninguém definir, no dia 1º o sistema recalcula com o mês fechado e fixa a meta sozinho.</small>}
      </section>

      <section className="cartao">
        <figure className="barras" aria-label="Faturamento e meta dos últimos 12 meses"><figcaption>Faturamento e meta dos últimos 12 meses</figcaption>
          <div className="meta-legenda"><span><i className="l-barra" /> Faturado</span><span><i className="l-meta" /> Meta</span></div>
          <div className="barras-area meta-grafico">{dados.map((d) => (
            <div key={d.m} className="barras-col" tabIndex={0} aria-label={`${nomeMes(d.m)}: faturado ${moeda(d.total)}${d.meta ? `, meta ${moeda(d.meta)}` : ''}`}>
              <span className="barras-dica"><b>{moeda(d.total)}</b>{d.meta > 0 && <span>meta {moeda(d.meta)}</span>}{curto(d.m)}</span>
              <div className="barras-trilho meta-coluna"><div className="barras-barra" style={{ height: `${(d.total / max) * 100}%` }} />{d.meta > 0 && <div className="meta-risco" style={{ bottom: `${(d.meta / max) * 100}%` }} />}</div>
              <small>{curto(d.m).slice(0, 3)}<span className="meta-ano">{curto(d.m).slice(3)}</span></small>
            </div>))}</div>
        </figure>
        <div className="tabela-wrap"><table className="tabela tabela-compacta"><thead><tr><th>Mês</th><th className="num">Neste sistema</th><th className="num">Fora daqui</th><th className="num">Total</th><th className="num">Meta</th><th>Resultado</th><th /></tr></thead><tbody>
          {[...dados].reverse().map((d) => { const x = fat.get(d.m); return (
            <tr key={d.m}><td>{curto(d.m)}</td><td className="num">{moeda(x?.sistema ?? 0)}</td><td className="num">{x?.fora ? moeda(x.fora) : '—'}</td><td className="num"><b>{moeda(d.total)}</b></td><td className="num">{d.meta ? moeda(d.meta) : '—'}</td>
              <td>{!d.meta ? '—' : d.m === mes && d.total < d.meta ? `Em andamento, ${pct(d.total / d.meta)}` : d.total >= d.meta ? <b className="txt-ok">Bateu, {pct(d.total / d.meta)}</b> : <span className="txt-perigo">Não bateu, {pct(d.total / d.meta)}</span>}</td>
              <td><button className="btn-icone" title="Editar" aria-label={`Editar ${nomeMes(d.m)}`} onClick={() => setEdita(d.m)}><Pencil size={15} /></button></td></tr>); })}
        </tbody></table></div>
        <small className="muted">Faturamento é tudo o que foi vendido no mês, com mensalidades dos planos, já sem os descontos e sem contar ticket cancelado. “Fora daqui” é o que foi vendido no sistema antigo.</small>
      </section>
      {edita && <EditarMes key={edita} mes={edita} meta={metas.get(edita)} futuro={edita > mes} sugestao={(edita === prox ? sugProx : sugerirMeta(edita, new Map([...fat].filter(([k]) => k < edita)), hoje, bloqueios))?.valor} onFechar={() => setEdita(null)} onSalvar={(x) => { guardar(edita, x); setEdita(null); toast('Salvo'); }} />}
    </div>
  );
}

function EditarMes({ mes, meta, futuro, sugestao, onFechar, onSalvar }: { mes: string; meta?: Meta; futuro: boolean; sugestao?: number; onFechar: () => void; onSalvar: (x: Partial<Meta>) => void }) {
  const [valor, setValor] = useState(meta?.valor ?? (futuro ? sugestao : undefined) ?? 0);
  const [fora, setFora] = useState(meta?.foraDoSistema ?? 0);
  const mudou = valor !== (meta?.valor ?? 0);
  return (
    <Modal aberto onFechar={onFechar} titulo={nomeMes(mes)[0].toUpperCase() + nomeMes(mes).slice(1)} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={onFechar}>Cancelar</button><button id="btn-salvar-meta" className="btn btn-primario" onClick={() => onSalvar({ valor: valor > 0 ? valor : undefined, automatica: mudou ? false : meta?.automatica, foraDoSistema: fora > 0 ? fora : undefined })}>Salvar</button></>}>
      <div className="grade-form g2">
        <Campo rotulo="Meta de faturamento (R$)" dica={sugestao ? `Sugestão do sistema: ${moeda(sugestao)}` : undefined}><Num id="meta-valor" casas={2} valor={valor} onChange={setValor} /></Campo>
        {!futuro && <Campo rotulo="Faturado fora daqui (R$)" dica="No sistema antigo, neste mês"><Num id="meta-fora" casas={2} valor={fora} onChange={setFora} /></Campo>}
      </div>
    </Modal>
  );
}
