-- =====================================================================
-- ping.sql — "bater na porta" do banco para ele não ser pausado por inatividade
-- (plano gratuito do Supabase). Rode UMA vez no SQL Editor.
--
-- A função só lê 1 linha de games e devolve a hora do servidor. Não devolve nenhum
-- dado de aluno nem de jogo. É a ÚNICA função que o visitante (anon) pode chamar;
-- na auditoria (consulta 5) agora é esperado anon = true só para "ping".
-- =====================================================================
create or replace function public.ping()
returns timestamptz language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.games limit 1;
  return now();
end;
$$;

revoke execute on function public.ping() from public;
grant execute on function public.ping() to anon, authenticated;
