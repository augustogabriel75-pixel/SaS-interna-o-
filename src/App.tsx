import { useMemo, useState } from 'react';
import {
  Banknote, Cake, CalendarDays, FileText, HandCoins, History, House, Import, Package, ShoppingCart, Syringe, TrendingUp, UserX, LayoutGrid, Clock, Users, PlusCircle, Calculator, Pill, Settings, Menu, X, UserCircle2, Stethoscope, ShieldCheck, LogOut, Cloud, CloudOff, RefreshCw, Lock,
} from 'lucide-react';
import { useRota, ir } from './router';
import { useStore, nomesEquipe } from './store';
import logoCirculo from './assets/logo-vetclin-circulo.png';
import Equipe from './pages/Equipe';
import { dosesPaciente } from './utils/calc';
import Painel from './pages/Painel';
import Agenda from './pages/Agenda';
import Pacientes from './pages/Pacientes';
import Internar from './pages/Internar';
import PacientePage from './pages/paciente/PacientePage';
import Calculadoras from './pages/Calculadoras';
import Bulario from './pages/Bulario';
import Configuracoes from './pages/Configuracoes';
import Admin from './pages/Admin';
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

type ItemMenu = { id: string; rotulo: string; icone: typeof LayoutGrid; exige?: keyof Permissoes; so?: 'nuvem' | 'local' };

const MENU: { grupo?: string; itens: ItemMenu[] }[] = [
  { itens: [{ id: 'inicio', rotulo: 'Início', icone: House }] },
  { grupo: 'Atendimento', itens: [
    { id: 'agendamentos', rotulo: 'Agenda', icone: CalendarDays },
    { id: 'clientes', rotulo: 'Clientes e pets', icone: Users },
    { id: 'retornos', rotulo: 'Vacinas e retornos', icone: Syringe },
    { id: 'sumidos', rotulo: 'Clientes sumidos', icone: UserX },
    { id: 'aniversarios', rotulo: 'Aniversários', icone: Cake },
  ] },
  { grupo: 'Internação', itens: [
    { id: 'painel', rotulo: 'Mapa de internação', icone: LayoutGrid },
    { id: 'agenda', rotulo: 'Medicações do dia', icone: Clock },
    { id: 'internar', rotulo: 'Nova internação', icone: PlusCircle, exige: 'internar' },
    { id: 'pacientes', rotulo: 'Histórico de internações', icone: History },
    { id: 'calculadoras', rotulo: 'Calculadoras', icone: Calculator },
    { id: 'bulario', rotulo: 'Bulário', icone: Pill },
  ] },
  { grupo: 'Vendas', itens: [
    { id: 'vendas', rotulo: 'Vendas', icone: ShoppingCart, exige: 'vender' },
    { id: 'caixa', rotulo: 'Caixa', icone: Banknote, exige: 'vender' },
    { id: 'receber', rotulo: 'Contas a receber', icone: HandCoins, exige: 'vender' },
    { id: 'estoque', rotulo: 'Estoque', icone: Package },
    { id: 'notas', rotulo: 'Notas fiscais', icone: FileText, exige: 'vender' },
  ] },
  { grupo: 'Gestão', itens: [
    { id: 'financeiro', rotulo: 'Financeiro', icone: TrendingUp, exige: 'gerir' },
    { id: 'equipe', rotulo: 'Profissionais', icone: Stethoscope, so: 'local' },
    { id: 'config', rotulo: 'Configurações', icone: Settings, exige: 'configurar' },
    { id: 'importar', rotulo: 'Importar dados', icone: Import, exige: 'configurar' },
    { id: 'admin', rotulo: 'Usuários e acessos', icone: ShieldCheck, exige: 'admin', so: 'nuvem' },
  ] },
];
/** Telas de detalhe acendem o item de menu de onde vieram */
const PAI: Record<string, string> = { paciente: 'pacientes', cliente: 'clientes', pet: 'clientes', atender: 'clientes', venda: 'vendas', compra: 'estoque' };

const ROTA_EXIGE: Record<string, keyof Permissoes> = { internar: 'internar', config: 'configurar', admin: 'admin', atender: 'atender', vendas: 'vender', venda: 'vender', caixa: 'vender', receber: 'vender', notas: 'vender', compra: 'vender', financeiro: 'gerir', importar: 'configurar' };

function SemPermissao() {
  return (
    <div className="pagina">
      <Vazio icone={<Lock size={36} />} titulo="Seu nível de acesso não permite abrir esta tela" texto="Fale com o administrador da clínica se precisar desta permissão." acao={<a className="btn btn-primario" href="#/inicio">Voltar ao início</a>} />
    </div>
  );
}

export default function App() {
  const { partes, params } = useRota();
  const { db, atualizar, agora, sync, sincronizar } = useStore();
  const { perfil, pode, sair } = useAuth();
  const [menuAberto, setMenuAberto] = useState(false);
  const pagina = partes[0] || 'inicio';
  const { pendentes: pendGestao, sincronizar: sincGestao } = useDados();
  const notasErro = useLista('notas').filter((n) => n.status === 'erro').length;
  const pendentes = sync.pendentes + pendGestao;
  const equipe = nomesEquipe(db.config);

  const atrasadas = useMemo(() => {
    const de = new Date(agora.getTime() - 24 * 3600_000);
    return db.pacientes
      .filter((p) => p.status === 'internado')
      .flatMap((p) => dosesPaciente(p, de, agora, agora))
      .filter((d) => d.status === 'atrasado').length;
  }, [db.pacientes, agora]);

  const menu = MENU.map((g) => ({ ...g, itens: g.itens.filter((m) => (!m.exige || pode[m.exige]) && (!m.so || (m.so === 'nuvem') === NUVEM)) }));
  const alertas: Record<string, number> = { agenda: atrasadas, notas: notasErro };
  const editando = pagina === 'internar' && params.get('editar');
  const bloqueado = (ROTA_EXIGE[pagina] && !pode[ROTA_EXIGE[pagina]] && !(editando && pode.editarPaciente)) || (pagina === 'admin' && !NUVEM) || (pagina === 'equipe' && NUVEM);

  let conteudo;
  if (bloqueado) conteudo = <SemPermissao />;
  else switch (pagina) {
    case 'agenda': conteudo = <Agenda />; break;
    case 'pacientes': conteudo = <Pacientes />; break;
    case 'internar': conteudo = <Internar key={params.toString()} boxInicial={params.get('box') ?? undefined} petInicial={params.get('pet') ?? undefined} editarId={params.get('editar') ?? undefined} />; break;
    case 'paciente': conteudo = <PacientePage id={partes[1]} aba={partes[2]} />; break;
    case 'calculadoras': conteudo = <Calculadoras />; break;
    case 'bulario': conteudo = <Bulario />; break;
    case 'config': conteudo = <Configuracoes />; break;
    case 'equipe': conteudo = <Equipe />; break;
    case 'admin': conteudo = <Admin />; break;
    case 'painel': conteudo = <Painel />; break;
    case 'agendamentos': conteudo = <AgendaClinica />; break;
    case 'clientes': conteudo = <Clientes />; break;
    case 'cliente': conteudo = <ClienteFicha key={partes[1]} id={partes[1]} />; break;
    case 'pet': conteudo = <PetFicha key={partes[1]} id={partes[1]} aba={partes[2]} />; break;
    case 'atender': conteudo = <Atender key={partes[1] + params.toString()} petId={partes[1]} editarId={params.get('editar') ?? undefined} agendamentoId={params.get('ag') ?? undefined} />; break;
    case 'retornos': conteudo = <Retornos />; break;
    case 'sumidos': conteudo = <Sumidos />; break;
    case 'aniversarios': conteudo = <Aniversarios />; break;
    case 'vendas': conteudo = <Vendas />; break;
    case 'venda': conteudo = <VendaPage id={partes[1] ?? 'nova'} params={params} />; break;
    case 'caixa': conteudo = <CaixaTela />; break;
    case 'receber': conteudo = <div className="pagina"><Cabecalho titulo="Contas a receber" /><Receber /></div>; break;
    case 'estoque': conteudo = <Estoque aba={partes[1]} />; break;
    case 'compra': conteudo = <CompraNova />; break;
    case 'notas': conteudo = <Notas />; break;
    case 'financeiro': conteudo = <Financeiro aba={partes[1]} />; break;
    case 'importar': conteudo = <Importar />; break;
    default: conteudo = <Inicio />;
  }

  return (
    <div className="app">
      <aside className={`lateral ${menuAberto ? 'aberta' : ''}`}>
        <div className="marca">
          <img className="marca-logo" src={logoCirculo} alt="VetClin" />
          <div>
            <strong>{db.config.clinica.split(' ')[0] || 'VetClin'}</strong>
            <small>Clínica veterinária</small>
          </div>
          <button className="btn-icone so-mobile" onClick={() => setMenuAberto(false)} aria-label="Fechar menu"><X size={20} /></button>
        </div>
        <nav>
          {menu.filter((g) => g.itens.length).map((g) => (
            <div key={g.grupo ?? 'topo'} className="nav-grupo">
              {g.grupo && <span className="nav-titulo">{g.grupo}</span>}
              {g.itens.map((m) => {
                const Icone = m.icone;
                return (
                  <a key={m.id} href={`#/${m.id}`} className={`nav-item ${(PAI[pagina] ?? pagina) === m.id ? 'ativo' : ''}`} onClick={() => setMenuAberto(false)}>
                    <Icone size={18} />
                    <span>{m.rotulo}</span>
                    {alertas[m.id] > 0 && <span className="nav-alerta">{alertas[m.id]}</span>}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="lateral-rodape">
          {NUVEM && perfil ? (
            <>
              <div className="usuario-logado">
                <UserCircle2 size={22} />
                <div className="flex1">
                  <strong>{perfil.nome}</strong>
                  <small>{PAPEIS[perfil.papel].r}</small>
                </div>
                <button className="btn-icone" onClick={sair} title="Sair" aria-label="Sair"><LogOut size={18} /></button>
              </div>
              <button className={`status-sync ${sync.online ? (pendentes ? 'pendente' : 'ok') : 'offline'}`} onClick={() => { void sincronizar(); void sincGestao(); }} title="Sincronizar agora">
                {sync.online ? (sync.sincronizando ? <RefreshCw size={14} className="girando" /> : <Cloud size={14} />) : <CloudOff size={14} />}
                {!sync.online ? `Sem internet${pendentes ? ` • ${pendentes} pendente(s)` : ' • salvo no aparelho'}` : pendentes ? `Enviando ${pendentes} alteração(ões)…` : 'Sincronizado'}
              </button>
            </>
          ) : equipe.length ? (
            <label className="usuario">
              <UserCircle2 size={20} />
              <select value={db.usuarioAtual} onChange={(e) => atualizar((d) => { d.usuarioAtual = e.target.value; })} aria-label="Profissional de plantão">
                {!equipe.includes(db.usuarioAtual) && <option value="">Quem está de plantão?</option>}
                {equipe.map((u) => <option key={u}>{u}</option>)}
              </select>
            </label>
          ) : (
            <a className="btn btn-sm btn-secundario" href="#/equipe" onClick={() => setMenuAberto(false)}>Cadastrar profissionais</a>
          )}
          {!NUVEM && <small className="aviso-demo">Modo demonstração: sem login, dados só neste navegador</small>}
          <small>Plantão: {agora.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })} • {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small>
        </div>
      </aside>
      {menuAberto && <div className="lateral-fundo" onClick={() => setMenuAberto(false)} />}

      <div className="principal">
        <header className="topo so-mobile">
          <button className="btn-icone" onClick={() => setMenuAberto(true)} aria-label="Abrir menu"><Menu size={22} /></button>
          <span className="topo-marca"><img src={logoCirculo} alt="" /> <strong>{db.config.clinica.split(' ')[0] || 'VetClin'}</strong>{NUVEM && !sync.online && <CloudOff size={16} className="txt-alerta" aria-label="Sem internet" />}</span>
          <button className="btn-icone" onClick={() => ir('/agenda')} aria-label="Agenda">
            <Clock size={20} />
            {atrasadas > 0 && <span className="ponto-alerta">{atrasadas}</span>}
          </button>
        </header>
        <main className="conteudo"><CarregandoDados>{conteudo}</CarregandoDados></main>
      </div>
    </div>
  );
}
