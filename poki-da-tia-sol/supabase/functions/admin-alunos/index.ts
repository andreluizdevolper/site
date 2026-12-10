// =====================================================================
// EDGE FUNCTION "admin-alunos"  (roda no servidor do Supabase, não no navegador)
//
// Por que existe: criar contas, trocar senhas e excluir usuários exige a chave
// SERVICE ROLE, que NUNCA pode ficar no site. Ela fica só aqui, no servidor.
//
// Segurança: antes de qualquer ação, a função confere se QUEM CHAMOU é
// administrador (rpc eh_admin com o token de quem chamou). Aluno ou visitante
// recebe "Acesso negado". Nada vindo do navegador define permissões.
// Ações: criar | redefinir_senha | excluir
//
// CORS (opcional, recomendado após publicar): em Edge Functions → Secrets, crie
// SITE_ORIGINS com o endereço do site, ex.: https://poki-da-tia-sol.vercel.app
// (vários separados por vírgula). Sem esse segredo, qualquer origem é aceita
// (a proteção continua sendo o token de administrador).
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2.58.0';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USUARIO = /^[a-z0-9_.]{3,20}$/;
const DOMINIO_INTERNO = 'alunos.pokitiasol.app';
const ORIGENS = (Deno.env.get('SITE_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);

Deno.serve(async (req) => {
  const origem = req.headers.get('Origin') ?? '';
  const cors = {
    'Access-Control-Allow-Origin': ORIGENS.length === 0 ? '*' : (ORIGENS.includes(origem) ? origem : ORIGENS[0]),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
  const responder = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return responder({ erro: 'Método não permitido' }, 405);

  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const chavePublica = req.headers.get('apikey') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
    const chaveServico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // 1) Quem chamou é administrador? (usa o token de quem chamou)
    const quemChamou = createClient(url, chavePublica, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: eAdmin, error: erroAdmin } = await quemChamou.rpc('eh_admin');
    if (erroAdmin || eAdmin !== true) return responder({ erro: 'Acesso negado' }, 403);
    const { data: usuarioChamou } = await quemChamou.auth.getUser();

    // 2) Só depois de confirmar usamos a chave de serviço (poder total).
    const texto = await req.text();
    if (texto.length > 5000) return responder({ erro: 'Pedido grande demais.' }, 413);
    let corpo: Record<string, unknown>;
    try { corpo = JSON.parse(texto); } catch (_) { return responder({ erro: 'Pedido inválido.' }, 400); }
    if (typeof corpo !== 'object' || corpo === null) return responder({ erro: 'Pedido inválido.' }, 400);

    const servico = createClient(url, chaveServico, { auth: { persistSession: false } });
    const ehAdministrador = async (id: string) => {
      const { data } = await servico.from('administradores').select('user_id').eq('user_id', id).maybeSingle();
      return Boolean(data);
    };

    if (corpo.acao === 'criar') {
      const nome = String(corpo.nome ?? '').trim();
      const usuario = String(corpo.nome_usuario ?? '').trim().toLowerCase();
      const senha = String(corpo.senha ?? '');
      const turma = corpo.turma_id ? String(corpo.turma_id) : '';
      if (nome.length < 2 || nome.length > 80) return responder({ erro: 'Nome inválido (2 a 80 letras).' }, 400);
      if (!USUARIO.test(usuario)) return responder({ erro: 'Usuário inválido (3 a 20: letras minúsculas, números, ponto ou _).' }, 400);
      if (senha.length < 8 || senha.length > 72) return responder({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
      if (turma && !UUID.test(turma)) return responder({ erro: 'Turma inválida.' }, 400);
      if (corpo.consentimento !== true) return responder({ erro: 'É preciso confirmar a autorização do responsável.' }, 400);

      const { data, error } = await servico.auth.admin.createUser({
        email: `${usuario}@${DOMINIO_INTERNO}`,
        password: senha,
        email_confirm: true,
        user_metadata: { nome, nome_usuario: usuario, turma_id: turma, consentimento: true },
      });
      if (error) {
        const msg = error.message.toLowerCase();
        const jaExiste = msg.includes('already') || msg.includes('database error') || msg.includes('registered');
        return responder({ erro: jaExiste ? 'Esse nome de usuário já está em uso.' : 'Não foi possível criar a conta.' }, 400);
      }
      return responder({ ok: true, id: data.user?.id });
    }

    if (corpo.acao === 'redefinir_senha' || corpo.acao === 'excluir') {
      const id = String(corpo.user_id ?? '');
      if (!UUID.test(id)) return responder({ erro: 'Aluno inválido.' }, 400);
      if (id === usuarioChamou.user?.id || (await ehAdministrador(id))) {
        return responder({ erro: 'Esta ação não é permitida para contas de professor.' }, 403);
      }
      if (corpo.acao === 'redefinir_senha') {
        const senha = String(corpo.senha ?? '');
        if (senha.length < 8 || senha.length > 72) return responder({ erro: 'A senha precisa ter de 8 a 72 caracteres.' }, 400);
        const { error } = await servico.auth.admin.updateUserById(id, { password: senha });
        if (error) return responder({ erro: 'Não foi possível trocar a senha.' }, 400);
        return responder({ ok: true });
      }
      // excluir: apaga o login; o perfil e TODO o histórico do aluno somem em cascata (LGPD)
      const { error } = await servico.auth.admin.deleteUser(id);
      if (error) return responder({ erro: 'Não foi possível excluir o aluno.' }, 400);
      return responder({ ok: true });
    }

    return responder({ erro: 'Ação desconhecida.' }, 400);
  } catch (_e) {
    return responder({ erro: 'Erro interno.' }, 500);
  }
});
