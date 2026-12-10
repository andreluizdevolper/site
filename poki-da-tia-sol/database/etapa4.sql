-- =====================================================================
-- POKI DA TIA SOL — etapa4.sql
-- Rode UMA vez no SQL Editor (é seguro rodar de novo).
-- =====================================================================

-- 1. Marcar jogos em destaque
alter table public.games add column if not exists destaque boolean not null default false;

-- 2. Validação no servidor do endereço do jogo e da capa.
--    caminho: arquivo dentro de jogos/  OU  endereço https://
--    imagem:  vazio, arquivo dentro de img/  OU  endereço https://
alter table public.games drop constraint if exists games_caminho_valido;
alter table public.games add constraint games_caminho_valido
  check (caminho ~ '^(jogos/[A-Za-z0-9_./-]+|https://[^ ]+)$' and caminho !~ '\.\.');

alter table public.games drop constraint if exists games_imagem_valida;
alter table public.games add constraint games_imagem_valida
  check (imagem is null or imagem = '' or (imagem ~ '^(img/[A-Za-z0-9_./-]+|https://[^ ]+)$' and imagem !~ '\.\.'));

-- 3. Proteger o histórico: antes, apagar um jogo apagava (em cascata) todas as partidas.
--    Agora o banco RECUSA apagar jogo que já tem partidas. Nesse caso, use "desativar".
alter table public.game_sessions drop constraint if exists game_sessions_game_id_fkey;
alter table public.game_sessions add constraint game_sessions_game_id_fkey
  foreign key (game_id) references public.games(id) on delete restrict;

-- 4. Jogos mais populares (contagem de partidas de TODOS os alunos).
--    Aluno não pode ler partidas dos outros, então a contagem sai por esta função,
--    que devolve só o id do jogo e o total (nenhum dado de aluno).
create or replace function public.jogos_populares(p_limite integer default 8)
returns table (game_id uuid, partidas bigint)
language sql stable security definer set search_path = '' as $$
  select s.game_id, count(*)::bigint
    from public.game_sessions s
    join public.games g on g.id = s.game_id
   where g.ativo and public.conta_ativa()
   group by s.game_id
   order by count(*) desc
   limit least(greatest(p_limite, 1), 20);
$$;
revoke execute on function public.jogos_populares(integer) from public, anon;
grant execute on function public.jogos_populares(integer) to authenticated;
