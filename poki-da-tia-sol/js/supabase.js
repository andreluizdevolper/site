// =====================================================================
// CONEXÃO COM O SUPABASE
// Este é o ÚNICO arquivo que sabe o endereço do banco. Todos os outros
// arquivos importam "supabase" daqui.
//
// A chave "publishable" (antiga "anon") PODE ficar no navegador: ela só dá
// acesso ao que as políticas RLS (database/policies.sql) permitirem.
// NUNCA coloque aqui a chave "secret"/"service_role".
// =====================================================================
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/+esm';

export const SUPABASE_URL = 'https://ldvfjsajnhkxmpqkceva.supabase.co';
export const SUPABASE_CHAVE_PUBLICA = 'sb_publishable_yC8kXsf1Dzo8DC1qIm7AoA_ZhpT9MEL';

// A sessão do usuário (token) fica guardada pelo próprio Supabase no navegador
// e é renovada automaticamente.
export const supabase = createClient(SUPABASE_URL, SUPABASE_CHAVE_PUBLICA);
