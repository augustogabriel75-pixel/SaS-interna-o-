/** Esvazia a fila de notas: emite, consulta e cancela na Focus NFe. Pode rodar várias vezes sem duplicar nota. */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { gestao } from '../../src/clinica/config';
import type { Cliente, ConfigFiscal, Nota, Produto, Venda } from '../../src/clinica/tipos';
import type { Config } from '../../src/types';
import { codigosServico, ErroNota, montarNfce, montarNfse } from './fiscal';

export interface Ambiente {
  banco: SupabaseClient;
  token: (ambiente: ConfigFiscal['ambiente']) => string | undefined;
  buscar?: typeof fetch;
}

const SITE = { homologacao: 'https://homologacao.focusnfe.com.br', producao: 'https://api.focusnfe.com.br' };

interface RespostaFocus {
  status?: string; mensagem_sefaz?: string; status_sefaz?: string; numero?: string | number; serie?: string | number; chave_nfe?: string; codigo_verificacao?: string;
  caminho_danfe?: string; caminho_xml_nota_fiscal?: string; qrcode_url?: string; url_consulta_nf?: string; url?: string; url_danfse?: string;
  codigo?: string; mensagem?: string; erros?: { codigo?: string; mensagem?: string; campo?: string }[];
}

export function ambientePadrao(): Ambiente {
  const e = process.env;
  const url = e.SUPABASE_URL || e.VITE_SUPABASE_URL;
  const chave = e.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new ErroNota('Falta cadastrar SUPABASE_SERVICE_ROLE_KEY nas variáveis do Netlify');
  return {
    banco: createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } }),
    token: (a) => (a === 'producao' ? e.FOCUS_TOKEN_PRODUCAO : e.FOCUS_TOKEN_HOMOLOGACAO),
  };
}

const textoErro = (r: RespostaFocus) => [r.mensagem_sefaz, r.erros?.map((x) => [x.codigo, x.mensagem].filter(Boolean).join(': ')).join(' | ') || r.mensagem].filter(Boolean).join(' — ') || 'Nota recusada sem explicação';

export async function processarNotas(amb: Ambiente, limite: number) {
  const { banco } = amb;
  const { data: cfg, error: erroCfg } = await banco.from('config').select('dados').eq('id', 1).maybeSingle();
  if (erroCfg) throw new Error(erroCfg.message);
  const f = gestao((cfg?.dados ?? {}) as Config).fiscal;
  if (!f.ativo) return { processadas: 0 };
  const { data, error } = await banco.rpc('reservar_notas', { limite });
  if (error) throw new Error(error.message);
  const linhas = data as { id: string; dados: Nota }[];
  await Promise.all(linhas.map((l) => umaNota(amb, l.dados, f)));
  return { processadas: linhas.length };
}

async function umaNota(amb: Ambiente, nota: Nota, f: ConfigFiscal) {
  const salvar = async (campos: Partial<Nota> & { reservadaEm?: null }) => {
    const { error } = await amb.banco.rpc('atualizar_nota', { p_id: nota.id, p_campos: campos });
    if (error) console.error('nota', nota.id, error.message);
  };
  try {
    await emitir(amb, nota, f, salvar);
  } catch (e) {
    if (e instanceof ErroNota) return salvar({ status: 'erro', erro: e.message, reservadaEm: null });
    // falha de rede ou serviço fora do ar: continua na fila e tenta de novo sozinha
    console.error('nota', nota.id, e);
    await salvar({ erro: `Aguardando nova tentativa: ${e instanceof Error ? e.message : 'falha de comunicação'}` });
  }
}

async function emitir(amb: Ambiente, nota: Nota, f: ConfigFiscal, salvar: (c: Partial<Nota> & { reservadaEm?: null }) => Promise<void>) {
  const ambiente = nota.status === 'autorizada' ? nota.ambiente ?? f.ambiente : f.ambiente;
  const token = amb.token(ambiente);
  if (!token) throw new Error(`falta cadastrar o token da Focus NFe (${ambiente === 'producao' ? 'FOCUS_TOKEN_PRODUCAO' : 'FOCUS_TOKEN_HOMOLOGACAO'}) no Netlify`);
  const caminho = nota.tipo === 'nfce' ? 'nfce' : 'nfsen';
  const chamar = async (metodo: string, sufixo: string, corpo?: unknown) => {
    const r = await (amb.buscar ?? fetch)(`${SITE[ambiente]}/v2/${caminho}${sufixo}`, {
      method: metodo,
      headers: { Authorization: `Basic ${btoa(`${token}:`)}`, 'Content-Type': 'application/json' },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (r.status === 401 || r.status === 403) throw new Error('a Focus NFe recusou o token: confira o token e o ambiente');
    if (r.status >= 500 || r.status === 429) throw new Error(`Focus NFe indisponível (${r.status})`);
    return { http: r.status, r: (await r.json().catch(() => ({}))) as RespostaFocus };
  };
  const link = (p?: string) => (p ? (p.startsWith('http') ? p : SITE[ambiente] + p) : undefined);
  const autorizada = async (r: RespostaFocus, valor?: number) => {
    await salvar({
      status: 'autorizada', ambiente, erro: '', reservadaEm: null, autorizadaEm: new Date().toISOString(), ...(valor !== undefined && { valor }),
      numero: r.numero ? String(r.numero) : undefined, serie: r.serie ? String(r.serie) : undefined, chave: r.chave_nfe ?? r.codigo_verificacao,
      urlPdf: link(r.caminho_danfe ?? r.url_danfse ?? r.url), urlXml: link(r.caminho_xml_nota_fiscal), urlConsulta: r.url_consulta_nf ?? r.qrcode_url,
    });
  };

  if (nota.status === 'autorizada') {
    if (!nota.cancelarPedido) return;
    const { http, r } = await chamar('DELETE', `/${nota.id}`, { justificativa: nota.justificativa });
    if (http < 300 && r.status === 'cancelado') return salvar({ status: 'cancelada', erroCancelamento: '', reservadaEm: null });
    // prazo de cancelamento vencido, por exemplo: a nota continua valendo e a clínica precisa saber
    return salvar({ cancelarPedido: false, erroCancelamento: textoErro(r), reservadaEm: null });
  }

  // tentativa anterior pode ter dado certo sem que a resposta chegasse: consulta antes de emitir
  if (nota.tentativas > 1 || nota.status === 'processando') {
    const { http, r } = await chamar('GET', `/${nota.id}`);
    if (http === 200) {
      if (r.status === 'autorizado') return autorizada(r);
      if (r.status === 'processando_autorizacao') return salvar({ status: 'processando', reservadaEm: null });
      if (r.status === 'cancelado') return salvar({ status: 'cancelada', reservadaEm: null });
      if (nota.status === 'processando') return salvar({ status: 'erro', erro: textoErro(r), reservadaEm: null });
    }
  }
  if (nota.cancelarPedido) return salvar({ status: 'cancelada', erro: '', reservadaEm: null });

  const ler = async (colecao: string, ids: string[]) => {
    if (!ids.length) return [];
    const { data, error } = await amb.banco.from('registros').select('dados').eq('colecao', colecao).in('id', ids);
    if (error) throw new Error(error.message);
    return data.map((x) => x.dados as unknown);
  };
  const [venda] = (await ler('vendas', [nota.vendaId])) as Venda[];
  if (!venda) throw new ErroNota('Venda não encontrada');
  const [clientes, produtos] = await Promise.all([ler('clientes', venda.clienteId ? [venda.clienteId] : []), ler('produtos', [...new Set(venda.itens.map((i) => i.produtoId))])]);
  const cliente = clientes[0] as Cliente | undefined;
  const mapa = new Map((produtos as Produto[]).map((p) => [p.id, p]));

  let montada;
  if (nota.tipo === 'nfce') montada = montarNfce(venda, cliente, mapa, f);
  else {
    const codigos = codigosServico(venda, mapa, f);
    const meu = nota.codigoServico ?? codigos[0] ?? '';
    if (!nota.codigoServico && codigos.length > 1) {
      // a NFS-e aceita um código de serviço por nota: consulta e banho, por exemplo, saem em notas separadas
      const outras = codigos.slice(1).map((c) => ({ colecao: 'notas', id: `${nota.id}-${c}`, dados: { ...nota, id: `${nota.id}-${c}`, codigoServico: c, status: 'pendente', tentativas: 0, reservadaEm: null } }));
      const { error } = await amb.banco.from('registros').upsert(outras, { onConflict: 'colecao,id', ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      await salvar({ codigoServico: meu });
    }
    montada = montarNfse(venda, cliente, mapa, f, meu);
  }

  const { http, r } = await chamar('POST', `?ref=${nota.id}`, montada.corpo);
  if (r.status === 'autorizado') return autorizada(r, montada.valor);
  if (r.status === 'processando_autorizacao') return salvar({ status: 'processando', valor: montada.valor, ambiente, erro: '', reservadaEm: null });
  if (/already_processed|autorizad|em_processamento/.test(r.codigo ?? '')) {
    const c = await chamar('GET', `/${nota.id}`);
    if (c.r.status === 'autorizado') return autorizada(c.r, montada.valor);
    return salvar({ status: 'processando', reservadaEm: null });
  }
  return salvar({ status: 'erro', erro: textoErro(r) + (http >= 400 && !r.mensagem && !r.erros ? ` (HTTP ${http})` : ''), valor: montada.valor, ambiente, reservadaEm: null });
}
