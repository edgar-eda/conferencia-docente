import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PROTECTED_EMAIL = 'edgareda2015@gmail.com';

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

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Verify caller is active super_admin
    const { data: callerProfile } = await adminClient
      .from('perfis')
      .select('perfil, ativo')
      .eq('id', callerUser.id)
      .single();

    if (!callerProfile || !callerProfile.ativo || callerProfile.perfil !== 'super_admin') {
      return new Response(JSON.stringify({ error: 'Permissão insuficiente. Apenas Super Administrador pode atualizar usuários.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Parse payload
    const { id, nome, perfil, ativo } = await req.json();
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID do usuário é obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Check target profile
    const { data: targetPerfil } = await adminClient
      .from('perfis')
      .select('*')
      .eq('id', id)
      .single();

    if (!targetPerfil) {
      return new Response(JSON.stringify({ error: 'Perfil não encontrado' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const isProtectedUser = targetPerfil.email.toLowerCase() === PROTECTED_EMAIL.toLowerCase();

    const finalNome = nome ? nome.trim() : targetPerfil.nome;
    const finalPerfil = isProtectedUser ? 'super_admin' : (perfil || targetPerfil.perfil);
    const finalAtivo = isProtectedUser ? true : (ativo !== undefined ? Boolean(ativo) : targetPerfil.ativo);

    // 3. Update public.perfis
    const { error: profileUpdateErr } = await adminClient
      .from('perfis')
      .update({
        nome: finalNome,
        perfil: finalPerfil,
        ativo: finalAtivo,
      })
      .eq('id', id);

    if (profileUpdateErr) {
      return new Response(JSON.stringify({ error: 'Erro ao atualizar perfil: ' + profileUpdateErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 4. Update Auth user metadata and status if Auth user exists
    try {
      await adminClient.auth.admin.updateUserById(id, {
        user_metadata: { nome: finalNome, perfil: finalPerfil },
        ...(finalAtivo === false ? { ban_duration: 'none' } : {}),
      });
    } catch (authErr) {
      console.warn('Auth update warning:', authErr);
    }

    return new Response(JSON.stringify({
      success: true,
      message: 'Usuário atualizado com sucesso!',
      user: { id, nome: finalNome, email: targetPerfil.email, perfil: finalPerfil, ativo: finalAtivo }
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
