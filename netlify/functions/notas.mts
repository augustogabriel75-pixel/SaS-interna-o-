/** POST /api/notas — chamado pelo sistema logo depois de uma venda quitada ou de um pedido de nota */
import { ErroNota } from '../lib/fiscal';
import { ambientePadrao, processarNotas } from '../lib/processar';

export default async (req: Request) => {
  if (!['GET', 'POST'].includes(req.method)) return Response.json({ erro: 'Método não permitido' }, { status: 405 });
  try {
    const amb = ambientePadrao();
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
    const { data } = jwt ? await amb.banco.auth.getUser(jwt) : { data: { user: null } };
    const { data: perfil } = data.user ? await amb.banco.from('perfis').select('ativo, papel, permissoes').eq('id', data.user.id).maybeSingle() : { data: null };
    const vende = perfil?.papel === 'admin' || (perfil?.permissoes?.vender ?? perfil?.papel !== 'auxiliar');
    if (!perfil?.ativo || !vende) return Response.json({ erro: 'Sem permissão' }, { status: 403 });
    // GET: a tela de configurações confere se as chaves do emissor já foram cadastradas na hospedagem
    if (req.method === 'GET') return Response.json({ homologacao: !!process.env.FOCUS_TOKEN_HOMOLOGACAO, producao: !!process.env.FOCUS_TOKEN_PRODUCAO });
    return Response.json(await processarNotas(amb, 3));
  } catch (e) {
    console.error(e);
    return Response.json({ erro: e instanceof ErroNota ? e.message : 'Falha no emissor de notas' }, { status: 500 });
  }
};

export const config = { path: '/api/notas' };
