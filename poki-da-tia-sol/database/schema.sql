-- =====================================================================
-- POKI DA TIA SOL — schema.sql
-- Rode este arquivo PRIMEIRO no Supabase (SQL Editor), depois policies.sql.
-- É seguro rodar de novo: usa "if not exists" / "create or replace".
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. TABELAS
-- ---------------------------------------------------------------------

-- Turmas (ex.: "6º A", "7º B")
create table if not exists public.classes (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique check (char_length(nome) between 1 and 40),
  created_at  timestamptz not null default now()
);

-- Perfil de cada aluno/professor. O id é o MESMO id do login (auth.users).
-- Atenção: aqui NÃO existe coluna "role". Quem é administrador fica na
-- tabela "administradores" (abaixo), que nenhum aluno consegue alterar.
create table if not exists public.profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  nome            text not null check (char_length(nome) between 2 and 80),
  nome_usuario    text not null check (nome_usuario ~ '^[a-z0-9_.]{3,20}$'),
  turma_id        uuid references public.classes(id) on delete set null,
  ativo           boolean not null default true,
  consentimento_responsavel boolean not null default false, -- LGPD: autorização do responsável
  consentimento_em          timestamptz,
  created_at      timestamptz not null default now()
);
create unique index if not exists profiles_nome_usuario_unico on public.profiles (lower(nome_usuario));
create index if not exists profiles_turma_idx on public.profiles (turma_id);

-- Quem é administrador/professor. Só é preenchida pelo SQL Editor (ou função segura).
create table if not exists public.administradores (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- Catálogo de jogos
create table if not exists public.games (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(nome) between 2 and 80),
  descricao   text not null default '' check (char_length(descricao) <= 300),
  categoria   text not null check (categoria in (
                'Tabuada','Adição e subtração','Multiplicação e divisão','Frações',
                'Equações','Geometria','Raciocínio lógico','Desafios matemáticos')),
  imagem      text,                       -- URL da capa
  caminho     text not null,              -- ex.: jogos/tabuada/index.html
  ativo       boolean not null default true,
  created_at  timestamptz not null default now()
);
create index if not exists games_categoria_idx on public.games (categoria) where ativo;

-- Partidas. TODOS os horários e a duração são calculados pelo SERVIDOR.
create table if not exists public.game_sessions (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  game_id            uuid not null references public.games(id) on delete cascade,
  started_at         timestamptz not null default clock_timestamp(),
  last_heartbeat_at  timestamptz not null default clock_timestamp(),
  ended_at           timestamptz,
  active_seconds     integer not null default 0 check (active_seconds >= 0),
  duration_seconds   integer check (duration_seconds >= 0),
  status             text not null default 'ativa' check (status in ('ativa','finalizada','expirada'))
);
create index if not exists sessions_user_idx    on public.game_sessions (user_id, started_at desc);
create index if not exists sessions_game_idx    on public.game_sessions (game_id, started_at desc);
create index if not exists sessions_started_idx on public.game_sessions (started_at desc);
create index if not exists sessions_ativas_idx  on public.game_sessions (last_heartbeat_at) where status = 'ativa';

-- ---------------------------------------------------------------------
-- 2. FUNÇÕES AUXILIARES DE PERMISSÃO
-- security definer = roda com permissão do dono, assim o aluno não precisa
-- ter acesso direto à tabela "administradores" para a política funcionar.
-- ---------------------------------------------------------------------
create or replace function public.eh_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administradores a where a.user_id = (select auth.uid()));
$$;

create or replace function public.conta_ativa()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.ativo);
$$;

-- Informa ao site se o usuário logado é "admin" ou "aluno" (o site usa para redirecionar).
-- Isso é só conveniência da interface: a segurança real está nas políticas RLS.
create or replace function public.meu_papel()
returns text language sql stable security definer set search_path = '' as $$
  select case when public.eh_admin() then 'admin' else 'aluno' end;
$$;

-- ---------------------------------------------------------------------
-- 3. CRIAÇÃO AUTOMÁTICA DO PERFIL AO CADASTRAR
-- O site envia nome, nome_usuario, turma_id e consentimento em "options.data"
-- do signUp. Este gatilho cria a linha em profiles. Ele NUNCA cria admin.
-- ---------------------------------------------------------------------
create or replace function public.criar_perfil_ao_cadastrar()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_turma uuid;
begin
  begin
    v_turma := nullif(new.raw_user_meta_data->>'turma_id','')::uuid;
  exception when others then
    v_turma := null;
  end;

  insert into public.profiles (id, nome, nome_usuario, turma_id, consentimento_responsavel, consentimento_em)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'nome'),''), 'Jogador'), 80),
    lower(coalesce(nullif(trim(new.raw_user_meta_data->>'nome_usuario'),''), 'user' || substr(new.id::text,1,8))),
    v_turma,
    coalesce((new.raw_user_meta_data->>'consentimento')::boolean, false),
    case when coalesce((new.raw_user_meta_data->>'consentimento')::boolean, false) then now() end
  );
  return new;
end;
$$;

drop trigger if exists ao_cadastrar_usuario on auth.users;
create trigger ao_cadastrar_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil_ao_cadastrar();

-- ---------------------------------------------------------------------
-- 4. CRONÔMETRO NO SERVIDOR (o coração do monitoramento)
--
-- Como funciona:
--  1) iniciar_sessao_jogo  -> cria a partida (horário = relógio do servidor)
--  2) batimento_sessao     -> o navegador chama a cada ~15s ENQUANTO o aluno
--                             está ativo. O servidor soma o tempo desde o
--                             último batimento, mas no MÁXIMO 30s por batimento.
--                             Se o aluno parar de enviar (inativo, aba escondida,
--                             sem internet), o tempo simplesmente não cresce.
--  3) encerrar_sessao_jogo -> fecha a partida e grava a duração.
--  4) fechar_sessoes_abandonadas -> se ficar 2 min sem batimento, a partida é
--                             encerrada como 'expirada' no horário do último
--                             batimento (recupera quedas de internet/aba fechada).
--
-- Usamos clock_timestamp() (hora real) e não now() (que é congelado dentro de
-- uma transação) para o cálculo ficar correto, inclusive nos testes.
-- ---------------------------------------------------------------------

create or replace function public.fechar_sessoes_abandonadas()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_qtd integer;
begin
  update public.game_sessions
     set status = 'expirada',
         ended_at = last_heartbeat_at,
         duration_seconds = active_seconds
   where status = 'ativa'
     and last_heartbeat_at < clock_timestamp() - interval '2 minutes';
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

create or replace function public.iniciar_sessao_jogo(p_game_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null then raise exception 'Não autenticado'; end if;
  if not public.conta_ativa() then raise exception 'Conta desativada'; end if;
  if not exists (select 1 from public.games g where g.id = p_game_id and g.ativo) then
    raise exception 'Jogo indisponível';
  end if;

  -- Um aluno só joga uma partida por vez: fecha as anteriores que ficaram abertas.
  update public.game_sessions
     set status = 'expirada', ended_at = last_heartbeat_at, duration_seconds = active_seconds
   where user_id = v_user and status = 'ativa';

  insert into public.game_sessions (user_id, game_id)
  values (v_user, p_game_id)
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.batimento_sessao(p_session_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  update public.game_sessions s
     set active_seconds = s.active_seconds
           + least(round(extract(epoch from (clock_timestamp() - s.last_heartbeat_at)))::int, 30),
         last_heartbeat_at = clock_timestamp()
   where s.id = p_session_id
     and s.user_id = (select auth.uid())
     and s.status = 'ativa'
  returning s.active_seconds into v_total;

  if not found then raise exception 'Sessão não está ativa'; end if;
  return v_total;
end;
$$;

create or replace function public.encerrar_sessao_jogo(p_session_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  update public.game_sessions s
     set active_seconds = s.active_seconds
           + least(round(extract(epoch from (clock_timestamp() - s.last_heartbeat_at)))::int, 30),
         last_heartbeat_at = clock_timestamp(),
         ended_at = clock_timestamp(),
         status = 'finalizada'
   where s.id = p_session_id
     and s.user_id = (select auth.uid())
     and s.status = 'ativa'
  returning s.active_seconds into v_total;

  if found then
    update public.game_sessions set duration_seconds = active_seconds where id = p_session_id;
    return v_total;
  end if;

  -- Já estava encerrada (ex.: expirada): só devolve a duração gravada.
  select duration_seconds into v_total from public.game_sessions
   where id = p_session_id and user_id = (select auth.uid());
  return coalesce(v_total, 0);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. FUNÇÕES ADMINISTRATIVAS (só funcionam para quem está em "administradores")
-- ---------------------------------------------------------------------
create or replace function public.admin_resumo()
returns json language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  perform public.fechar_sessoes_abandonadas();

  return json_build_object(
    'alunos_cadastrados', (select count(*) from public.profiles p
                            where not exists (select 1 from public.administradores a where a.user_id = p.id)),
    'jogos_disponiveis',  (select count(*) from public.games where ativo),
    'jogando_agora',      (select count(distinct user_id) from public.game_sessions where status = 'ativa'),
    'total_partidas',     (select count(*) from public.game_sessions),
    'tempo_total_segundos', (select coalesce(sum(coalesce(duration_seconds, active_seconds)),0) from public.game_sessions)
  );
end;
$$;

create or replace function public.admin_definir_ativo(p_user_id uuid, p_ativo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  update public.profiles set ativo = p_ativo where id = p_user_id;
  if not p_ativo then
    update public.game_sessions set status='expirada', ended_at=last_heartbeat_at, duration_seconds=active_seconds
     where user_id = p_user_id and status='ativa';
  end if;
end;
$$;

create or replace function public.admin_definir_turma(p_user_id uuid, p_turma_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  update public.profiles set turma_id = p_turma_id where id = p_user_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. VIEW DO HISTÓRICO (o painel do professor consulta esta view)
-- security_invoker = true: a view respeita o RLS de quem consulta.
-- Ou seja: aluno só enxerga as próprias linhas; professor enxerga todas.
-- ---------------------------------------------------------------------
create or replace view public.vw_historico with (security_invoker = true) as
select
  s.id,
  s.user_id,
  p.nome            as aluno,
  p.nome_usuario,
  c.nome            as turma,
  p.turma_id,
  s.game_id,
  g.nome            as jogo,
  g.categoria,
  s.started_at,
  s.ended_at,
  coalesce(s.duration_seconds, s.active_seconds) as duracao_segundos,
  s.status
from public.game_sessions s
join public.profiles p on p.id = s.user_id
join public.games g    on g.id = s.game_id
left join public.classes c on c.id = p.turma_id;

-- ---------------------------------------------------------------------
-- 7. (OPCIONAL, recomendado) Limpeza automática a cada minuto com pg_cron.
-- Ative a extensão em: Database > Extensions > pg_cron. Depois descomente:
--
-- select cron.schedule('fechar-sessoes-abandonadas', '* * * * *',
--   $$ select public.fechar_sessoes_abandonadas(); $$);
--
-- Mesmo sem o cron, o sistema se recupera: a função também roda quando o
-- aluno inicia outra partida e quando o professor abre o dashboard.
-- ---------------------------------------------------------------------
