-- ════════════════════════════════════════════════════════════════════
--  VetClin — estrutura do banco (Supabase): internação + gestão da clínica
--  Como usar: Supabase → SQL Editor → New query → cole TODO este arquivo → Run.
--  Pode ser executado mais de uma vez sem problema.
-- ════════════════════════════════════════════════════════════════════

-- ───────── Tabelas
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nome text not null,
  papel text not null default 'auxiliar' check (papel in ('admin', 'veterinario', 'auxiliar')),
  funcao text not null default 'auxiliar',
  crmv text,
  especialidade text,
  telefone text,
  ativo boolean not null default false,
  criado_em timestamptz not null default now()
);

-- Nível de acesso "recepcao" (bancos criados antes dele têm a regra antiga)
alter table public.perfis drop constraint if exists perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check check (papel in ('admin', 'veterinario', 'auxiliar', 'recepcao'));
-- Permissões marcadas uma a uma no perfil: {"vender": true, "financeiro": false, ...}. Vazio = o padrão do nível de acesso.
alter table public.perfis add column if not exists permissoes jsonb;

create table if not exists public.config (
  id int primary key default 1 check (id = 1),
  dados jsonb not null,
  versao int not null default 1,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);

create table if not exists public.pacientes (
  id text primary key,
  dados jsonb not null,
  status text not null default 'internado',
  versao int not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid
);
create index if not exists pacientes_status_idx on public.pacientes (status, atualizado_em desc);

create table if not exists public.atividades (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  usuario_id uuid,
  usuario_nome text,
  acao text not null,
  paciente_id text,
  paciente_nome text
);
create index if not exists atividades_data_idx on public.atividades (criado_em desc);

-- ───────── Funções auxiliares
create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where id = auth.uid() and ativo
$$;

create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and ativo)
$$;

-- O que o usuário pode fazer. Segue a mesma tabela de permissoesPadrao() no aplicativo (src/auth.tsx).
create or replace function public.pode(k text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select papel = 'admin' or coalesce((permissoes ->> k)::boolean, case
      when k in ('atender', 'internar') then papel = 'veterinario'
      when k = 'monitorar' then papel in ('veterinario', 'auxiliar')
      when k in ('vender', 'estoque') then papel in ('veterinario', 'recepcao')
      else false end)
    from public.perfis where id = auth.uid() and ativo), false)
$$;

-- Usada na tela de login (antes de entrar) para saber se é o primeiro acesso
create or replace function public.existe_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where papel = 'admin' and ativo)
$$;
grant execute on function public.existe_admin() to anon, authenticated;

-- Cria o perfil de cada nova conta. A PRIMEIRA conta vira administradora;
-- as demais nascem inativas até o administrador liberar.
create or replace function public.ao_criar_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  primeiro boolean;
begin
  select not exists (select 1 from public.perfis) into primeiro;
  insert into public.perfis (id, email, nome, papel, funcao, ativo)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    case when primeiro then 'admin' else 'auxiliar' end,
    case when primeiro then 'veterinario' else 'auxiliar' end,
    primeiro
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.ao_criar_usuario();

-- Regras de gravação de pacientes (valem mesmo fora do aplicativo)
create or replace function public.pacientes_antes_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p text := public.meu_papel();
  livres text[] := array['aplicacoes', 'registros', 'evolucoes', 'peso'];
begin
  if p is null then
    raise exception 'Usuário sem acesso liberado' using errcode = '42501';
  end if;
  if not public.pode('internar') and not public.pode('monitorar') then
    raise exception 'Seu perfil não altera a ficha de internação' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and not public.pode('internar') then
    raise exception 'Seu perfil não pode internar pacientes' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if not public.pode('internar') and (old.dados - livres) is distinct from (new.dados - livres) then
      raise exception 'Seu perfil só pode checar medicações e registrar monitoramento e anotações' using errcode = '42501';
    end if;
    new.versao := old.versao + 1;
    new.criado_em := old.criado_em;
  end if;
  new.status := coalesce(new.dados ->> 'status', new.status);
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end $$;

drop trigger if exists pacientes_antes_gravar on public.pacientes;
create trigger pacientes_antes_gravar before insert or update on public.pacientes
  for each row execute function public.pacientes_antes_gravar();

create or replace function public.config_antes_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then new.versao := old.versao + 1; end if;
  new.atualizado_em := now();
  new.atualizado_por := auth.uid();
  return new;
end $$;

drop trigger if exists config_antes_gravar on public.config;
create trigger config_antes_gravar before insert or update on public.config
  for each row execute function public.config_antes_gravar();

-- Histórico de atividades (quem fez o quê)
create or replace function public.registrar_atividade() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  acao text;
  len_old int;
begin
  if tg_op = 'INSERT' then
    acao := 'internou o paciente';
  elsif old.status is distinct from new.status then
    acao := case new.status when 'alta' then 'deu alta' when 'obito' then 'registrou óbito'
      when 'transferido' then 'registrou transferência' else 'reabriu a internação' end;
  elsif old.dados -> 'prescricoes' is distinct from new.dados -> 'prescricoes' then
    acao := 'alterou a prescrição';
  elsif jsonb_array_length(coalesce(new.dados -> 'aplicacoes', '[]')) > jsonb_array_length(coalesce(old.dados -> 'aplicacoes', '[]')) then
    acao := 'checou medicação';
  elsif old.dados -> 'aplicacoes' is distinct from new.dados -> 'aplicacoes' then
    acao := 'corrigiu checagem de medicação';
  elsif old.dados -> 'registros' is distinct from new.dados -> 'registros' then
    acao := 'registrou monitoramento';
  elsif old.dados -> 'fluidos' is distinct from new.dados -> 'fluidos' then
    acao := 'alterou a fluidoterapia';
  elsif old.dados -> 'evolucoes' is distinct from new.dados -> 'evolucoes' then
    acao := 'registrou evolução';
  elsif old.dados -> 'boletins' is distinct from new.dados -> 'boletins' then
    acao := 'emitiu boletim';
  else
    acao := 'atualizou dados';
  end if;
  insert into public.atividades (usuario_id, usuario_nome, acao, paciente_id, paciente_nome)
  values (auth.uid(), (select nome from public.perfis where id = auth.uid()), acao, new.id, new.dados ->> 'nome');
  return null;
end $$;

drop trigger if exists registrar_atividade on public.pacientes;
create trigger registrar_atividade after insert or update on public.pacientes
  for each row execute function public.registrar_atividade();

-- Registro de exclusão de paciente (cadastros de teste ou feitos por engano)
create or replace function public.registrar_exclusao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.atividades (usuario_id, usuario_nome, acao, paciente_id, paciente_nome)
  values (auth.uid(), (select nome from public.perfis where id = auth.uid()), 'excluiu o paciente', old.id, old.dados ->> 'nome');
  return old;
end $$;

drop trigger if exists registrar_exclusao on public.pacientes;
create trigger registrar_exclusao after delete on public.pacientes
  for each row execute function public.registrar_exclusao();

-- ───────── Segurança por linha (RLS)
alter table public.perfis enable row level security;
alter table public.config enable row level security;
alter table public.pacientes enable row level security;
alter table public.atividades enable row level security;

drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated
  using (public.usuario_ativo() or id = auth.uid());
drop policy if exists perfis_admin_editar on public.perfis;
create policy perfis_admin_editar on public.perfis for update to authenticated
  using (public.meu_papel() = 'admin') with check (public.meu_papel() = 'admin');
drop policy if exists perfis_admin_excluir on public.perfis;
create policy perfis_admin_excluir on public.perfis for delete to authenticated
  using (public.meu_papel() = 'admin' and id <> auth.uid());

drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to authenticated using (public.usuario_ativo());
drop policy if exists config_admin_inserir on public.config;
create policy config_admin_inserir on public.config for insert to authenticated with check (public.meu_papel() = 'admin');
drop policy if exists config_admin_editar on public.config;
create policy config_admin_editar on public.config for update to authenticated
  using (public.meu_papel() = 'admin') with check (public.meu_papel() = 'admin');

drop policy if exists pacientes_ler on public.pacientes;
create policy pacientes_ler on public.pacientes for select to authenticated using (public.usuario_ativo());
drop policy if exists pacientes_inserir on public.pacientes;
create policy pacientes_inserir on public.pacientes for insert to authenticated
  with check (public.pode('internar'));
drop policy if exists pacientes_editar on public.pacientes;
create policy pacientes_editar on public.pacientes for update to authenticated
  using (public.usuario_ativo()) with check (public.usuario_ativo());
drop policy if exists pacientes_excluir on public.pacientes;
create policy pacientes_excluir on public.pacientes for delete to authenticated using (public.meu_papel() = 'admin');

drop policy if exists atividades_ler on public.atividades;
create policy atividades_ler on public.atividades for select to authenticated using (public.meu_papel() = 'admin');

-- ───────── Tempo real (atualiza as telas de todos automaticamente)
do $$
begin
  begin alter publication supabase_realtime add table public.pacientes; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.config; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.perfis; exception when duplicate_object then null; end;
end $$;

-- ════════════════════════════════════════════════════════════════════
--  GESTÃO DA CLÍNICA: clientes, pets, agenda, prontuário, vendas, estoque, financeiro e notas
--  Cada registro é um documento (dados) com versão. O aplicativo grava em lotes pela função
--  gravar_lote: ou o lote inteiro entra, ou nada entra (ex.: venda + baixa de estoque + retorno).
-- ════════════════════════════════════════════════════════════════════
create table if not exists public.registros (
  colecao text not null check (colecao in ('clientes', 'pets', 'agendamentos', 'atendimentos', 'documentos', 'anexos', 'preventivos',
    'produtos', 'movimentos', 'vendas', 'caixas', 'pacotes', 'planos', 'assinaturas', 'transportes', 'metas', 'comissoes', 'fornecedores', 'compras', 'lancamentos', 'notas')),
  id text not null,
  dados jsonb not null,
  versao int not null default 1,
  excluido boolean not null default false,
  criado_em timestamptz not null default clock_timestamp(),
  atualizado_em timestamptz not null default clock_timestamp(),
  atualizado_por uuid,
  primary key (colecao, id)
);
-- bancos criados antes dos planos de saúde e do Taxi Dog aceitam as coleções novas
alter table public.registros drop constraint if exists registros_colecao_check;
alter table public.registros add constraint registros_colecao_check check (colecao in ('clientes', 'pets', 'agendamentos', 'atendimentos', 'documentos', 'anexos', 'preventivos',
  'produtos', 'movimentos', 'vendas', 'caixas', 'pacotes', 'planos', 'assinaturas', 'transportes', 'metas', 'comissoes', 'fornecedores', 'compras', 'lancamentos', 'notas'));
create index if not exists registros_sync_idx on public.registros (atualizado_em);
create index if not exists registros_notas_idx on public.registros ((dados ->> 'status')) where colecao = 'notas';
create sequence if not exists public.venda_numero_seq;

alter table public.registros enable row level security;
-- Leitura: usuários ativos; contas a pagar, metas e comissões só para quem tem o financeiro.
-- Não há política de gravação: só as funções abaixo gravam.
drop policy if exists registros_ler on public.registros;
create policy registros_ler on public.registros for select to authenticated
  using ((select public.meu_papel()) is not null and (colecao not in ('lancamentos', 'metas', 'comissoes') or (select public.pode('financeiro'))));

create or replace function public.valor_venda(v jsonb, so_tipo text default null) returns numeric
language sql immutable set search_path = public as $$
  select coalesce(sum(round((i ->> 'qtd')::numeric * (i ->> 'preco')::numeric, 2) - coalesce((i ->> 'desconto')::numeric, 0)), 0)
  from jsonb_array_elements(coalesce(v -> 'itens', '[]')) i
  where so_tipo is null or i ->> 'tipo' = so_tipo
$$;

-- Quitada = finalizada e com todo o valor marcado como recebido
create or replace function public.venda_quitada(v jsonb) returns boolean
language sql immutable set search_path = public as $$
  select v ->> 'status' = 'finalizada'
    and public.valor_venda(v) - coalesce((v ->> 'desconto')::numeric, 0) - 0.009 <= (
      select coalesce(sum((p ->> 'valor')::numeric), 0) from jsonb_array_elements(coalesce(v -> 'pagamentos', '[]')) p
      where (p ->> 'recebido')::boolean)
$$;

create or replace function public.criar_nota(v jsonb, p_tipo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  nid text := p_tipo || '-' || (v ->> 'id');
begin
  insert into public.registros (colecao, id, dados, atualizado_por)
  values ('notas', nid, jsonb_build_object('id', nid, 'tipo', p_tipo, 'vendaId', v ->> 'id', 'vendaNumero', v -> 'numero',
    'clienteId', v -> 'clienteId', 'clienteNome', v -> 'clienteNome', 'status', 'pendente', 'tentativas', 0, 'criadaEm', now()), auth.uid())
  on conflict (colecao, id) do nothing;
end $$;
revoke execute on function public.criar_nota(jsonb, text) from public, anon, authenticated;

create or replace function public.registros_antes_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.colecao = 'vendas' and tg_op = 'INSERT' and (new.dados ->> 'importada')::boolean and new.dados ->> 'numero' is not null then
    -- restaurada de backup: mantém o número e continua a sequência depois dele
    perform setval('public.venda_numero_seq', greatest((select last_value from public.venda_numero_seq), (new.dados ->> 'numero')::bigint));
  elsif new.colecao = 'vendas' and (tg_op = 'INSERT' or new.dados ->> 'numero' is null) then
    new.dados := jsonb_set(new.dados, '{numero}', coalesce(case when tg_op = 'UPDATE' then old.dados -> 'numero' end, to_jsonb(nextval('public.venda_numero_seq'))));
  end if;
  if tg_op = 'UPDATE' then
    new.versao := old.versao + 1;
    new.criado_em := old.criado_em;
  end if;
  new.atualizado_em := clock_timestamp();
  return new;
end $$;
drop trigger if exists registros_antes_gravar on public.registros;
create trigger registros_antes_gravar before insert or update on public.registros
  for each row execute function public.registros_antes_gravar();

-- Depois de gravar uma venda: nota automática quando quitada, cancelamento da nota quando cancelada
create or replace function public.vendas_depois_gravar() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  f jsonb;
  acao text;
  antes text := case when tg_op = 'UPDATE' then old.dados ->> 'status' end;
  agora text := new.dados ->> 'status';
begin
  if agora = 'finalizada' and public.venda_quitada(new.dados) and not coalesce((new.dados ->> 'importada')::boolean, false) then
    select dados #> '{gestao,fiscal}' into f from public.config where id = 1;
    if coalesce((f ->> 'ativo')::boolean, false) then
      if coalesce((f ->> 'autoProduto')::boolean, false) and public.valor_venda(new.dados, 'produto') > 0 then
        perform public.criar_nota(new.dados, 'nfce');
      end if;
      if coalesce((f ->> 'autoServico')::boolean, false) and public.valor_venda(new.dados, 'servico') > 0 then
        perform public.criar_nota(new.dados, 'nfse');
      end if;
    end if;
  end if;
  if agora = 'cancelada' and antes is distinct from 'cancelada' then
    update public.registros set dados = dados || jsonb_build_object('cancelarPedido', true, 'justificativa', 'Venda cancelada pela clinica: devolucao ao cliente')
    where colecao = 'notas' and dados ->> 'vendaId' = new.id and dados ->> 'status' <> 'cancelada';
  end if;
  acao := case
    when agora = 'finalizada' and antes is distinct from 'finalizada' and new.dados ->> 'assinaturaId' is null then 'finalizou a venda'
    when agora = 'cancelada' and antes is distinct from 'cancelada' then 'cancelou a venda'
    when tg_op = 'UPDATE' and new.excluido and not old.excluido then 'excluiu a comanda' end;
  if acao is not null then
    insert into public.atividades (usuario_id, usuario_nome, acao, paciente_nome)
    values (auth.uid(), (select nome from public.perfis where id = auth.uid()), acao || ' nº ' || (new.dados ->> 'numero'), new.dados ->> 'clienteNome');
  end if;
  return null;
end $$;
drop trigger if exists vendas_depois_gravar on public.registros;
create trigger vendas_depois_gravar after insert or update on public.registros
  for each row when (new.colecao = 'vendas') execute function public.vendas_depois_gravar();

-- Regras por nível de acesso e proteção de vendas fechadas
create or replace function public.validar_registro(p text, col text, antigo jsonb, novo jsonb, apagar boolean) returns void
language plpgsql stable set search_path = public as $$
begin
  if col = 'notas' then
    raise exception 'As notas fiscais são controladas pelo servidor' using errcode = '42501';
  end if;
  if p <> 'admin' then
    if col in ('lancamentos', 'metas') and not public.pode('financeiro') then raise exception 'Seu perfil não tem acesso ao financeiro' using errcode = '42501'; end if;
    if col = 'comissoes' then raise exception 'Só o administrador define comissões' using errcode = '42501'; end if;
    if col = 'planos' then raise exception 'Só o administrador altera os planos de saúde' using errcode = '42501'; end if;
    if col = 'atendimentos' and not public.pode('atender') and not (apagar and public.pode('excluir')) then
      raise exception 'Seu perfil não registra atendimento veterinário' using errcode = '42501';
    end if;
    if col = 'documentos' and not public.pode('atender') and not (apagar and public.pode('excluir')) and (novo ->> 'tipo' in ('receita', 'atestado') or antigo ->> 'tipo' in ('receita', 'atestado')) then
      raise exception 'Seu perfil não emite receita e atestado' using errcode = '42501';
    end if;
    if col in ('vendas', 'caixas', 'pacotes', 'assinaturas') and not public.pode('vender') then
      raise exception 'Seu perfil não permite alterar tickets e caixa' using errcode = '42501';
    end if;
    -- o serviço Taxi Dog é criado sozinho na primeira cobrança, por quem vende
    if col in ('produtos', 'compras', 'fornecedores') and not public.pode('estoque')
      and not (col = 'produtos' and antigo is null and novo ->> 'id' = 'taxi-dog' and public.pode('vender')) then
      raise exception 'Seu perfil não permite alterar produtos e estoque' using errcode = '42501';
    end if;
    if col = 'movimentos' and novo ->> 'tipo' <> 'uso_interno' and not public.pode('estoque')
      and not (novo ->> 'tipo' in ('venda', 'estorno') and public.pode('vender')) then
      raise exception 'Seu perfil só registra uso interno no estoque' using errcode = '42501';
    end if;
    if apagar and col in ('clientes', 'pets', 'atendimentos', 'documentos', 'produtos', 'fornecedores', 'compras', 'caixas', 'assinaturas') and not public.pode('excluir') then
      raise exception 'Seu perfil não exclui cadastros' using errcode = '42501';
    end if;
  end if;
  -- vale para todos: cliente é maior de idade
  if col = 'clientes' and not apagar and novo ->> 'nascimento' is distinct from antigo ->> 'nascimento'
    and novo ->> 'nascimento' > to_char((now() at time zone 'America/Araguaina')::date - interval '18 years', 'YYYY-MM-DD') then
    raise exception 'Cadastro bloqueado: o cliente é menor de idade' using errcode = '42501';
  end if;
  if col = 'movimentos' and antigo is not null then
    raise exception 'Movimentação de estoque não pode ser alterada: lance um ajuste' using errcode = '42501';
  end if;
  if col = 'vendas' and antigo ->> 'status' in ('finalizada', 'cancelada') then
    if apagar then raise exception 'Venda finalizada não pode ser excluída: use Cancelar venda' using errcode = '42501'; end if;
    if antigo ->> 'status' = 'cancelada' then raise exception 'Esta venda já foi cancelada' using errcode = '42501'; end if;
    if novo ->> 'status' = 'cancelada' then
      if not public.pode('cancelar') then raise exception 'Seu perfil não cancela tickets' using errcode = '42501'; end if;
    elsif novo ->> 'status' <> 'finalizada' or antigo -> 'itens' is distinct from novo -> 'itens'
      or coalesce((antigo ->> 'desconto')::numeric, 0) <> coalesce((novo ->> 'desconto')::numeric, 0) then
      raise exception 'Venda finalizada não pode ter os itens alterados' using errcode = '42501';
    end if;
  end if;
end $$;

-- Grava um lote de documentos numa única transação.
-- operacoes: [{colecao, id, dados, excluido, versao}] — versao = última versão do servidor que o aparelho conhecia (0 = novo)
-- Se alguém alterou o mesmo documento antes, nada é gravado e a função devolve os documentos atuais para o aplicativo mesclar.
create or replace function public.gravar_lote(operacoes jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p text := public.meu_papel();
  o jsonb;
  r public.registros;
  apagar boolean;
  conflitos jsonb := '[]';
  saida jsonb := '[]';
begin
  if p is null then raise exception 'Usuário sem acesso liberado' using errcode = '42501'; end if;
  -- trava sempre na mesma ordem, para dois lotes nunca ficarem esperando um pelo outro
  perform 1 from public.registros g join jsonb_array_elements(operacoes) x on g.colecao = x ->> 'colecao' and g.id = x ->> 'id'
    order by g.colecao, g.id for update of g;
  for o in select * from jsonb_array_elements(operacoes) loop
    select * into r from public.registros where colecao = o ->> 'colecao' and id = o ->> 'id';
    if found and r.versao <> coalesce((o ->> 'versao')::int, 0)
      and not (r.dados = o -> 'dados' and r.excluido = coalesce((o ->> 'excluido')::boolean, false)) then
      conflitos := conflitos || jsonb_build_object('colecao', r.colecao, 'id', r.id, 'versao', r.versao, 'dados', r.dados, 'excluido', r.excluido);
    end if;
  end loop;
  if jsonb_array_length(conflitos) > 0 then return jsonb_build_object('ok', false, 'conflitos', conflitos); end if;

  for o in select * from jsonb_array_elements(operacoes) loop
    apagar := coalesce((o ->> 'excluido')::boolean, false);
    if o -> 'dados' ->> 'id' is distinct from o ->> 'id' then raise exception 'Documento sem identificação'; end if;
    select * into r from public.registros where colecao = o ->> 'colecao' and id = o ->> 'id';
    if found then
      if not (r.dados = o -> 'dados' and r.excluido = apagar) then
        perform public.validar_registro(p, r.colecao, r.dados, o -> 'dados', apagar);
        update public.registros set dados = o -> 'dados', excluido = apagar, atualizado_por = auth.uid()
        where colecao = r.colecao and id = r.id returning * into r;
      end if;
    else
      perform public.validar_registro(p, o ->> 'colecao', null, o -> 'dados', apagar);
      insert into public.registros (colecao, id, dados, excluido, atualizado_por)
      values (o ->> 'colecao', o ->> 'id', o -> 'dados', apagar, auth.uid()) returning * into r;
    end if;
    saida := saida || jsonb_build_object('colecao', r.colecao, 'id', r.id, 'versao', r.versao, 'dados', r.dados, 'excluido', r.excluido);
  end loop;
  return jsonb_build_object('ok', true, 'registros', saida);
end $$;
revoke execute on function public.gravar_lote(jsonb) from public, anon;
grant execute on function public.gravar_lote(jsonb) to authenticated;

-- Pedir a emissão (ou nova tentativa) de uma nota pela tela
create or replace function public.pedir_nota(p_venda text, p_tipo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
  st text;
begin
  if not public.pode('vender') then raise exception 'Seu perfil não permite emitir notas' using errcode = '42501'; end if;
  if p_tipo not in ('nfce', 'nfse') then raise exception 'Tipo de nota inválido'; end if;
  if not coalesce((select (dados #>> '{gestao,fiscal,ativo}')::boolean from public.config where id = 1), false) then
    raise exception 'A emissão de notas está desligada em Configurações → Nota fiscal';
  end if;
  select dados into v from public.registros where colecao = 'vendas' and id = p_venda and not excluido;
  if v is null or v ->> 'status' <> 'finalizada' then raise exception 'Finalize a venda antes de emitir a nota'; end if;
  if public.valor_venda(v, case p_tipo when 'nfce' then 'produto' else 'servico' end) <= 0 then
    raise exception 'Esta venda não tem % para a nota', case p_tipo when 'nfce' then 'produtos' else 'serviços' end;
  end if;
  perform public.criar_nota(v, p_tipo);
  update public.registros set dados = dados || '{"status": "pendente"}' where colecao = 'notas' and id = p_tipo || '-' || p_venda and dados ->> 'status' = 'erro';
end $$;
revoke execute on function public.pedir_nota(text, text) from public, anon;
grant execute on function public.pedir_nota(text, text) to authenticated;

create or replace function public.pedir_cancelamento_nota(p_nota text, p_justificativa text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.pode('cancelar') then raise exception 'Seu perfil não cancela notas' using errcode = '42501'; end if;
  if length(trim(p_justificativa)) not between 15 and 255 then raise exception 'A justificativa precisa ter entre 15 e 255 caracteres'; end if;
  update public.registros set dados = (dados - 'erroCancelamento') || jsonb_build_object('cancelarPedido', true, 'justificativa', trim(p_justificativa))
  where colecao = 'notas' and id = p_nota and dados ->> 'status' <> 'cancelada';
end $$;
revoke execute on function public.pedir_cancelamento_nota(text, text) from public, anon;
grant execute on function public.pedir_cancelamento_nota(text, text) to authenticated;

-- Fila de notas: usada só pelo servidor (service_role). A reserva impede duas emissões ao mesmo tempo.
create or replace function public.reservar_notas(limite int default 10) returns setof public.registros
language sql security definer set search_path = public as $$
  update public.registros r set dados = r.dados || jsonb_build_object('reservadaEm', now(), 'tentativas', coalesce((r.dados ->> 'tentativas')::int, 0) + 1)
  where r.colecao = 'notas' and r.id in (
    select id from public.registros
    where colecao = 'notas' and (dados ->> 'status' in ('pendente', 'processando') or (dados ->> 'cancelarPedido')::boolean and dados ->> 'status' <> 'cancelada')
      and coalesce((dados ->> 'reservadaEm')::timestamptz, '-infinity') < now() - interval '2 minutes'
    order by criado_em limit limite for update skip locked)
  returning r.*
$$;
revoke execute on function public.reservar_notas(int) from public, anon, authenticated;
grant execute on function public.reservar_notas(int) to service_role;

-- Atualiza só os campos informados: um cancelamento pedido durante a emissão não se perde
create or replace function public.atualizar_nota(p_id text, p_campos jsonb) returns void
language sql security definer set search_path = public as $$
  update public.registros set dados = dados || p_campos where colecao = 'notas' and id = p_id
$$;
revoke execute on function public.atualizar_nota(text, jsonb) from public, anon, authenticated;
grant execute on function public.atualizar_nota(text, jsonb) to service_role;

do $$
begin
  begin alter publication supabase_realtime add table public.registros; exception when duplicate_object then null; end;
end $$;

-- ───────── Arquivos do prontuário (exames, raio-X, fotos)
insert into storage.buckets (id, name, public, file_size_limit) values ('anexos', 'anexos', false, 52428800) on conflict (id) do update set file_size_limit = excluded.file_size_limit;
drop policy if exists anexos_ler on storage.objects;
create policy anexos_ler on storage.objects for select to authenticated using (bucket_id = 'anexos' and public.usuario_ativo());
drop policy if exists anexos_enviar on storage.objects;
create policy anexos_enviar on storage.objects for insert to authenticated with check (bucket_id = 'anexos' and public.usuario_ativo());
drop policy if exists anexos_excluir on storage.objects;
create policy anexos_excluir on storage.objects for delete to authenticated using (bucket_id = 'anexos' and public.pode('excluir'));
