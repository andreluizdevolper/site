-- =====================================================================
-- POKI DA TIA SOL — etapa6.sql  (gerenciamento de alunos)
-- Rode UMA vez no SQL Editor, depois do etapa5.sql.
-- =====================================================================

-- Lista de alunos para a professora, já com partidas e tempo total.
-- Roda no servidor, confere se quem chamou é administrador e NUNCA inclui
-- administradores na lista. Não devolve e-mail nem dados desnecessários.
create or replace function public.admin_listar_alunos()
returns table (
  id uuid, nome text, nome_usuario text, turma_id uuid, turma text, ativo boolean,
  consentimento_responsavel boolean, created_at timestamptz,
  partidas bigint, tempo_total_segundos bigint, ultima_partida timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.eh_admin() then raise exception 'Acesso negado'; end if;
  return query
    select p.id, p.nome, p.nome_usuario, p.turma_id, c.nome, p.ativo,
           p.consentimento_responsavel, p.created_at,
           count(s.id),
           coalesce(sum(coalesce(s.duration_seconds, s.active_seconds)), 0)::bigint,
           max(s.started_at)
      from public.profiles p
      left join public.classes c on c.id = p.turma_id
      left join public.game_sessions s on s.user_id = p.id
     where not exists (select 1 from public.administradores a where a.user_id = p.id)
     group by p.id, c.nome
     order by p.nome;
end;
$$;

revoke execute on function public.admin_listar_alunos() from public, anon;
grant execute on function public.admin_listar_alunos() to authenticated;
