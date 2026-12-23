import { useMemo, useState } from 'react';
import { Ban, Download, FileText, RefreshCw } from 'lucide-react';
import { usePode } from '../../auth';
import { Badge, Campo, Chips, Modal, Vazio, useToast } from '../../components/ui';
import { fmtDataHora } from '../../utils/format';
import { useDados, useGestao, useLista, useMapa } from '../dados';
import { baixarCsv, Cabecalho, mesAtual, opcoes, Periodo, STATUS_NOTA, useLimite } from '../comum';
import { dia, fmtDia, moeda, soma } from '../regras';
import type { Nota, StatusNota } from '../tipos';
import { NotaResumo } from './Vendas';

const TIPOS_NOTA: Record<Nota['tipo'], string> = { nfce: 'NFC-e (produtos)', nfse: 'NFS-e (serviços)' };

export default function Notas({ tipo: inicial }: { tipo?: string }) {
  const [tipo, setTipo] = useState<Nota['tipo'] | undefined>(inicial === 'nfce' || inicial === 'nfse' ? inicial : undefined);
  const { processarNotas, pedirNota, cancelarNota } = useDados();
  const g = useGestao();
  const pode = usePode();
  const toast = useToast();
  const notas = useLista('notas');
  const vendas = useMapa('vendas');
  const [periodo, setPeriodo] = useState(mesAtual());
  const [st, setSt] = useState<StatusNota>();
  const [ocupado, setOcupado] = useState(false);
  const [canc, setCanc] = useState<{ n: Nota; j: string } | null>(null);
  const lista = useMemo(() => notas.filter((n) => (['erro', 'pendente', 'processando'].includes(n.status) || (dia(n.criadaEm) >= periodo.de && dia(n.criadaEm) <= periodo.ate)) && (!st || n.status === st) && (!tipo || n.tipo === tipo)).sort((a, b) => b.criadaEm.localeCompare(a.criadaEm)), [notas, periodo, st, tipo]);
  const { visiveis, mais } = useLimite(lista);
  const rodar = async (f: () => Promise<string | null>, ok: string) => { setOcupado(true); const e = await f(); setOcupado(false); toast(e ?? ok, e ? 'erro' : 'ok'); };
  const aut = lista.filter((n) => n.status === 'autorizada');
  return (
    <div className="pagina">
      <Cabecalho titulo="Notas fiscais" sub={!g.fiscal.ativo ? 'A emissão está desligada em Configurações' : `${g.fiscal.autoProduto ? 'Produtos: automática ao receber' : 'Produtos: manual'} • ${g.fiscal.autoServico ? 'Serviços: automática ao receber' : 'Serviços: manual'}`}>
        <button className="btn btn-secundario" onClick={() => baixarCsv(`notas-${periodo.de}-a-${periodo.ate}.csv`, [['Data', 'Tipo', 'Número', 'Série', 'Chave', 'Situação', 'Venda', 'Cliente', 'Valor', 'PDF', 'XML'], ...lista.map((n) => [fmtDia(n.autorizadaEm ?? n.criadaEm), n.tipo === 'nfce' ? 'NFC-e' : 'NFS-e', n.numero, n.serie, n.chave, STATUS_NOTA[n.status].r, n.vendaNumero, n.clienteNome, n.valor, n.urlPdf, n.urlXml])])}><Download size={16} /> Planilha para o contador</button>
        <button className="btn btn-primario" disabled={ocupado || !g.fiscal.ativo} onClick={() => rodar(processarNotas, 'Situação atualizada')}><RefreshCw size={16} className={ocupado ? 'girando' : ''} /> Enviar pendentes</button>
      </Cabecalho>
      {g.fiscal.ativo && g.fiscal.ambiente === 'homologacao' && <div className="alerta-box"><span>As notas estão no <b>ambiente de teste</b> e não têm valor fiscal. Depois de conferir com o contador, troque para Produção em Configurações.</span></div>}
      <div className="cartao filtros filtros-col"><Periodo valor={periodo} onChange={setPeriodo} /><Chips<Nota['tipo']> valor={tipo} onChange={setTipo} opcoes={opcoes(TIPOS_NOTA)} /><Chips<StatusNota> valor={st} onChange={setSt} opcoes={opcoes(STATUS_NOTA)} /></div>
      <small className="muted">{aut.length} autorizada(s) somando <b>{moeda(soma(aut.map((n) => n.valor ?? 0)))}</b>. Pendentes e com erro aparecem em qualquer período.</small>
      {!lista.length ? <Vazio icone={<FileText size={34} />} titulo="Nenhuma nota" texto="A nota dos produtos nasce sozinha quando todos os pagamentos da venda são marcados como recebidos." /> : <div className="cartao tabela-wrap"><table className="tabela"><thead><tr><th>Data</th><th>Nota</th><th>Cliente</th><th>Venda</th><th className="num">Valor</th><th /></tr></thead><tbody>
        {visiveis.map((n) => { const v = vendas.get(n.vendaId); return <tr key={n.id}><td>{fmtDataHora(n.autorizadaEm ?? n.criadaEm)}</td><td><NotaResumo n={n} /></td><td>{n.clienteNome}</td><td><a href={`#/venda/${n.vendaId}`}>nº {n.vendaNumero ?? v?.numero}</a></td><td className="num">{n.valor ? moeda(n.valor) : '—'}</td><td><div className="acoes-linha">{n.status === 'erro' && v && <button className="btn btn-sm btn-secundario" disabled={ocupado} onClick={() => rodar(() => pedirNota(v, n.tipo), 'Enviada de novo')}>Tentar de novo</button>}{n.status === 'autorizada' && pode.cancelar && (!n.cancelarPedido || n.erroCancelamento) && <button className="btn btn-sm btn-fantasma" onClick={() => setCanc({ n, j: '' })}><Ban size={14} /> Cancelar</button>}</div></td></tr>; })}
      </tbody></table></div>}
      {mais}
      <Modal aberto={!!canc} onFechar={() => setCanc(null)} titulo={`Cancelar a nota ${canc?.n.numero ?? ''}?`} rodape={<><span className="flex1" /><button className="btn btn-secundario" onClick={() => setCanc(null)}>Voltar</button><button className="btn btn-perigo" disabled={ocupado || (canc?.j.trim().length ?? 0) < 15} onClick={async () => { await rodar(() => cancelarNota(canc!.n, canc!.j), 'Cancelamento pedido'); setCanc(null); }}>Cancelar nota</button></>}>
        {canc && <Campo rotulo="Justificativa *" dica={`Mínimo de 15 letras (${canc.j.trim().length}). A nota de produto tem prazo curto para cancelar, em geral 30 minutos.`}><textarea rows={3} maxLength={255} value={canc.j} onChange={(e) => setCanc({ ...canc, j: e.target.value })} /></Campo>}
        {canc && <p className="muted">A venda continua valendo. Para desfazer a venda inteira, abra a venda e use Cancelar venda.</p>}
      </Modal>
      <Badge>Notas ficam guardadas mesmo depois de canceladas</Badge>
    </div>
  );
}
