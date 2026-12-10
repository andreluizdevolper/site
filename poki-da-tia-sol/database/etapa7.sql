-- =====================================================================
-- POKI DA TIA SOL — etapa7.sql  (relatórios)
-- Rode UMA vez no SQL Editor, depois do etapa6.sql.
-- =====================================================================

-- Relatório agregado para a professora. Faz as contas NO SERVIDOR, então o
-- navegador recebe só os totais (não baixa todas as partidas).
-- Só administradores conseguem executar. Partidas de contas de professor
-- (testes) não entram nos números. Os dias usam o fuso de Brasília.
-- Todos os filtros são opcionais (null = sem filtro).
create or replace function public.admin_relatorio(
  p_de timestamptz default null,     -- início do período (inclusive)
  p_ate timestamptz default null,    -- fim do período (exclusivo)
  p_turma uuid default null,
  p_jogo uuid default null,
  p_aluno uuid default null
)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  perform public.fechar_sessoes_abandonadas();

  return (
    with base as (
      select s.user_id, s.game_id, s.started_at,
             coalesce(s.duration_seconds, s.active_seconds) as seg,
             p.nome as aluno, p.nome_usuario, p.turma_id,
             coalesce(c.nome, 'Sem turma') as turma,
             g.nome as jogo, g.categoria
        from public.game_sessions s
        join public.profiles p on p.id = s.user_id
        join public.games g on g.id = s.game_id
        left join public.classes c on c.id = p.turma_id
       where not exists (select 1 from public.administradores a where a.user_id = s.user_id)
         and (p_de is null or s.started_at >= p_de)
         and (p_ate is null or s.started_at < p_ate)
         and (p_turma is null or p.turma_id = p_turma)
         and (p_jogo is null or s.game_id = p_jogo)
         and (p_aluno is null or s.user_id = p_aluno)
    )
    select json_build_object(
      'totais', (select json_build_object(
                   'partidas', count(*),
                   'tempo_segundos', coalesce(sum(seg), 0),
                   'alunos_ativos', count(distinct user_id),
                   'jogos_usados', count(distinct game_id)) from base),
      'por_aluno', coalesce((select json_agg(t order by t.tempo_segundos desc) from (
                   select user_id, aluno, nome_usuario, turma, count(*) as partidas, sum(seg) as tempo_segundos
                     from base group by user_id, aluno, nome_usuario, turma) t), '[]'::json),
      'por_jogo',  coalesce((select json_agg(t order by t.partidas desc, t.tempo_segundos desc) from (
                   select game_id, jogo, categoria, count(*) as partidas, sum(seg) as tempo_segundos,
                          count(distinct user_id) as alunos
                     from base group by game_id, jogo, categoria) t), '[]'::json),
      'por_turma', coalesce((select json_agg(t order by t.tempo_segundos desc) from (
                   select turma, count(*) as partidas, sum(seg) as tempo_segundos, count(distinct user_id) as alunos
                     from base group by turma) t), '[]'::json),
      'por_dia',   coalesce((select json_agg(t order by t.dia) from (
                   select ((started_at at time zone 'America/Sao_Paulo')::date) as dia,
                          count(*) as partidas, sum(seg) as tempo_segundos, count(distinct user_id) as alunos
                     from base group by 1) t), '[]'::json)
    )
  );
end;
$$;

revoke execute on function public.admin_relatorio(timestamptz, timestamptz, uuid, uuid, uuid) from public, anon;
grant execute on function public.admin_relatorio(timestamptz, timestamptz, uuid, uuid, uuid) to authenticated;
