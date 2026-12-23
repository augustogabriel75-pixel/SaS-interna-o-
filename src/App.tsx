import { useEffect, useRef, useState } from 'react';
import { BedDouble, Bell, ChevronDown, CloudOff, Lock, LogOut, Menu, RefreshCw, X } from 'lucide-react';
import { useRota, ir } from './router';
import { useStore, nomesEquipe } from './store';
import logoCirculo from './assets/logo-vetclin-circulo.png';
import AppInternacao from './AppInternacao';
import { DadosBackup, DadosClinica } from './pages/Configuracoes';
import { useAuth, PAPEIS, type Permissoes } from './auth';
import { NUVEM } from './lib/supabase';
import { Vazio } from './components/ui';
import { useDados, useMapa } from './clinica/dados';
import { Cabecalho, CarregandoDados } from './clinica/comum';
import Inicio, { useAvisos } from './clinica/telas/Inicio';
import AgendaClinica from './clinica/telas/AgendaClinica';
import Clientes, { Animais, CadastroCliente, ClienteFicha } from './clinica/telas/Clientes';
import PetFicha from './clinica/telas/PetFicha';
import Atender from './clinica/telas/Atender';
import Vendas, { VendaPage } from './clinica/telas/Vendas';
import CaixaTela from './clinica/telas/Caixa';
import Estoque, { CompraNova } from './clinica/telas/Estoque';
import { Aniversarios, Retornos, Sumidos } from './clinica/telas/Relacionamento';
import Financeiro, { Receber } from './clinica/telas/Financeiro';
import Notas from './clinica/telas/Notas';
import Planos from './clinica/telas/Planos';
import TaxiDog from './clinica/telas/TaxiDog';
import { useGerarMensalidades } from './clinica/usoPlano';
import Funcionarios from './clinica/telas/Funcionarios';
import { useFixarMeta } from './clinica/telas/Metas';
import Importar from './clinica/telas/Importar';
import ConfigGestao from './clinica/telas/ConfigGestao';

type ItemMenu = { rota: string; rotulo: string; exige?: keyof Permissoes };
/** Mesma ordem e nomes do sistema que a clínica já usava. Grupo sem itens é um link direto. */
const MENU: { rotulo: string; rota?: string; itens: ItemMenu[] }[] = [
  { rotulo: 'Listar', itens: [
    { rota: 'clientes', rotulo: 'Clientes e Animais' }, { rota: 'animais', rotulo: 'Animais' }, { rota: 'estoque/itens?ver=clinica', rotulo: 'Serviços Clínica' }, { rota: 'estoque/itens?ver=petshop', rotulo: 'Serviços Pet Shop' }, { rota: 'estoque/itens?ver=produto', rotulo: 'Produtos' },
    { rota: 'usuarios', rotulo: 'Funcionários', exige: 'configurar' }, { rota: 'ajustes?ir=modelos', rotulo: 'Modelos de documentos', exige: 'configurar' }, { rota: 'estoque/fornecedores', rotulo: 'Fornecedores', exige: 'estoque' }, { rota: 'planos/planos', rotulo: 'Planos de Saúde' },
    { rota: 'sumidos', rotulo: 'Clientes sumidos' }, { rota: 'aniversarios', rotulo: 'Aniversariantes' },
  ] },
  { rotulo: 'Cadastros', itens: [
    { rota: 'cadastro', rotulo: 'Cliente e Animal' }, { rota: 'estoque/itens?novo=1', rotulo: 'Produto ou Serviço', exige: 'estoque' }, { rota: 'estoque/fornecedores', rotulo: 'Fornecedor', exige: 'estoque' }, { rota: 'usuarios', rotulo: 'Funcionários e acessos', exige: 'configurar' }, { rota: 'importar', rotulo: 'Importar do sistema antigo', exige: 'configurar' },
  ] },
  { rotulo: 'Agendamentos', itens: [{ rota: 'agendamentos', rotulo: 'Agenda' }, { rota: 'taxidog', rotulo: 'Taxi Dog' }, { rota: 'retornos', rotulo: 'Vacinas e retornos' }] },
  { rotulo: 'Relatórios', itens: [
    { rota: 'retornos', rotulo: 'Vacinas e retornos' }, { rota: 'sumidos', rotulo: 'Clientes sumidos' }, { rota: 'aniversarios', rotulo: 'Aniversariantes' }, { rota: 'financeiro/clientes', rotulo: 'Clientes que mais gastaram', exige: 'financeiro' }, { rota: 'financeiro/itens', rotulo: 'Mais vendidos', exige: 'financeiro' }, { rota: 'estoque/movimentos', rotulo: 'Movimentações do estoque' }, { rota: 'estoque/validade', rotulo: 'Validade dos produtos' },
  ] },
  { rotulo: 'Internação', rota: 'painel', itens: [] },
  { rotulo: 'Estoque', itens: [
    { rota: 'estoque/itens', rotulo: 'Produtos e serviços' }, { rota: 'compra/nova', rotulo: 'Entrada de mercadoria (XML)', exige: 'estoque' }, { rota: 'estoque/comprar', rotulo: 'O que comprar', exige: 'estoque' },
    { rota: 'estoque/validade', rotulo: 'Validade' }, { rota: 'estoque/movimentos', rotulo: 'Movimentações' }, { rota: 'estoque/compras', rotulo: 'Compras', exige: 'estoque' },
  ] },
  { rotulo: 'Notas', itens: [{ rota: 'notas?tipo=nfce', rotulo: 'NFC-e (produtos)', exige: 'vender' }, { rota: 'notas?tipo=nfse', rotulo: 'NFS-e (serviços)', exige: 'vender' }, { rota: 'ajustes?ir=notas', rotulo: 'Configurações', exige: 'configurar' }] },
  { rotulo: 'Financeiro', itens: [
    { rota: 'vendas', rotulo: 'Tickets', exige: 'vender' }, { rota: 'vendas?status=aberta', rotulo: 'Recepção (tickets pendentes)', exige: 'vender' }, { rota: 'financeiro/metas', rotulo: 'Metas de faturamento', exige: 'financeiro' }, { rota: 'financeiro/ticket-medio', rotulo: 'Ticket médio', exige: 'financeiro' }, { rota: 'financeiro/resumo', rotulo: 'Financeiro Geral', exige: 'financeiro' }, { rota: 'caixa', rotulo: 'Caixa', exige: 'vender' },
    { rota: 'financeiro/pagar', rotulo: 'Contas a pagar', exige: 'financeiro' }, { rota: 'receber', rotulo: 'Contas a receber', exige: 'vender' }, { rota: 'financeiro/pagamentos', rotulo: 'Pagamentos recebidos e efetuados', exige: 'financeiro' }, { rota: 'financeiro/comissoes', rotulo: 'Comissões de Funcionários', exige: 'financeiro' },
    { rota: 'financeiro/fluxo', rotulo: 'Fluxo de caixa', exige: 'financeiro' }, { rota: 'financeiro/grupos', rotulo: 'Relatório Grupo de Contas', exige: 'financeiro' }, { rota: 'financeiro/itens?ver=produto', rotulo: 'Financeiro Produtos', exige: 'financeiro' }, { rota: 'financeiro/itens?ver=clinica', rotulo: 'Financeiro Serviços Clínica', exige: 'financeiro' }, { rota: 'financeiro/itens?ver=petshop', rotulo: 'Financeiro Serviços Pet Shop', exige: 'financeiro' },
    { rota: 'receber?vencidas=1', rotulo: 'Inadimplentes', exige: 'vender' }, { rota: 'planos/mensalidades', rotulo: 'Mensalidades do Plano de Saúde', exige: 'vender' }, { rota: 'planos/assinantes', rotulo: 'Assinantes do Plano de Saúde', exige: 'vender' }, { rota: 'vendas?status=orcamento', rotulo: 'Orçamentos', exige: 'vender' },
  ] },
  { rotulo: 'Configurações', itens: [
    { rota: 'inicio', rotulo: 'Início' }, { rota: 'venda/nova', rotulo: 'Venda rápida', exige: 'vender' }, { rota: 'retornos', rotulo: 'Envio de lembretes' }, { rota: 'ajustes?ir=modelos', rotulo: 'Documentos e impressões', exige: 'configurar' }, { rota: 'ajustes', rotulo: 'Dados da Clínica', exige: 'configurar' }, { rota: 'usuarios', rotulo: 'Usuários e acessos', exige: 'configurar' },
  ] },
];

/** Telas da área de internação: interface própria, separada do restante */
const INTERNACAO = new Set(['painel', 'agenda', 'internar', 'pacientes', 'paciente', 'calculadoras', 'bulario', 'config', 'equipe', 'admin']);
const ROTA_EXIGE: Record<string, keyof Permissoes> = { usuarios: 'configurar', profissionais: 'configurar', ajustes: 'configurar', atender: 'atender', vendas: 'vender', venda: 'vender', caixa: 'vender', receber: 'vender', notas: 'vender', compra: 'estoque', financeiro: 'financeiro', importar: 'configurar' };
/** Em que menu fica cada tela, para o destaque, e o nome dela na trilha */
const LUGAR: Record<string, [string, string]> = {
  clientes: ['Listar', 'Clientes'], animais: ['Listar', 'Animais'], cliente: ['Listar', 'Cliente'], pet: ['Listar', 'Animal'], atender: ['Listar', 'Atendimento'], sumidos: ['Listar', 'Clientes sumidos'], aniversarios: ['Listar', 'Aniversariantes'],
  cadastro: ['Cadastros', 'Cadastro Cliente'], importar: ['Cadastros', 'Importar dados'], agendamentos: ['Agendamentos', 'Agendamentos'], retornos: ['Agendamentos', 'Vacinas e retornos'], estoque: ['Estoque', 'Estoque'], compra: ['Estoque', 'Entrada de mercadoria'],
  vendas: ['Financeiro', 'Tickets'], venda: ['Financeiro', 'Ticket'], caixa: ['Financeiro', 'Caixa'], receber: ['Financeiro', 'Contas a receber'], notas: ['Notas', 'Notas fiscais'], financeiro: ['Financeiro', 'Financeiro'], planos: ['Listar', 'Plano de Saúde'], taxidog: ['Agendamentos', 'Taxi Dog'],
  ajustes: ['Configurações', 'Dados da Clínica'], profissionais: ['Cadastros', 'Funcionários e acessos'], usuarios: ['Cadastros', 'Funcionários e acessos'],
};

export default function App() {
  const { partes } = useRota();
  const { db } = useStore();
  const { verComo } = useAuth();
  // demonstração: quem está escolhido no topo define o que aparece
  const quem = db.config.equipe.find((e) => e.nome === db.usuarioAtual);
  useEffect(() => { if (!NUVEM) verComo(quem?.papel && quem.papel !== 'admin' ? { papel: quem.papel, permissoes: quem.permissoes } : null); }, [quem, verComo]);
  return INTERNACAO.has(partes[0]) ? <AppInternacao /> : <AppClinica />;
}

function AppClinica() {
  const { partes, params } = useRota();
  const { db, atualizar, sync, sincronizar } = useStore();
  const { perfil, pode, sair } = useAuth();
  const { pendentes: pendGestao, sincronizar: sincGestao } = useDados();
  const pendentes = sync.pendentes + pendGestao;
  useGerarMensalidades();
  useFixarMeta();
  const avisos = useAvisos();
  const pets = useMapa('pets');
  const clientes = useMapa('clientes');
  const internados = db.pacientes.filter((p) => p.status === 'internado').length;
  const equipe = nomesEquipe(db.config);
  const [celular, setCelular] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const barra = useRef<HTMLElement>(null);
  const pagina = partes[0] || 'inicio';
  const lugar = LUGAR[pagina];
  const menu = MENU.map((g) => ({ ...g, itens: g.itens.filter((m) => (!m.exige || pode[m.exige])) })).filter((g) => g.rota || g.itens.length);
  /** Início / Clientes / Fulano / Animal */
  const pet = pagina === 'pet' || pagina === 'atender' ? pets.get(partes[1]) : undefined;
  const dono = clientes.get(pagina === 'cliente' ? partes[1] : pet?.clienteId ?? '');
  const trilha: [string, string?][] = dono ? [['Clientes', 'clientes'], [dono.nome, `cliente/${dono.id}`], ...(pet ? [[pet.nome, `pet/${pet.id}`] as [string, string]] : [])] : lugar ? [[lugar[1]]] : [];
  const fechar = () => { setAberto(null); setCelular(false); };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !barra.current?.contains(e.target as Node)) setAberto(null); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', fora);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', fora); };
  }, [aberto]);

  const pesquisar = () => { fechar(); ir(`/clientes?q=${encodeURIComponent(q.trim())}`); setQ(''); };

  let conteudo;
  if (ROTA_EXIGE[pagina] && !pode[ROTA_EXIGE[pagina]]) conteudo = <div className="pagina"><Vazio icone={<Lock size={36} />} titulo="Seu nível de acesso não permite abrir esta tela" texto="Fale com o administrador da clínica se precisar desta permissão." acao={<a className="btn btn-primario" href="#/inicio">Voltar ao início</a>} /></div>;
  else switch (pagina) {
    case 'agendamentos': conteudo = <AgendaClinica key={params.get('modo')} modoInicial={params.get('modo') ?? undefined} />; break;
    case 'clientes': conteudo = <Clientes key={params.toString()} params={params} />; break;
    case 'animais': conteudo = <Animais />; break;
    case 'cadastro': conteudo = <CadastroCliente />; break;
    case 'cliente': conteudo = <ClienteFicha key={partes[1]} id={partes[1]} aba={partes[2]} />; break;
    case 'pet': conteudo = <PetFicha key={partes[1]} id={partes[1]} aba={partes[2]} />; break;
    case 'atender': conteudo = <Atender key={partes[1] + params.toString()} petId={partes[1]} editarId={params.get('editar') ?? undefined} agendamentoId={params.get('ag') ?? undefined} tipo={params.get('tipo') ?? undefined} />; break;
    case 'taxidog': conteudo = <TaxiDog key={params.toString()} dataInicial={params.get('data') ?? undefined} />; break;
    case 'planos': conteudo = <Planos aba={partes[1]} />; break;
    case 'retornos': conteudo = <Retornos />; break;
    case 'sumidos': conteudo = <Sumidos />; break;
    case 'aniversarios': conteudo = <Aniversarios />; break;
    case 'vendas': conteudo = <Vendas key={params.toString()} params={params} />; break;
    case 'venda': conteudo = <VendaPage id={partes[1] ?? 'nova'} params={params} />; break;
    case 'caixa': conteudo = <CaixaTela />; break;
    case 'receber': conteudo = <div className="pagina" key={params.toString()}><Cabecalho titulo={params.get('vencidas') ? 'Inadimplentes' : 'Contas a receber'} /><Receber soVencidas={!!params.get('vencidas')} /></div>; break;
    case 'estoque': conteudo = <Estoque key={params.toString()} aba={partes[1]} cadastrar={!!params.get('novo')} ver={params.get('ver') ?? undefined} />; break;
    case 'compra': conteudo = <CompraNova />; break;
    case 'notas': conteudo = <Notas key={params.toString()} tipo={params.get('tipo') ?? undefined} />; break;
    case 'financeiro': conteudo = <Financeiro aba={partes[1]} ver={params.get('ver') ?? undefined} />; break;
    case 'importar': conteudo = <Importar />; break;
    case 'ajustes': conteudo = <div className="pagina"><Cabecalho titulo="Configurações da clínica" sub="Alas, boxes e o restante da internação ficam nas configurações da área de internação" /><DadosClinica /><ConfigGestao key={params.toString()} irPara={params.get('ir') ?? undefined} /><DadosBackup /></div>; break;
    case 'usuarios': case 'profissionais': conteudo = <Funcionarios />; break;
    default: conteudo = <Inicio />;
  }

  return (
    <div className="clinica">
      <header className="cl-topo" ref={barra}>
        <div className="cl-barra">
          <a className="cl-logo" href="#/inicio" onClick={fechar}><img src={logoCirculo} alt="" /><strong>{db.config.clinica.split(' ')[0] || 'VetClin'}</strong></a>
          <button className="btn-icone cl-hamb" onClick={() => setCelular(!celular)} aria-label={celular ? 'Fechar menu' : 'Abrir menu'} aria-expanded={celular}>{celular ? <X size={22} /> : <Menu size={22} />}</button>
          <div className={`cl-menu ${celular ? 'aberto' : ''}`}>
            <nav aria-label="Menu principal">
              <a className={`cl-item ${!lugar ? 'ativo' : ''}`} href="#/inicio" onClick={fechar}>Início</a>
              {menu.map((g) => (g.rota ? <a key={g.rotulo} className="cl-item cl-internacao" href={`#/${g.rota}`} onClick={fechar}><BedDouble size={15} /> {g.rotulo}{internados > 0 && <span className="cl-conta neutra">{internados}</span>}</a> : (
                <div key={g.rotulo} className="cl-grupo">
                  <button className={`cl-item ${lugar?.[0] === g.rotulo ? 'ativo' : ''}`} aria-expanded={aberto === g.rotulo} onClick={() => setAberto(aberto === g.rotulo ? null : g.rotulo)}>{g.rotulo}<ChevronDown size={12} /></button>
                  {aberto === g.rotulo && <div className="cl-lista">{g.itens.map((m) => <a key={m.rota + m.rotulo} href={`#/${m.rota}`} onClick={fechar}>{m.rotulo}</a>)}</div>}
                </div>
              )))}
              <div className="cl-grupo">
                <button className="cl-item cl-sino" aria-label={`Avisos: ${avisos.length}`} aria-expanded={aberto === 'avisos'} onClick={() => setAberto(aberto === 'avisos' ? null : 'avisos')}><Bell size={19} /><span className="cl-conta amarela">{avisos.length}</span></button>
                {aberto === 'avisos' && <div className="cl-lista cl-avisos">{avisos.map((x) => <a key={x.rota} href={`#/${x.rota}`} onClick={fechar}><x.Icone size={16} className={`txt-${x.tom}`} /><span className="flex1">{x.texto}</span></a>)}{!avisos.length && <p className="muted">Nenhum aviso agora.</p>}</div>}
              </div>
            </nav>
            <div className="cl-busca" role="search"><input id="busca-topo" onKeyDown={(e) => e.key === 'Enter' && pesquisar()} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente ou animal" aria-label="Nome do cliente ou animal" /><button className="btn" onClick={pesquisar}>Pesquisar</button></div>
          </div>
        </div>
      </header>
      <div className="cl-trilha"><div>
        <nav aria-label="Você está em"><a href="#/inicio">Início</a>{trilha.map(([nome, rota], i) => <span key={nome + i}> / {rota && i < trilha.length - 1 ? <a href={`#/${rota}`}>{nome}</a> : nome}</span>)}</nav>
        <span className="cl-usuario">
          {NUVEM && perfil ? <>
            <button className={`cl-sync ${sync.online ? '' : 'txt-perigo'}`} title="Sincronizar agora" onClick={() => { void sincronizar(); void sincGestao(); }}>{sync.online ? <RefreshCw size={13} className={sync.sincronizando ? 'girando' : ''} /> : <CloudOff size={13} />} {!sync.online ? 'Sem internet' : pendentes ? `Enviando ${pendentes}…` : 'Sincronizado'}</button>
            <span title={PAPEIS[perfil.papel].r}>{perfil.nome}</span><button className="cl-sync" onClick={sair}><LogOut size={13} /> Sair</button>
          </> : <><span className="cl-demo">Demonstração</span>{equipe.length ? <select value={db.usuarioAtual} onChange={(e) => atualizar((d) => { d.usuarioAtual = e.target.value; })} aria-label="Quem está usando">{!equipe.includes(db.usuarioAtual) && <option value="">Quem está usando?</option>}{equipe.map((u) => <option key={u}>{u}</option>)}</select> : <a href="#/usuarios">Cadastrar profissionais</a>}</>}
        </span>
      </div></div>
      <main className="cl-conteudo"><CarregandoDados>{conteudo}</CarregandoDados></main>
      <footer className="cl-rodape"><div>
        <section><img src={logoCirculo} alt="" /><b>{db.config.clinica}</b><small>{[db.config.endereco, db.config.telefone].filter(Boolean).join(' • ')}</small></section>
        {menu.filter((g) => ['Listar', 'Relatórios', 'Configurações'].includes(g.rotulo)).map((g) => <section key={g.rotulo}><h2>{g.rotulo}</h2>{g.itens.slice(0, 6).map((m) => <a key={m.rota + m.rotulo} href={`#/${m.rota}`}>{m.rotulo}</a>)}</section>)}
      </div></footer>
    </div>
  );
}
