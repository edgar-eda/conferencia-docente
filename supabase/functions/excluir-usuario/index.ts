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
      return new Response(JSON.stringify({ error: 'Permissão insuficiente. Apenas Super Administrador pode excluir usuários.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Parse payload
    const { userId, email } = await req.json();
    if (!userId && !email) {
      return new Response(JSON.stringify({ error: 'ID ou e-mail é obrigatório' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const cleanEmail = email ? email.trim().toLowerCase() : '';

    if (cleanEmail === PROTECTED_EMAIL.toLowerCase()) {
      return new Response(JSON.stringify({ error: 'Este usuário é o Super Administrador principal e não pode ser excluído.' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 3. Delete from public.perfis by ID and email
    if (userId) {
      await adminClient.from('perfis').delete().eq('id', userId);
    }
    if (cleanEmail) {
      await adminClient.from('perfis').delete().eq('email', cleanEmail);
    }

    // 4. Delete from auth.users by ID or search by email
    let targetAuthId = userId;
    if (!targetAuthId && cleanEmail) {
      const { data: { users } } = await adminClient.auth.admin.listUsers();
      const u = users?.find(x => x.email?.toLowerCase() === cleanEmail);
      if (u) targetAuthId = u.id;
    }

    if (targetAuthId) {
      const { error: deleteAuthErr } = await adminClient.auth.admin.deleteUser(targetAuthId);
      if (deleteAuthErr) {
        console.warn('Warning deleting auth user:', deleteAuthErr.message);
      }
    }

    return new Response(JSON.stringify({
      success: true,
      message: 'Usuário excluído por completo (Auth e Perfis).'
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
