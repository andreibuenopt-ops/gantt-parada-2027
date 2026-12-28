-- Prepara o banco do Gantt da parada 2027.
-- Antes de rodar: crie o seu usuário em Authentication > Users > Add user.
-- A página pede só o código: o e-mail do usuário precisa ser <código>@gantt.invalid, por exemplo 1234@gantt.invalid.
-- Leitura do Gantt: qualquer pessoa com o link. Leitura das semanas: só editor. Alteração: só quem está em privado.editores.
-- Pode rodar de novo sem perder dados.

create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

create table if not exists privado.editores (
  usuario uuid primary key references auth.users (id) on delete cascade,
  desde timestamptz not null default now()
);
alter table privado.editores enable row level security;
revoke all on privado.editores from public, anon, authenticated;

create table if not exists public.gantt_itens (
  caminho text primary key check (caminho ~ '^(tarefas|equipes|config)/[A-Za-z0-9_.-]{1,60}$'),
  dados jsonb check (dados is null or (jsonb_typeof(dados) = 'object' and pg_column_size(dados) < 200000)),
  atualizado_em timestamptz not null default clock_timestamp()
);
create index if not exists gantt_itens_atualizado_em on public.gantt_itens (atualizado_em);
alter table public.gantt_itens enable row level security;

create or replace function privado.eh_editor() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from privado.editores where usuario = (select auth.uid())) $$;
revoke all on function privado.eh_editor() from public, anon;
grant execute on function privado.eh_editor() to authenticated;

create or replace function public.gantt_sou_editor() returns boolean
language sql stable security invoker set search_path = '' as
$$ select privado.eh_editor() $$;
revoke all on function public.gantt_sou_editor() from public, anon;
grant execute on function public.gantt_sou_editor() to authenticated;

create or replace function privado.marcar_hora() returns trigger
language plpgsql set search_path = '' as
$$ begin new.atualizado_em := clock_timestamp(); return new; end $$;
create or replace trigger gantt_itens_hora before insert or update on public.gantt_itens
for each row execute function privado.marcar_hora();

revoke all on public.gantt_itens from public, anon, authenticated;
grant select on public.gantt_itens to anon, authenticated;
grant insert, update on public.gantt_itens to authenticated;

drop policy if exists "todos leem" on public.gantt_itens;
drop policy if exists "editor inclui" on public.gantt_itens;
drop policy if exists "editor altera" on public.gantt_itens;
create policy "todos leem" on public.gantt_itens for select to anon, authenticated using (true);
create policy "editor inclui" on public.gantt_itens for insert to authenticated with check ((select privado.eh_editor()));
create policy "editor altera" on public.gantt_itens for update to authenticated
  using ((select privado.eh_editor())) with check ((select privado.eh_editor()));

-- Semanas das reuniões: só editor lê e altera. Quem abre o link sem login não vê nada daqui.
create table if not exists public.gantt_semanas (
  inicio date primary key check (extract(isodow from inicio) = 2),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) < 200000),
  atualizado_em timestamptz not null default clock_timestamp()
);
alter table public.gantt_semanas enable row level security;
create or replace trigger gantt_semanas_hora before insert or update on public.gantt_semanas
for each row execute function privado.marcar_hora();
revoke all on public.gantt_semanas from public, anon, authenticated;
grant select, insert, update on public.gantt_semanas to authenticated;
drop policy if exists "editor le semana" on public.gantt_semanas;
drop policy if exists "editor inclui semana" on public.gantt_semanas;
drop policy if exists "editor altera semana" on public.gantt_semanas;
create policy "editor le semana" on public.gantt_semanas for select to authenticated using ((select privado.eh_editor()));
create policy "editor inclui semana" on public.gantt_semanas for insert to authenticated with check ((select privado.eh_editor()));
create policy "editor altera semana" on public.gantt_semanas for update to authenticated
  using ((select privado.eh_editor())) with check ((select privado.eh_editor()));

-- O primeiro editor é o único usuário que existe agora.
do $$
begin
  if not exists (select 1 from privado.editores) then
    if (select count(*) from auth.users) <> 1 then
      raise exception 'Crie primeiro o seu usuário em Authentication > Users > Add user (precisa haver exatamente um) e rode de novo.';
    end if;
    insert into privado.editores (usuario) select id from auth.users;
  end if;
end $$;

select 'Banco pronto. Editores: ' || count(*) as resultado from privado.editores;
