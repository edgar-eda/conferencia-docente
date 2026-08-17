import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Admin client with service_role key
    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json();
    const { action, email, password } = body;

    if (!email) {
      return new Response(JSON.stringify({ error: 'E-mail é obrigatório.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Fetch user from public.perfis
    const { data: perfil, error: perfilErr } = await adminClient
      .from('perfis')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (perfilErr) {
      return new Response(JSON.stringify({ error: 'Erro ao consultar perfil: ' + perfilErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Also check Supabase Auth
    const { data: { users } } = await adminClient.auth.admin.listUsers();
    const authUser = users?.find(u => u.email?.toLowerCase() === cleanEmail);

    if (!perfil || !authUser) {
      return new Response(JSON.stringify({
        status: 'nao_encontrado',
        error: 'E-mail não cadastrado no sistema. Solicite o cadastro ao administrador.'
      }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!perfil.ativo) {
      return new Response(JSON.stringify({
        status: 'inativo',
        error: 'Esta conta está inativa. Contate o administrador do sistema.'
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── ACTION: VERIFICAR ───────────────────────────────────────────────────
    if (action === 'verificar') {
      if (perfil.primeiro_acesso_concluido || perfil.primeiro_acesso_em) {
        return new Response(JSON.stringify({
          status: 'ja_concluido',
          message: 'Este usuário já concluiu o primeiro acesso. Entre com sua senha ou utilize Esqueci minha senha.',
          nome: perfil.nome,
          email: cleanEmail,
        }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({
        status: 'liberado',
        message: 'Primeiro acesso disponível.',
        nome: perfil.nome,
        email: cleanEmail,
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── ACTION: CONCLUIR ────────────────────────────────────────────────────
    if (action === 'concluir') {
      if (perfil.primeiro_acesso_concluido || perfil.primeiro_acesso_em) {
        return new Response(JSON.stringify({
          error: 'Este usuário já concluiu o primeiro acesso. Não é permitido criar senha por este canal.'
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!password || password.length < 8) {
        return new Response(JSON.stringify({
          error: 'A senha deve conter no mínimo 8 caracteres.'
        }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const userId = authUser.id;
      const nowIso = new Date().toISOString();

      // 1. Update password in Supabase Auth
      const { error: authErr } = await adminClient.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
      });

      if (authErr) {
        return new Response(JSON.stringify({ error: 'Erro ao definir senha no Auth: ' + authErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // 2. Update public.perfis (mark first access as concluded, register timestamps)
      const { error: perfisUpdErr } = await adminClient
        .from('perfis')
        .update({
          primeiro_acesso_concluido: true,
          primeiro_acesso_em: nowIso,
          ultimo_acesso: nowIso,
        })
        .eq('id', perfil.id);

      if (perfisUpdErr) {
        console.error('Erro ao atualizar perfis:', perfisUpdErr);
      }

      return new Response(JSON.stringify({
        success: true,
        message: 'Senha criada com sucesso!',
        perfil: perfil.perfil,
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Ação inválida.' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Erro interno no servidor' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
