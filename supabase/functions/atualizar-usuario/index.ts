import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PROTECTED_EMAIL = 'edgareda2015@gmail.com';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    // 1. Authenticate caller
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Não autorizado' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: { user: callerUser }, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerUser) {
      return new Response(JSON.stringify({ error: 'Sessão inválida' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Admin client with service_role key
    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Verify caller is active super_admin
    const { data: callerProfile } = await adminClient
      .from('perfis')
      .select('perfil, ativo')
      .eq('id', callerUser.id)
      .single();

    if (!callerProfile || !callerProfile.ativo || callerProfile.perfil !== 'super_admin') {
      return new Response(JSON.stringify({ error: 'Permissão insuficiente. Apenas Super Administrador pode alterar usuários.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Parse payload
    const { id, nome, perfil, ativo } = await req.json();

    if (!id || !nome || !perfil || ativo === undefined) {
      return new Response(JSON.stringify({ error: 'Campos id, nome, perfil e ativo são obrigatórios' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 3. Fetch target user
    const { data: targetProfile, error: targetErr } = await adminClient
      .from('perfis')
      .select('*')
      .eq('id', id)
      .single();

    if (targetErr || !targetProfile) {
      return new Response(JSON.stringify({ error: 'Usuário não encontrado' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 4. Protect Super Admin account
    if (targetProfile.email.toLowerCase() === PROTECTED_EMAIL.toLowerCase()) {
      if (perfil !== 'super_admin') {
        return new Response(JSON.stringify({ error: 'Não é permitido alterar o perfil do Super Administrador principal.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (ativo === false) {
        return new Response(JSON.stringify({ error: 'Não é permitido desativar o Super Administrador principal.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    // 5. Update public.perfis
    const cleanNome = nome.trim();
    const { error: profileUpdateErr } = await adminClient
      .from('perfis')
      .update({
        nome: cleanNome,
        perfil,
        ativo,
      })
      .eq('id', id);

    if (profileUpdateErr) {
      return new Response(JSON.stringify({ error: 'Erro ao atualizar perfil: ' + profileUpdateErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 6. Update Auth user metadata
    const { error: authUpdateErr } = await adminClient.auth.admin.updateUserById(id, {
      user_metadata: { nome: cleanNome, perfil },
    });

    if (authUpdateErr) {
      console.warn('Auth metadata update warning:', authUpdateErr.message);
    }

    return new Response(JSON.stringify({
      success: true,
      message: 'Usuário atualizado com sucesso!',
      user: { id, nome: cleanNome, email: targetProfile.email, perfil, ativo }
    }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Erro interno no servidor' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
