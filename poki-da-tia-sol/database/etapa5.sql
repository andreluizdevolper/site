-- =====================================================================
-- POKI DA TIA SOL — etapa5.sql  (cronômetro: ajustes no servidor)
-- Rode UMA vez no SQL Editor depois do etapa4.sql.
-- =====================================================================

-- 1. retomar_sessao: chamada quando o aluno volta para a janela do jogo.
--    NÃO soma tempo: só "zera o relógio" do último batimento, para que o
--    período em que o aluno ficou longe da tela não seja contado.
--    Se a partida já tiver expirado (ficou mais de 2 min sem batimento),
--    devolve erro e o site abre uma partida nova.
create or replace function public.retomar_sessao(p_session_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.fechar_sessoes_abandonadas();
  update public.game_sessions
     set last_heartbeat_at = clock_timestamp()
   where id = p_session_id and user_id = (select auth.uid()) and status = 'ativa';
  if not found then raise exception 'Sessão não está ativa'; end if;
end;
$$;

-- 2. encerrar_sessao_jogo ganha um segundo parâmetro:
--    p_contar_intervalo = true  -> soma o tempo desde o último batimento (máx. 30 s)
--    p_contar_intervalo = false -> não soma (o aluno estava pausado/ausente)
drop function if exists public.encerrar_sessao_jogo(uuid);
create or replace function public.encerrar_sessao_jogo(p_session_id uuid, p_contar_intervalo boolean default true)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_total integer;
begin
  update public.game_sessions s
     set active_seconds = s.active_seconds + case when p_contar_intervalo
           then least(round(extract(epoch from (clock_timestamp() - s.last_heartbeat_at)))::int, 30) else 0 end,
         last_heartbeat_at = clock_timestamp(),
         ended_at = clock_timestamp(),
         status = 'finalizada'
   where s.id = p_session_id and s.user_id = (select auth.uid()) and s.status = 'ativa'
  returning s.active_seconds into v_total;

  if found then
    update public.game_sessions set duration_seconds = active_seconds where id = p_session_id;
    return v_total;
  end if;

  select duration_seconds into v_total from public.game_sessions
   where id = p_session_id and user_id = (select auth.uid());
  return coalesce(v_total, 0);
end;
$$;

-- 3. Permissões: só usuários logados chamam estas funções
revoke execute on function public.retomar_sessao(uuid) from public, anon;
revoke execute on function public.encerrar_sessao_jogo(uuid, boolean) from public, anon;
grant execute on function public.retomar_sessao(uuid) to authenticated;
grant execute on function public.encerrar_sessao_jogo(uuid, boolean) to authenticated;
