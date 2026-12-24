// Supabase Edge Function: admin-users
// Permite criar novos assinantes e alterar status ('ativo', 'bloqueado', 'vencido')
// sem jamais expor SUPABASE_SERVICE_ROLE_KEY no navegador.
// Deploy: supabase functions deploy admin-users

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, PATCH, OPTIONS',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return new Response(JSON.stringify({ error: 'Variáveis do Supabase não configuradas.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response(JSON.stringify({ error: 'Não autenticado.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return new Response(JSON.stringify({ error: 'Sessão inválida.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const { data: callerProfile } = await adminClient
    .from('perfis')
    .select('role, status')
    .eq('id', userData.user.id)
    .single();

  if (!callerProfile || callerProfile.role !== 'admin' || callerProfile.status !== 'ativo') {
    return new Response(JSON.stringify({ error: 'Acesso restrito ao administrador ativo.' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json();

  if (req.method === 'POST') {
    const { nome, empresa, telefone, email, senha, status } = body;
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanNome = String(nome ?? '').trim();
    const cleanEmpresa = String(empresa ?? '').trim();
    const cleanTelefone = String(telefone ?? '').trim();
    const cleanSenha = String(senha ?? '');

    if (!cleanNome || !cleanEmail || !cleanEmail.includes('@') || cleanSenha.length < 6) {
      return new Response(JSON.stringify({ error: 'Dados obrigatórios inválidos.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const allowedStatus = ['ativo', 'bloqueado', 'vencido'].includes(status) ? status : 'ativo';
    const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
      email: cleanEmail,
      password: cleanSenha,
      email_confirm: true,
    });

    let userId = created?.user?.id ?? '';

    if (createErr || !userId) {
      const msg = String(createErr?.message ?? '').toLowerCase();
      const code = String((createErr as { code?: string } | null)?.code ?? '').toLowerCase();
      const isAlreadyRegistered =
        code === 'email_exists' ||
        msg.includes('already been registered') ||
        msg.includes('already registered') ||
        msg.includes('already exists');

      if (!isAlreadyRegistered) {
        return new Response(
          JSON.stringify({ error: createErr?.message ?? 'Falha ao criar usuário.' }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      let foundUser: { id: string; email?: string } | null = null;
      for (let page = 1; page <= 20; page += 1) {
        const { data: listData, error: listErr } = await adminClient.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (listErr) {
          return new Response(
            JSON.stringify({ error: `Falha ao localizar usuário existente: ${listErr.message}` }),
            {
              status: 400,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            }
          );
        }
        const users = listData?.users ?? [];
        const match = users.find((u) => (u.email ?? '').trim().toLowerCase() === cleanEmail);
        if (match) {
          foundUser = match;
          break;
        }
        if (users.length < 1000) break;
      }

      if (!foundUser) {
        return new Response(
          JSON.stringify({
            error: 'E-mail já registrado no Auth, mas não foi possível localizar o usuário.',
          }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      const { data: existingProfile } = await adminClient
        .from('perfis')
        .select('role')
        .eq('id', foundUser.id)
        .maybeSingle();

      if (existingProfile?.role === 'admin') {
        return new Response(
          JSON.stringify({ error: 'Este e-mail pertence a uma conta administrativa.' }),
          {
            status: 409,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      const { error: updUserErr } = await adminClient.auth.admin.updateUserById(foundUser.id, {
        password: cleanSenha,
        email_confirm: true,
      });

      if (updUserErr) {
        return new Response(
          JSON.stringify({ error: `Falha ao atualizar senha: ${updUserErr.message}` }),
          {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          }
        );
      }

      userId = foundUser.id;
    }

    const { error: upsertErr } = await adminClient.from('perfis').upsert(
      {
        id: userId,
        nome: cleanNome,
        empresa: cleanEmpresa,
        telefone: cleanTelefone,
        email: cleanEmail,
        role: 'assinante',
        status: allowedStatus,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (upsertErr) {
      return new Response(
        JSON.stringify({ error: `Falha ao gravar perfil em public.perfis: ${upsertErr.message}` }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    return new Response(
      JSON.stringify({ id: userId, email: cleanEmail, status: allowedStatus }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }

  if (req.method === 'PATCH') {
    const { id, status } = body;
    if (!id || !['ativo', 'bloqueado', 'vencido'].includes(status)) {
      return new Response(JSON.stringify({ error: 'ID ou status inválido.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { error: updErr } = await adminClient
      .from('perfis')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('role', 'assinante');

    if (updErr) {
      return new Response(JSON.stringify({ error: updErr.message }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ id, status }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ error: 'Método não suportado.' }), {
    status: 405,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
