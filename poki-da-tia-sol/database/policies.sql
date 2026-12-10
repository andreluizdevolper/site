-- =====================================================================
-- POKI DA TIA SOL — policies.sql
-- Rode DEPOIS do schema.sql.
--
-- Ideia central: "negar tudo e liberar só o necessário".
--  1) RLS ligado em todas as tabelas.
--  2) Tiramos todas as permissões padrão de anon/authenticated.
--  3) Damos de volta apenas o mínimo (SELECT em algumas tabelas).
--  4) Ninguém altera game_sessions direto: só pelas funções (RPC) do schema.sql,
--     que calculam tudo com o relógio do servidor.
-- =====================================================================

alter table public.classes         enable row level security;
alter table public.profiles        enable row level security;
alter table public.administradores enable row level security;
alter table public.games           enable row level security;
alter table public.game_sessions   enable row level security;

-- Remove permissões padrão do Supabase e libera só o que for necessário
revoke all on public.classes, public.profiles, public.administradores,
              public.games, public.game_sessions, public.vw_historico
  from anon, authenticated;

grant select on public.classes to anon, authenticated;       -- tela de cadastro lista turmas
grant select on public.profiles, public.games, public.game_sessions, public.vw_historico to authenticated;
grant update (nome) on public.profiles to authenticated;     -- aluno só pode mudar o próprio nome
grant insert, update, delete on public.classes, public.games to authenticated; -- filtrado por RLS: só admin

-- As funções (RPC) precisam ser chamadas só por usuários logados
revoke execute on all functions in schema public from public, anon;
grant execute on function public.eh_admin(), public.conta_ativa(), public.meu_papel(),
  public.iniciar_sessao_jogo(uuid), public.batimento_sessao(uuid), public.encerrar_sessao_jogo(uuid),
  public.admin_resumo(), public.admin_definir_ativo(uuid, boolean), public.admin_definir_turma(uuid, uuid)
  to authenticated;
-- Estas duas NÃO devem ser chamadas pelo navegador (só por outras funções / pelo cron):
revoke execute on function public.fechar_sessoes_abandonadas() from public, anon, authenticated;
revoke execute on function public.criar_perfil_ao_cadastrar() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- classes: todos leem; só o professor cria/edita/apaga
-- ---------------------------------------------------------------------
drop policy if exists classes_leitura on public.classes;
create policy classes_leitura on public.classes for select to anon, authenticated using (true);

drop policy if exists classes_admin_escrita on public.classes;
create policy classes_admin_escrita on public.classes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------------------------------------------------------------------
-- profiles: aluno vê só o próprio; professor vê todos.
-- Aluno pode atualizar só a coluna "nome" (grant acima) da própria linha.
-- Não há policy de INSERT/DELETE: perfis nascem pelo gatilho do cadastro.
-- ---------------------------------------------------------------------
drop policy if exists profiles_leitura on public.profiles;
create policy profiles_leitura on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.eh_admin());

drop policy if exists profiles_atualiza_proprio on public.profiles;
create policy profiles_atualiza_proprio on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- administradores: SEM nenhuma policy para usuários => ninguém lê nem altera pelo site.
-- Só quem usa o SQL Editor (dono do projeto) consegue inserir um administrador.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- games: aluno vê só jogos ativos (e com conta ativa); professor vê e gerencia todos
-- ---------------------------------------------------------------------
drop policy if exists games_leitura on public.games;
create policy games_leitura on public.games for select to authenticated
  using ((ativo and public.conta_ativa()) or public.eh_admin());

drop policy if exists games_admin_escrita on public.games;
create policy games_admin_escrita on public.games for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

-- ---------------------------------------------------------------------
-- game_sessions: só LEITURA. Aluno vê as próprias; professor vê todas.
-- Sem policy de INSERT/UPDATE/DELETE: o navegador não consegue forjar partidas
-- nem alterar durações. Tudo passa pelas funções do servidor.
-- ---------------------------------------------------------------------
drop policy if exists sessions_leitura on public.game_sessions;
create policy sessions_leitura on public.game_sessions for select to authenticated
  using (user_id = (select auth.uid()) or public.eh_admin());
