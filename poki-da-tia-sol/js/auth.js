// =====================================================================
// AUTENTICAÇÃO
//
// Como funciona o login:
//  1) O Supabase Auth guarda e-mail + senha (a senha vira um hash seguro; nós
//     nunca vemos nem guardamos a senha).
//  2) Aluno sem e-mail digita só o "usuário". Convertemos para um e-mail
//     interno (usuario@alunos.pokitiasol.app) que existe só para o Auth.
//  3) Depois do login, perguntamos ao SERVIDOR quem é a pessoa (função
//     meu_papel() no banco): 'admin' (professor) ou 'aluno'.
//
// IMPORTANTE: o redirecionamento por papel é só conveniência da interface.
// A proteção de verdade está nas políticas RLS: mesmo que um aluno abra
// admin/dashboard.html à força, o banco recusa os dados do professor.
// =====================================================================
import { supabase } from './supabase.js';

const DOMINIO_INTERNO = 'alunos.pokitiasol.app';

// true  = qualquer pessoa cria conta em cadastro.html
// false = só a professora cadastra alunos (admin/alunos.html). Depois de mudar para false,
//         desligue também "Allow new users to sign up" no Supabase (veja LEIA-ME-ETAPA6.md).
export const CADASTRO_ABERTO = false;

// Para onde cada tipo de usuário vai depois de entrar
export const AREAS = { aluno: 'jogos.html', admin: 'admin/dashboard.html' };

export function montarEmail(identificador) {
  const valor = identificador.trim().toLowerCase();
  return valor.includes('@') ? valor : `${valor}@${DOMINIO_INTERNO}`;
}

export function traduzirErro(erro) {
  const msg = (erro?.message || '').toLowerCase();
  if (msg.includes('conta_desativada')) return 'Esta conta está desativada. Fale com a professora.';
  if (msg.includes('invalid login')) return 'Usuário ou senha incorretos.';
  if (msg.includes('already registered')) return 'Esse usuário ou e-mail já está cadastrado.';
  if (msg.includes('database error')) return 'Esse nome de usuário já está em uso. Escolha outro.';
  if (msg.includes('password')) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (msg.includes('rate limit') || msg.includes('too many')) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  if (msg.includes('failed to fetch')) return 'Sem conexão com a internet.';
  return 'Não foi possível concluir. Tente novamente.';
}

// Busca no servidor: quem está logado, o perfil e o papel.
// getUser() confirma o token com o servidor (getSession só lê o que está no navegador).
export async function carregarContexto() {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const user = data.user;

  const [respPerfil, respPapel] = await Promise.all([
    supabase.from('profiles').select('nome, nome_usuario, ativo, turma_id').eq('id', user.id).maybeSingle(),
    supabase.rpc('meu_papel'),
  ]);
  return { user, perfil: respPerfil.data, papel: respPapel.data || 'aluno' };
}

export async function entrar(identificador, senha) {
  const { error } = await supabase.auth.signInWithPassword({
    email: montarEmail(identificador),
    password: senha,
  });
  if (error) throw error;

  const contexto = await carregarContexto();
  if (!contexto?.perfil || !contexto.perfil.ativo) {
    await supabase.auth.signOut();
    throw new Error('CONTA_DESATIVADA');
  }
  return contexto.papel;
}

// Os dados abaixo vão em "options.data" e são lidos pelo gatilho do banco
// (criar_perfil_ao_cadastrar) para criar a linha em "profiles".
// Papel de administrador NUNCA é definido por aqui.
export async function cadastrar({ nome, nomeUsuario, email, senha, turmaId, consentimento }) {
  const emailFinal = email && email.trim() ? email.trim().toLowerCase() : montarEmail(nomeUsuario);
  const { data, error } = await supabase.auth.signUp({
    email: emailFinal,
    password: senha,
    options: {
      data: {
        nome: nome.trim(),
        nome_usuario: nomeUsuario.trim().toLowerCase(),
        turma_id: turmaId || '',
        consentimento: Boolean(consentimento),
      },
    },
  });
  if (error) throw error;
  return data;
}

export async function sair() {
  await supabase.auth.signOut();
  location.replace(location.pathname.includes('/admin/') ? '../login.html' : 'login.html');
}

export async function recuperarSenha(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: new URL('redefinir-senha.html', location.href).href,
  });
  if (error) throw error;
}

// "Guarda" de página: chame no início de toda página restrita.
//   const contexto = await exigirAcesso(['aluno', 'admin']);
//   const contexto = await exigirAcesso(['admin'], '../');   // páginas dentro de /admin
// Se não estiver logado, ou não tiver o papel certo, redireciona e interrompe a página.
export async function exigirAcesso(papeisPermitidos, raiz = '') {
  const contexto = await carregarContexto();

  if (!contexto || !contexto.perfil?.ativo) {
    await supabase.auth.signOut();
    location.replace(raiz + 'login.html');
    return new Promise(() => {}); // nunca resolve: o resto da página não executa
  }
  if (!papeisPermitidos.includes(contexto.papel)) {
    location.replace(raiz + AREAS[contexto.papel]);
    return new Promise(() => {});
  }
  return contexto;
}
