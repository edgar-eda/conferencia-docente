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
      return new Response(JSON.stringify({ error: 'Permissão insuficiente. Apenas Super Administrador pode cadastrar usuários.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Parse payload
    const { nome, email, perfil } = await req.json();

    if (!nome || !email || !perfil) {
      return new Response(JSON.stringify({ error: 'Campos nome, e-mail e perfil são obrigatórios' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanNome = nome.trim();

    // 3. Query existing Auth user and existing Perfil
    const { data: { users } } = await adminClient.auth.admin.listUsers();
    const existingAuthUser = users?.find(u => u.email?.toLowerCase() === cleanEmail);

    const { data: existingPerfil } = await adminClient
      .from('perfis')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();

    // CASE 1: BOTH Auth AND Perfil exist
    if (existingAuthUser && existingPerfil) {
      return new Response(JSON.stringify({ error: 'Usuário já cadastrado.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // CASE 2: Auth exists, but Perfil does NOT exist -> Create Perfil with same UUID
    if (existingAuthUser && !existingPerfil) {
      const targetId = existingAuthUser.id;
      const { error: profileInsertErr } = await adminClient
        .from('perfis')
        .upsert({
          id: targetId,
          nome: cleanNome,
          email: cleanEmail,
          perfil,
          ativo: true,
          primeiro_acesso_concluido: false,
        });

      if (profileInsertErr) {
        return new Response(JSON.stringify({ error: 'Erro ao vincular perfil: ' + profileInsertErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      await adminClient.auth.admin.updateUserById(targetId, {
        user_metadata: { nome: cleanNome, perfil },
      });

      return new Response(JSON.stringify({
        success: true,
        message: 'Perfil associado ao usuário existente no Auth.',
        user: { id: targetId, nome: cleanNome, email: cleanEmail, perfil }
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // CASE 3: Perfil exists, but Auth does NOT exist -> Create Auth user, link UUID
    if (!existingAuthUser && existingPerfil) {
      const tempPassword = crypto.randomUUID() + 'A1!';
      const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
        email: cleanEmail,
        password: tempPassword,
        email_confirm: true,
        user_metadata: { nome: cleanNome, perfil },
      });

      if (authError || !authData.user) {
        return new Response(JSON.stringify({ error: authError?.message || 'Erro ao criar usuário no Auth' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const newUserId = authData.user.id;

      await adminClient.from('perfis').delete().eq('email', cleanEmail);
      const { error: insertErr } = await adminClient.from('perfis').upsert({
        id: newUserId,
        nome: cleanNome,
        email: cleanEmail,
        perfil,
        ativo: true,
        primeiro_acesso_concluido: false,
      });

      if (insertErr) {
        await adminClient.auth.admin.deleteUser(newUserId);
        return new Response(JSON.stringify({ error: 'Erro ao criar perfil: ' + insertErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({
        success: true,
        message: 'Inconsistência corrigida e usuário cadastrado com sucesso.',
        user: { id: newUserId, nome: cleanNome, email: cleanEmail, perfil }
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // CASE 4: NEITHER exists -> Create both
    const tempPassword = crypto.randomUUID() + 'A1!';
    const { data: authData, error: authError } = await adminClient.auth.admin.createUser({
      email: cleanEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { nome: cleanNome, perfil },
    });

    if (authError || !authData.user) {
      return new Response(JSON.stringify({ error: authError?.message || 'Erro ao criar usuário no Auth' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const newUserId = authData.user.id;

    // Use upsert to handle case where trigger handle_new_user already inserted the row
    const { error: profileError } = await adminClient
      .from('perfis')
      .upsert({
        id: newUserId,
        nome: cleanNome,
        email: cleanEmail,
        perfil,
        ativo: true,
        primeiro_acesso_concluido: false,
      });

    if (profileError) {
      console.error('Profile creation error:', profileError);
      // Rollback Auth user
      await adminClient.auth.admin.deleteUser(newUserId);
      return new Response(JSON.stringify({ error: `Erro ao criar perfil (${profileError.message}). Usuário Auth revertido.` }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      message: 'Usuário cadastrado com sucesso!',
      user: { id: newUserId, nome: cleanNome, email: cleanEmail, perfil }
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
