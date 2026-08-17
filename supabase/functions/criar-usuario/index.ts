import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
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
    });

    const { data: { user: callerUser }, error: callerError } = await callerClient.auth.getUser();
    if (callerError || !callerUser) {
      return new Response(JSON.stringify({ error: 'Sessão inválida' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Admin client with service_role key
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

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

    // Check if email already exists in perfis
    const { data: existingPerfil } = await adminClient
      .from('perfis')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (existingPerfil) {
      return new Response(JSON.stringify({ error: 'Já existe um perfil cadastrado com este e-mail.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 3. Create Auth user with random temporary password, email_confirm: true, no email sent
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

    // 4. Create profile with exact same UUID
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
      // Rollback: delete recém-criado auth user if profile creation fails
      await adminClient.auth.admin.deleteUser(newUserId);
      return new Response(JSON.stringify({ error: 'Erro ao criar perfil. Usuário Auth revertido.' }), {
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
