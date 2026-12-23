import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BedDouble, ChevronDown, CloudOff, Lock, LogOut, Menu, RefreshCw, Search, X } from 'lucide-react';
import { useRota, ir } from './router';
import { useStore, nomesEquipe } from './store';
import logoCirculo from './assets/logo-vetclin-circulo.png';
import AppInternacao from './AppInternacao';
import Equipe from './pages/Equipe';
import Admin from './pages/Admin';
import { DadosBackup, DadosClinica } from './pages/Configuracoes';
import { useAuth, PAPEIS, type Permissoes } from './auth';
import { NUVEM } from './lib/supabase';
import { Vazio } from './components/ui';
import { useDados, useLista } from './clinica/dados';
import { Cabecalho, CarregandoDados } from './clinica/comum';
import Inicio from './clinica/telas/Inicio';
import AgendaClinica from './clinica/telas/AgendaClinica';
import Clientes, { ClienteFicha } from './clinica/telas/Clientes';
import PetFicha from './clinica/telas/PetFicha';
import Atender from './clinica/telas/Atender';
import Vendas, { VendaPage } from './clinica/telas/Vendas';
import CaixaTela from './clinica/telas/Caixa';
import Estoque, { CompraNova } from './clinica/telas/Estoque';
import { Aniversarios, Retornos, Sumidos } from './clinica/telas/Relacionamento';
import Financeiro, { Receber } from './clinica/telas/Financeiro';
import Notas from './clinica/telas/Notas';
import Importar from './clinica/telas/Importar';
import ConfigGestao from './clinica/telas/ConfigGestao';

type ItemMenu = { rota: string; rotulo: string; exige?: keyof Permissoes; so?: 'nuvem' | 'local' };
const MENU: { rotulo: string; itens: ItemMenu[] }[] = [
  { rotulo: 'Listar', itens: [
    { rota: 'clientes', rotulo: 'Clientes e animais' }, { rota: 'vendas', rotulo: 'Tickets', exige: 'vender' }, { rota: 'vendas?status=orcamento', rotulo: 'Orçamentos', exige: 'vender' },
    { rota: 'sumidos', rotulo: 'Clientes sumidos' }, { rota: 'aniversarios', rotulo: 'Aniversariantes' },
  ] },
  { rotulo: 'Cadastros', itens: [
    { rota: 'clientes?novo=1', rotulo: 'Cliente e animal' }, { rota: 'estoque/itens?novo=1', rotulo: 'Produto ou serviço', exige: 'vender' }, { rota: 'estoque/fornecedores', rotulo: 'Fornecedores', exige: 'vender' },
    { rota: 'importar', rotulo: 'Importar do sistema antigo', exige: 'configurar' },
  ] },
  { rotulo: 'Agendamentos', itens: [{ rota: 'agendamentos', rotulo: 'Agenda' }, { rota: 'retornos', rotulo: 'Vacinas e retornos' }] },
  { rotulo: 'Estoque', itens: [
    { rota: 'estoque/itens', rotulo: 'Produtos e serviços' }, { rota: 'compra/nova', rotulo: 'Entrada de mercadoria', exige: 'vender' }, { rota: 'estoque/comprar', rotulo: 'O que comprar', exige: 'vender' },
    { rota: 'estoque/validade', rotulo: 'Validade' }, { rota: 'estoque/movimentos', rotulo: 'Movimentações' }, { rota: 'estoque/compras', rotulo: 'Compras', exige: 'vender' },
  ] },
  { rotulo: 'Financeiro', itens: [
    { rota: 'vendas?status=aberta', rotulo: 'Recepção (tickets pendentes)', exige: 'vender' }, { rota: 'venda/nova', rotulo: 'Venda rápida', exige: 'vender' }, { rota: 'caixa', rotulo: 'Caixa', exige: 'vender' },
    { rota: 'receber', rotulo: 'Contas a receber', exige: 'vender' }, { rota: 'financeiro/pagar', rotulo: 'Contas a pagar', exige: 'gerir' }, { rota: 'notas', rotulo: 'Notas fiscais', exige: 'vender' },
  ] },
  { rotulo: 'Relatórios', itens: [
    { rota: 'financeiro/resumo', rotulo: 'Resultado do mês', exige: 'gerir' }, { rota: 'financeiro/fluxo', rotulo: 'Fluxo de caixa', exige: 'gerir' }, { rota: 'financeiro/comissoes', rotulo: 'Comissões', exige: 'gerir' }, { rota: 'financeiro/itens', rotulo: 'Mais vendidos', exige: 'gerir' },
  ] },
  { rotulo: 'Configurações', itens: [
    { rota: 'ajustes', rotulo: 'Clínica, notas e mensagens', exige: 'configurar' }, { rota: 'profissionais', rotulo: 'Profissionais', so: 'local' }, { rota: 'usuarios', rotulo: 'Usuários e acessos', exige: 'admin', so: 'nuvem' },
  ] },
];

/** Telas da área de internação: interface própria, separada do restante */
const INTERNACAO = new Set(['painel', 'agenda', 'internar', 'pacientes', 'paciente', 'calculadoras', 'bulario', 'config', 'equipe', 'admin']);
const ROTA_EXIGE: Record<string, keyof Permissoes> = { usuarios: 'admin', ajustes: 'configurar', atender: 'atender', vendas: 'vender', venda: 'vender', caixa: 'vender', receber: 'vender', notas: 'vender', compra: 'vender', financeiro: 'gerir', importar: 'configurar' };
/** Em que menu fica cada tela, para a trilha e o destaque */
const LUGAR: Record<string, [string, string]> = {
  clientes: ['Listar', 'Clientes e animais'], cliente: ['Listar', 'Cliente'], pet: ['Listar', 'Ficha do animal'], atender: ['Listar', 'Atendimento'], sumidos: ['Listar', 'Clientes sumidos'], aniversarios: ['Listar', 'Aniversariantes'],
  importar: ['Cadastros', 'Importar dados'], agendamentos: ['Agendamentos', 'Agenda'], retornos: ['Agendamentos', 'Vacinas e retornos'], estoque: ['Estoque', 'Produtos e serviços'], compra: ['Estoque', 'Entrada de mercadoria'],
  vendas: ['Financeiro', 'Tickets'], venda: ['Financeiro', 'Ticket'], caixa: ['Financeiro', 'Caixa'], receber: ['Financeiro', 'Contas a receber'], notas: ['Financeiro', 'Notas fiscais'], financeiro: ['Relatórios', 'Financeiro'],
  ajustes: ['Configurações', 'Clínica'], profissionais: ['Configurações', 'Profissionais'], usuarios: ['Configurações', 'Usuários e acessos'],
};

export default function App() {
  const { partes } = useRota();
  return INTERNACAO.has(partes[0]) ? <AppInternacao /> : <AppClinica />;
}

function AppClinica() {
  const { partes, params } = useRota();
  const { db, atualizar, sync, sincronizar } = useStore();
  const { perfil, pode, sair } = useAuth();
  const { pendentes: pendGestao, sincronizar: sincGestao } = useDados();
  const pendentes = sync.pendentes + pendGestao;
  const notasErro = useLista('notas').filter((n) => n.status === 'erro').length;
  const internados = db.pacientes.filter((p) => p.status === 'internado').length;
  const equipe = nomesEquipe(db.config);
  const [celular, setCelular] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const barra = useRef<HTMLElement>(null);
  const pagina = partes[0] || 'inicio';
  const lugar = LUGAR[pagina];
  const menu = MENU.map((g) => ({ ...g, itens: g.itens.filter((m) => (!m.exige || pode[m.exige]) && (!m.so || (m.so === 'nuvem') === NUVEM)) })).filter((g) => g.itens.length);
  const fechar = () => { setAberto(null); setCelular(false); };

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !barra.current?.contains(e.target as Node)) setAberto(null); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', fora);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', fora); };
  }, [aberto]);

  const pesquisar = (e: FormEvent) => { e.preventDefault(); fechar(); ir(`/clientes?q=${encodeURIComponent(q.trim())}`); setQ(''); };

  let conteudo;
  if (ROTA_EXIGE[pagina] && !pode[ROTA_EXIGE[pagina]]) conteudo = <div className="pagina"><Vazio icone={<Lock size={36} />} titulo="Seu nível de acesso não permite abrir esta tela" texto="Fale com o administrador da clínica se precisar desta permissão." acao={<a className="btn btn-primario" href="#/inicio">Voltar ao início</a>} /></div>;
  else switch (pagina) {
    case 'agendamentos': conteudo = <AgendaClinica />; break;
    case 'clientes': conteudo = <Clientes key={params.toString()} inicial={params.get('q') ?? ''} cadastrar={!!params.get('novo')} />; break;
    case 'cliente': conteudo = <ClienteFicha key={partes[1]} id={partes[1]} />; break;
    case 'pet': conteudo = <PetFicha key={partes[1]} id={partes[1]} aba={partes[2]} />; break;
    case 'atender': conteudo = <Atender key={partes[1] + params.toString()} petId={partes[1]} editarId={params.get('editar') ?? undefined} agendamentoId={params.get('ag') ?? undefined} tipo={params.get('tipo') ?? undefined} />; break;
    case 'retornos': conteudo = <Retornos />; break;
    case 'sumidos': conteudo = <Sumidos />; break;
    case 'aniversarios': conteudo = <Aniversarios />; break;
    case 'vendas': conteudo = <Vendas key={params.toString()} params={params} />; break;
    case 'venda': conteudo = <VendaPage id={partes[1] ?? 'nova'} params={params} />; break;
    case 'caixa': conteudo = <CaixaTela />; break;
    case 'receber': conteudo = <div className="pagina"><Cabecalho titulo="Contas a receber" /><Receber /></div>; break;
    case 'estoque': conteudo = <Estoque key={params.toString()} aba={partes[1]} cadastrar={!!params.get('novo')} />; break;
    case 'compra': conteudo = <CompraNova />; break;
    case 'notas': conteudo = <Notas />; break;
    case 'financeiro': conteudo = <Financeiro aba={partes[1]} />; break;
    case 'importar': conteudo = <Importar />; break;
    case 'ajustes': conteudo = <div className="pagina"><Cabecalho titulo="Configurações da clínica" sub="Alas, boxes e o restante da internação ficam nas configurações da área de internação" /><DadosClinica /><ConfigGestao /><DadosBackup /></div>; break;
    case 'usuarios': conteudo = <Admin />; break;
    case 'profissionais': conteudo = <Equipe />; break;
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
              {menu.map((g) => (
                <div key={g.rotulo} className="cl-grupo">
                  <button className={`cl-item ${lugar?.[0] === g.rotulo ? 'ativo' : ''}`} aria-expanded={aberto === g.rotulo} onClick={() => setAberto(aberto === g.rotulo ? null : g.rotulo)}>{g.rotulo}{g.rotulo === 'Financeiro' && notasErro > 0 && <span className="cl-conta" title="Notas com erro">{notasErro}</span>}<ChevronDown size={13} /></button>
                  {aberto === g.rotulo && <div className="cl-lista">{g.itens.map((m) => <a key={m.rota} href={`#/${m.rota}`} onClick={fechar}>{m.rotulo}{m.rota === 'notas' && notasErro > 0 && <span className="cl-conta">{notasErro}</span>}</a>)}</div>}
                </div>
              ))}
              <a className="cl-item cl-internacao" href="#/painel" onClick={fechar}><BedDouble size={16} /> Internação{internados > 0 && <span className="cl-conta neutra">{internados}</span>}</a>
            </nav>
            <form className="cl-busca" onSubmit={pesquisar} role="search"><input id="busca-topo" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente ou animal" aria-label="Nome do cliente ou animal" /><button className="btn" type="submit"><Search size={15} /> Pesquisar</button></form>
          </div>
        </div>
      </header>
      <div className="cl-trilha"><div>
        <span><a href="#/inicio">Início</a>{lugar && <> / {lugar[0]} / <b>{lugar[1]}</b></>}</span>
        <span className="cl-usuario">
          {NUVEM && perfil ? <>
            <button className={`cl-sync ${sync.online ? '' : 'txt-perigo'}`} title="Sincronizar agora" onClick={() => { void sincronizar(); void sincGestao(); }}>{sync.online ? <RefreshCw size={13} className={sync.sincronizando ? 'girando' : ''} /> : <CloudOff size={13} />} {!sync.online ? 'Sem internet' : pendentes ? `Enviando ${pendentes}…` : 'Sincronizado'}</button>
            <span title={PAPEIS[perfil.papel].r}>{perfil.nome}</span><button className="cl-sync" onClick={sair}><LogOut size={13} /> Sair</button>
          </> : <><span className="cl-demo">Demonstração</span>{equipe.length ? <select value={db.usuarioAtual} onChange={(e) => atualizar((d) => { d.usuarioAtual = e.target.value; })} aria-label="Quem está usando">{!equipe.includes(db.usuarioAtual) && <option value="">Quem está usando?</option>}{equipe.map((u) => <option key={u}>{u}</option>)}</select> : <a href="#/profissionais">Cadastrar profissionais</a>}</>}
        </span>
      </div></div>
      <main className="cl-conteudo"><CarregandoDados>{conteudo}</CarregandoDados></main>
      <footer className="cl-rodape">{db.config.clinica}{db.config.endereco && ` • ${db.config.endereco}`}</footer>
    </div>
  );
}
