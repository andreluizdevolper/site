-- =====================================================================
-- POKI DA TIA SOL — etapa8.sql  (endurecimento de segurança)
-- Rode UMA vez no SQL Editor, depois do etapa7.sql. Pode rodar de novo.
-- =====================================================================

-- 1. Turmas: só quem está logado enxerga os nomes (o cadastro público está fechado).
--    Se um dia reabrir o cadastro público, reverta: grant select on public.classes to anon;
--    e crie a policy "for select to anon, authenticated using (true)".
drop policy if exists classes_leitura on public.classes;
create policy classes_leitura on public.classes for select to authenticated using (true);
revoke select on public.classes from anon;

-- 2. Contas de professor não podem ser desativadas nem alteradas por estas funções
--    (evita a professora se trancar para fora sem querer).
create or replace function public.admin_definir_ativo(p_user_id uuid, p_ativo boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  if exists (select 1 from public.administradores a where a.user_id = p_user_id) then
    raise exception 'Operação não permitida para contas de professor';
  end if;
  update public.profiles set ativo = p_ativo where id = p_user_id;
  if not p_ativo then
    update public.game_sessions set status = 'expirada', ended_at = last_heartbeat_at, duration_seconds = active_seconds
     where user_id = p_user_id and status = 'ativa';
  end if;
end;
$$;

create or replace function public.admin_definir_turma(p_user_id uuid, p_turma_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  if exists (select 1 from public.administradores a where a.user_id = p_user_id) then
    raise exception 'Operação não permitida para contas de professor';
  end if;
  update public.profiles set turma_id = p_turma_id where id = p_user_id;
end;
$$;

-- 3. Iniciar partida: se o aluno clicar/recarregar várias vezes seguidas no mesmo jogo,
--    reaproveita a partida que acabou de abrir (evita lotar o histórico com partidas vazias).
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

  select s.id into v_id from public.game_sessions s
   where s.user_id = v_user and s.game_id = p_game_id and s.status = 'ativa'
     and s.started_at > clock_timestamp() - interval '10 seconds'
   order by s.started_at desc limit 1;
  if v_id is not null then return v_id; end if;

  update public.game_sessions
     set status = 'expirada', ended_at = last_heartbeat_at, duration_seconds = active_seconds
   where user_id = v_user and status = 'ativa';

  insert into public.game_sessions (user_id, game_id) values (v_user, p_game_id) returning id into v_id;
  return v_id;
end;
$$;

-- 4. Retenção de dados (LGPD): apagar partidas antigas.
--    p_confirmar = false -> só CONTA quantas seriam apagadas
--    p_confirmar = true  -> apaga de verdade (mínimo 30 dias)
create or replace function public.admin_apagar_partidas_antigas(p_dias integer, p_confirmar boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v bigint;
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  if p_dias is null or p_dias < 30 then raise exception 'Informe pelo menos 30 dias'; end if;
  perform public.fechar_sessoes_abandonadas();
  if p_confirmar then
    delete from public.game_sessions
     where started_at < now() - make_interval(days => p_dias) and status <> 'ativa';
    get diagnostics v = row_count;
  else
    select count(*) into v from public.game_sessions
     where started_at < now() - make_interval(days => p_dias) and status <> 'ativa';
  end if;
  return v;
end;
$$;

-- 5. Permissões das funções (só usuários logados)
revoke execute on function public.admin_definir_ativo(uuid, boolean) from public, anon;
revoke execute on function public.admin_definir_turma(uuid, uuid) from public, anon;
revoke execute on function public.iniciar_sessao_jogo(uuid) from public, anon;
revoke execute on function public.admin_apagar_partidas_antigas(integer, boolean) from public, anon;
grant execute on function public.admin_definir_ativo(uuid, boolean) to authenticated;
grant execute on function public.admin_definir_turma(uuid, uuid) to authenticated;
grant execute on function public.iniciar_sessao_jogo(uuid) to authenticated;
grant execute on function public.admin_apagar_partidas_antigas(integer, boolean) to authenticated;
