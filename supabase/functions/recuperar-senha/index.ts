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

    // Buscar perfil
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

    // Verificar auth.users
    const { data: { users } } = await adminClient.auth.admin.listUsers();
    const authUser = users?.find(u => u.email?.toLowerCase() === cleanEmail);

    if (!perfil || !authUser) {
      return new Response(JSON.stringify({
        status: 'nao_encontrado',
        error: 'E-mail não cadastrado no sistema.'
      }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!perfil.ativo) {
      return new Response(JSON.stringify({
        status: 'inativo',
        error: 'Este usuário está inativo. Procure o responsável pelo sistema.'
      }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ACTION: VERIFICAR
    if (action === 'verificar') {
      if (!perfil.primeiro_acesso_concluido) {
        return new Response(JSON.stringify({
          status: 'primeiro_acesso_pendente',
          message: 'Primeiro acesso ainda não realizado.',
          nome: perfil.nome,
          email: cleanEmail,
        }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({
        status: 'liberado',
        message: 'Redefinição de senha disponível.',
        nome: perfil.nome,
        email: cleanEmail,
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ACTION: REDEFINIR
    if (action === 'redefinir') {
      if (!perfil.primeiro_acesso_concluido) {
        return new Response(JSON.stringify({
          error: 'Primeiro acesso ainda não realizado. Utilize a opção Primeiro acesso para cadastrar sua senha.'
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

      // Atualizar senha no Auth
      const { error: authErr } = await adminClient.auth.admin.updateUserById(userId, {
        password,
      });

      if (authErr) {
        return new Response(JSON.stringify({ error: 'Erro ao atualizar senha: ' + authErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({
        success: true,
        message: 'Senha atualizada com sucesso!',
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
