create extension if not exists pgcrypto;

create type public.perfil_usuario as enum ('admin','diretor');
create type public.status_competencia as enum ('importada','conferencia_adm','aguardando_diretor','revisao','finalizada');

create table public.perfis(
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null,
  perfil perfil_usuario not null default 'admin',
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.competencias(
  id uuid primary key default gen_random_uuid(),
  mes int not null check(mes between 1 and 12),
  ano int not null,
  status status_competencia not null default 'importada',
  nome_arquivo text,
  arquivo_original_path text,
  arquivo_final_path text,
  criado_por uuid references public.perfis(id),
  created_at timestamptz not null default now(),
  unique(mes,ano)
);

create table public.registros(
  id uuid primary key default gen_random_uuid(),
  competencia_id uuid not null references public.competencias(id) on delete restrict,
  curso text not null default '',
  codigo_professor text not null default '',
  professor text not null default '',
  funcao text not null default '',
  turma text not null default '',
  disciplina text not null default '',
  carga_horaria numeric(10,2),
  salario_hora numeric(12,2),
  comp_sal numeric(12,2),
  data_inicio date,
  data_fim date,
  data_demissao date,
  status_adm text not null default 'pendente' check(status_adm in('pendente','conferido','divergencia')),
  observacao_adm text not null default '',
  status_diretor text not null default 'pendente' check(status_diretor in('pendente','aprovado','revisao')),
  observacao_diretor text not null default '',
  situacao_final text not null default 'pendente' check(situacao_final in('pendente','aprovado','corrigido','revisao')),
  comparacao_tipo text not null default 'primeira_competencia',
  comparacao_detalhes jsonb,
  created_at timestamptz not null default now()
);

create table public.auditoria(
  id bigserial primary key,
  tabela text not null,
  registro_id uuid not null,
  usuario_id uuid,
  acao text not null,
  dados_anteriores jsonb,
  dados_novos jsonb,
  created_at timestamptz not null default now()
);

create index registros_competencia on public.registros(competencia_id);
create index registros_professor on public.registros(codigo_professor);
create index registros_busca on public.registros using gin(to_tsvector('portuguese',professor||' '||disciplina||' '||curso));

insert into storage.buckets(id,name,public) values('pdfs','pdfs',false) on conflict do nothing;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.perfis(id,nome,email,perfil)
  values(
    new.id,
    coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)),
    new.email,
    coalesce((new.raw_user_meta_data->>'perfil')::perfil_usuario, 'admin')
  );
  return new;
end$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.audit_registro()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria(tabela,registro_id,usuario_id,acao,dados_anteriores,dados_novos)
  values(TG_TABLE_NAME, new.id, auth.uid(), 'UPDATE', to_jsonb(old), to_jsonb(new));
  return new;
end$$;

create trigger auditar_registro
  after update on public.registros
  for each row execute function public.audit_registro();

create or replace function public.calcular_comparacoes(p_competencia_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  cur record;
  prev record;
  existe_antes boolean;
begin
  for cur in
    select r.*, c.mes, c.ano
    from registros r
    join competencias c on c.id = r.competencia_id
    where r.competencia_id = p_competencia_id
  loop
    select r.* into prev
    from registros r
    join competencias c on c.id = r.competencia_id
    where r.codigo_professor = cur.codigo_professor
      and r.turma = cur.turma
      and r.disciplina = cur.disciplina
      and (c.ano*12 + c.mes) < (cur.ano*12 + cur.mes)
    order by c.ano desc, c.mes desc
    limit 1;

    select exists(
      select 1 from registros r
      join competencias c on c.id = r.competencia_id
      where r.codigo_professor = cur.codigo_professor
        and (c.ano*12 + c.mes) < (cur.ano*12 + cur.mes)
    ) into existe_antes;

    if found then
      if prev.carga_horaria is distinct from cur.carga_horaria
         or prev.salario_hora is distinct from cur.salario_hora
         or prev.comp_sal is distinct from cur.comp_sal
         or prev.data_inicio is distinct from cur.data_inicio
         or prev.data_fim is distinct from cur.data_fim
      then
        update registros
        set comparacao_tipo = 'multiplas_alteracoes',
            comparacao_detalhes = jsonb_build_object(
              'carga_horaria_anterior', prev.carga_horaria,
              'salario_hora_anterior', prev.salario_hora,
              'comp_sal_anterior', prev.comp_sal,
              'data_inicio_anterior', prev.data_inicio,
              'data_fim_anterior', prev.data_fim
            )
        where id = cur.id;
      else
        update registros set comparacao_tipo = 'sem_alteracao' where id = cur.id;
      end if;
    elsif existe_antes then
      update registros set comparacao_tipo = 'disciplina_nova' where id = cur.id;
    else
      if exists(
        select 1 from competencias c
        where (c.ano*12 + c.mes) < (cur.ano*12 + cur.mes)
      ) then
        update registros set comparacao_tipo = 'professor_novo' where id = cur.id;
      else
        update registros set comparacao_tipo = 'primeira_competencia' where id = cur.id;
      end if;
    end if;
  end loop;
end$$;

revoke execute on function public.handle_new_user() from anon, authenticated;
revoke execute on function public.audit_registro() from anon, authenticated;
revoke execute on function public.calcular_comparacoes(uuid) from anon, authenticated;
grant execute on function public.calcular_comparacoes(uuid) to authenticated;

alter table public.perfis enable row level security;
alter table public.competencias enable row level security;
alter table public.registros enable row level security;
alter table public.auditoria enable row level security;

create policy "perfis autenticados leem" on public.perfis for select to authenticated using(true);

create policy "competencias leem" on public.competencias for select to authenticated using(true);
create policy "admin cria competencia" on public.competencias for insert to authenticated
  with check((select perfil='admin' from public.perfis where id=auth.uid()));
create policy "usuarios atualizam competencia" on public.competencias for update to authenticated using(true);

create policy "registros leem" on public.registros for select to authenticated using(true);
create policy "admin cria registros" on public.registros for insert to authenticated
  with check((select perfil='admin' from public.perfis where id=auth.uid()));
create policy "usuarios atualizam registros" on public.registros for update to authenticated using(true);

create policy "auditoria leem" on public.auditoria for select to authenticated using(true);

create policy "pdfs leem" on storage.objects for select to authenticated
  using(bucket_id='pdfs');
create policy "admin envia pdf" on storage.objects for insert to authenticated
  with check(bucket_id='pdfs' and (select perfil='admin' from public.perfis where id=auth.uid()));
