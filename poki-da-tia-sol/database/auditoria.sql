-- =====================================================================
-- AUDITORIA DE SEGURANÇA — rode cada consulta separadamente e compare com o "ESPERADO".
-- (Somente leitura: não altera nada.)
-- =====================================================================

-- 1. RLS ligado em todas as tabelas?
-- ESPERADO: rowsecurity = true em TODAS as linhas.
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename;

-- 2. O visitante (anon, sem login) NÃO pode ter acesso a nenhuma tabela.
-- ESPERADO: 0 linhas.
select table_name, privilege_type from information_schema.role_table_grants
 where grantee = 'anon' and table_schema = 'public';

-- 3. O que o aluno logado (authenticated) pode fazer nas tabelas.
-- ESPERADO: classes (SELECT, INSERT, UPDATE, DELETE), games (SELECT, INSERT, UPDATE, DELETE),
--           game_sessions (SELECT), profiles (SELECT), vw_historico (SELECT). NADA em administradores.
-- (INSERT/UPDATE/DELETE em classes e games são filtrados pelo RLS: só professora.)
select table_name, privilege_type from information_schema.role_table_grants
 where grantee = 'authenticated' and table_schema = 'public' order by 1, 2;

-- 4. Colunas que o aluno pode alterar em profiles.
-- ESPERADO: só "nome".
select column_name, privilege_type from information_schema.role_column_grants
 where grantee = 'authenticated' and table_schema = 'public' and table_name = 'profiles' and privilege_type = 'UPDATE';

-- 5. Funções: quem pode executar.
-- ESPERADO: anon = false em TODAS. authenticated = true nas funções usadas pelo site;
--           false em fechar_sessoes_abandonadas e criar_perfil_ao_cadastrar.
select p.proname as funcao, pg_get_function_identity_arguments(p.oid) as argumentos,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated
  from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1;

-- 6. Políticas RLS existentes (confira se faz sentido).
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname = 'public' order by tablename, policyname;

-- 7. Quem é administrador?
-- ESPERADO: só a(s) conta(s) de professor.
select a.user_id, u.email, a.created_at from public.administradores a join auth.users u on u.id = a.user_id;

-- 8. Alunos sem autorização do responsável registrada (revise).
select nome, nome_usuario, created_at from public.profiles
 where not consentimento_responsavel and id not in (select user_id from public.administradores);
