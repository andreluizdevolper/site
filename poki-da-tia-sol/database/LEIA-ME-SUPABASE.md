# Poki da Tia Sol — Etapa 2: configurar o Supabase

Tempo estimado: 20 a 30 minutos. Faça na ordem.

## 1. Criar o projeto

1. Acesse https://supabase.com e clique em **Start your project** (entre com GitHub ou e-mail).
2. Clique em **New project**.
3. Escolha sua organização, depois preencha:
   - **Name:** `poki-da-tia-sol`
   - **Database Password:** clique em *Generate a password* e **guarde num lugar seguro** (é a senha do banco, não vai no site).
   - **Region:** `South America (São Paulo)`.
   - Plano **Free**.
4. Clique em **Create new project** e espere 1 a 2 minutos.

## 2. Criar tabelas, funções e políticas

1. No menu lateral esquerdo, clique em **SQL Editor** → **New query**.
2. Abra o arquivo `schema.sql`, copie **tudo**, cole no editor e clique em **Run**. Deve aparecer *Success. No rows returned*.
3. Clique em **New query** de novo, cole o conteúdo de `policies.sql` e clique em **Run**.
4. Confira em **Table Editor**: devem existir `classes`, `profiles`, `administradores`, `games`, `game_sessions`. Em cada uma, o cadeado/etiqueta deve indicar **RLS enabled**.

## 3. Ajustes de autenticação

Em **Authentication** (menu lateral):

1. **Sign In / Providers → Email:** mantenha *Enable Email provider* ligado.
   - **Confirm email:** DESLIGUE. Motivo: alunos sem e-mail entram com um e-mail interno gerado a partir do nome de usuário (ex.: `joao.silva@alunos.pokitiasol.app`), que não recebe mensagens.
   - **Minimum password length:** 8.
2. **URL Configuration:** por enquanto deixe o *Site URL* como `http://localhost:5500`. Depois da publicação, troque pelo endereço da Vercel/Netlify.
3. Sobre cadastro aberto: com o cadastro aberto, qualquer pessoa que souber o endereço cria conta. Para um público de menores, o ideal (Etapa 6) é o **professor cadastrar os alunos**. Quando chegarmos lá, desligue *Allow new users to sign up* e o cadastro passa a ser feito por uma função segura no servidor.

> Atenção: como o aluno sem e-mail real não recebe mensagens, "esqueci minha senha" só funciona para quem usar e-mail real. Para os demais, o professor redefine a senha pelo painel (Etapa 6).

## 4. Pegar as chaves do projeto

1. **Project Settings (engrenagem) → API Keys** (ou *API*).
2. Copie a **Project URL** (`https://xxxx.supabase.co`) e a chave **anon / publishable**.
3. Essas duas vão no arquivo `js/supabase.js` (Etapa 3). Elas **podem** ficar no navegador, porque a proteção é o RLS.
4. **NUNCA** coloque a chave `service_role` / `secret` em nenhum arquivo do site, nem em repositório público.

## 5. Criar o primeiro administrador (professor)

1. **Authentication → Users → Add user → Create new user.**
   - E-mail: o seu e-mail real. Senha forte. Marque **Auto Confirm User**.
2. Copie o **UID** do usuário criado (coluna *User UID*).
3. No **SQL Editor**, rode (trocando o UID):

```sql
insert into public.administradores (user_id) values ('COLE-O-UID-AQUI');

-- opcional: ajuste o nome que aparece no perfil do professor
update public.profiles set nome = 'Tia Sol', nome_usuario = 'tiasol' where id = 'COLE-O-UID-AQUI';
```

Só dá para criar administradores por aqui (SQL Editor, com a sua conta de dono do projeto). Nenhum aluno consegue, nem alterando o site.

## 6. Criar uma turma, um jogo e um aluno de teste

```sql
insert into public.classes (nome) values ('6º A');

insert into public.games (nome, descricao, categoria, caminho)
values ('Jogo de Teste', 'Só para testar o cronômetro', 'Tabuada', 'jogos/teste/index.html');
```

Aluno de teste: **Authentication → Users → Add user** com e-mail `teste.aluno@alunos.pokitiasol.app`, uma senha e **Auto Confirm User**. Copie o UID dele (chamaremos de `ID_ALUNO`). O perfil é criado automaticamente pelo gatilho.

## 7. Testes do banco (rode no SQL Editor)

Esses testes usam dados reais do SEU banco. Trocar `ID_ALUNO` pelo UID do aluno de teste.

### Teste A — o cronômetro soma tempo corretamente (~10 segundos)

```sql
do $$
declare
  v_aluno  uuid := 'ID_ALUNO';
  v_sessao uuid;
begin
  perform set_config('request.jwt.claims',
          json_build_object('sub', v_aluno, 'role', 'authenticated')::text, true);
  v_sessao := public.iniciar_sessao_jogo((select id from public.games where nome = 'Jogo de Teste'));
  perform pg_sleep(5);
  perform public.batimento_sessao(v_sessao);
  perform pg_sleep(5);
  perform public.encerrar_sessao_jogo(v_sessao);
end $$;

select status, started_at, ended_at, active_seconds, duration_seconds
from public.game_sessions order by started_at desc limit 1;
```

**Esperado:** `status = finalizada` e `duration_seconds` entre 9 e 11, com `started_at` e `ended_at` preenchidos.

### Teste B — recuperação de partida abandonada (queda de internet)

```sql
do $$
declare v_aluno uuid := 'ID_ALUNO'; v_sessao uuid;
begin
  perform set_config('request.jwt.claims',
          json_build_object('sub', v_aluno, 'role', 'authenticated')::text, true);
  v_sessao := public.iniciar_sessao_jogo((select id from public.games where nome = 'Jogo de Teste'));
  -- simula "o aluno sumiu há 5 minutos"
  update public.game_sessions
     set last_heartbeat_at = clock_timestamp() - interval '5 minutes' where id = v_sessao;
  perform public.fechar_sessoes_abandonadas();
end $$;

select status, ended_at, last_heartbeat_at, duration_seconds
from public.game_sessions order by started_at desc limit 1;
```

**Esperado:** `status = expirada`, `ended_at` igual ao `last_heartbeat_at` (o tempo parado não é contado).

### Teste C — o aluno NÃO consegue burlar o sistema

Se tudo estiver certo, este bloco termina **sem erro** (a mensagem "Success" aparece). Qualquer mensagem `FALHA:` indica uma brecha.

```sql
do $$
declare v_aluno uuid := 'ID_ALUNO'; v_n int;
begin
  perform set_config('request.jwt.claims',
          json_build_object('sub', v_aluno, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. virar administrador
  begin
    insert into public.administradores (user_id) values (v_aluno);
    raise exception 'FALHA: aluno conseguiu virar administrador';
  exception when insufficient_privilege then null; end;

  -- 2. forjar uma partida com tempo falso
  begin
    insert into public.game_sessions (user_id, game_id, active_seconds)
    select v_aluno, id, 99999 from public.games limit 1;
    raise exception 'FALHA: aluno conseguiu inserir partida direto';
  exception when insufficient_privilege then null; end;

  -- 3. alterar a duração de uma partida existente
  begin
    update public.game_sessions set duration_seconds = 99999;
    get diagnostics v_n = row_count;
    if v_n > 0 then raise exception 'FALHA: aluno alterou partidas'; end if;
  exception when insufficient_privilege then null; end;

  -- 4. ver dados de outros usuários
  select count(*) into v_n from public.profiles where id <> v_aluno;
  if v_n > 0 then raise exception 'FALHA: aluno enxerga outros perfis'; end if;

  -- 5. usar função administrativa
  begin
    perform public.admin_resumo();
    raise exception 'FALHA: aluno executou função de admin';
  exception when raise_exception then
    if sqlerrm like 'FALHA%' then raise; end if;
  end;

  -- 6. desativar/ativar a própria conta ou mudar a turma
  update public.profiles set ativo = true, turma_id = null where id = v_aluno;
  -- (deve dar erro de permissão de coluna; se chegou aqui sem erro, é falha)
  raise exception 'FALHA: aluno alterou colunas protegidas do perfil';
exception when insufficient_privilege then
  null; -- era o erro esperado no passo 6
end $$;
```

### Teste D — o painel do professor enxerga tudo

```sql
do $$
declare v_admin uuid := 'ID_ADMIN'; v_json json;
begin
  perform set_config('request.jwt.claims',
          json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  v_json := public.admin_resumo();
  if (v_json->>'total_partidas')::int < 1 then raise exception 'FALHA: resumo não enxerga partidas'; end if;
end $$;

select * from public.vw_historico order by started_at desc limit 10;
```

(Troque `ID_ADMIN` pelo UID do professor. A última consulta roda como dono do projeto e mostra o histórico que o painel exibirá.)

## 8. Retenção e LGPD (decisões para você tomar)

- O banco guarda só: nome, nome de usuário, turma e histórico de partidas. Nada de endereço, telefone, CPF ou foto.
- A coluna `consentimento_responsavel` registra a autorização dos responsáveis. Recolha essa autorização por escrito (bilhete/termo da escola) antes de cadastrar cada aluno.
- Sugestão de regra de retenção: apagar as partidas e contas ao fim do ano letivo. Para apagar um aluno inteiro: **Authentication → Users → Delete** (o perfil e o histórico dele são apagados em cascata).
- Isto reduz riscos, mas não garante segurança absoluta. Vale validar a política de privacidade com a direção da escola.

## 9. Próximo passo

Depois que os Testes A, B, C e D passarem, avançamos para a **Etapa 3** (`supabase.js`, login, cadastro). Se algum teste falhar, me mande a mensagem de erro exata.
