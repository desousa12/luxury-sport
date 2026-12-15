create extension if not exists pgcrypto;

create table if not exists public.store_settings (
  store_slug text primary key,
  store_name text not null,
  whatsapp_number text not null,
  currency_code text not null default 'USD',
  currency_locale text not null default 'en-US',
  is_open boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint store_settings_slug_not_empty check (length(trim(store_slug)) > 0),
  constraint store_settings_whatsapp_digits check (whatsapp_number ~ '^[0-9]{8,15}$')
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  store_slug text not null references public.store_settings(store_slug) on delete cascade,
  slug text not null,
  name text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_store_id_unique unique (store_slug, id),
  constraint categories_store_slug_unique unique (store_slug, slug),
  constraint categories_store_name_unique unique (store_slug, name),
  constraint categories_slug_not_empty check (length(trim(slug)) > 0),
  constraint categories_name_not_empty check (length(trim(name)) > 0)
);

create table if not exists public.products (
  store_slug text not null references public.store_settings(store_slug) on delete cascade,
  id text not null,
  category_id uuid not null,
  sort_order integer not null default 0,
  nombre text not null,
  jugador text not null default '',
  tipo text not null default '',
  precio numeric(12, 2) not null default 0 check (precio >= 0),
  imagen text not null default '',
  sizes text[] not null default array['S', 'M', 'L', 'XL']::text[],
  available_sizes text[] not null default array[]::text[],
  is_available boolean not null default true,
  is_active boolean not null default true,
  descripcion text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (store_slug, id),
  constraint products_store_category_fk
    foreign key (store_slug, category_id)
    references public.categories(store_slug, id)
    on delete restrict,
  constraint products_name_not_empty check (length(trim(nombre)) > 0)
);

alter table public.products
  add column if not exists sort_order integer not null default 0;

with ranked_categories as (
  select
    c.store_slug,
    c.id,
    (row_number() over (
      partition by c.store_slug
      order by c.display_order, c.created_at, c.id
    ) - 1)::integer as normalized_order
  from public.categories c
)
update public.categories c
set display_order = ranked_categories.normalized_order
from ranked_categories
where c.store_slug = ranked_categories.store_slug
  and c.id = ranked_categories.id;

with ranked_products as (
  select
    p.store_slug,
    p.id,
    (row_number() over (
      partition by p.store_slug, p.category_id
      order by p.sort_order, p.created_at, p.id
    ) - 1)::integer as normalized_order
  from public.products p
)
update public.products p
set sort_order = ranked_products.normalized_order
from ranked_products
where p.store_slug = ranked_products.store_slug
  and p.id = ranked_products.id;

create index if not exists categories_store_active_order_idx
  on public.categories (store_slug, is_active, display_order);
create index if not exists products_store_category_order_idx
  on public.products (store_slug, category_id, sort_order);
create index if not exists products_store_category_active_idx
  on public.products (store_slug, category_id, is_active);
create index if not exists products_store_available_idx
  on public.products (store_slug, is_available);

alter table public.store_settings enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;

drop policy if exists "store settings scoped access" on public.store_settings;
create policy "store settings scoped access"
  on public.store_settings
  for all
  to authenticated
  using (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'))
  with check (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'));

drop policy if exists "categories scoped access" on public.categories;
create policy "categories scoped access"
  on public.categories
  for all
  to authenticated
  using (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'))
  with check (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'));

drop policy if exists "products scoped access" on public.products;
create policy "products scoped access"
  on public.products
  for all
  to authenticated
  using (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'))
  with check (store_slug = (select auth.jwt() -> 'app_metadata' ->> 'store_slug'));

create or replace function public.admin_save_category_with_order(
  p_store_slug text,
  p_id uuid,
  p_slug text,
  p_name text,
  p_display_order integer,
  p_is_active boolean,
  p_is_featured boolean
)
returns setof public.categories
language plpgsql
as $$
declare
  v_id uuid;
  v_other_id uuid;
  v_count integer;
  v_position integer;
  v_order integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext(p_store_slug), hashtext('categories'));

  select count(*) into v_count
  from public.categories c
  where c.store_slug = p_store_slug
    and (p_id is null or c.id <> p_id);
  v_position := greatest(0, least(p_display_order, v_count));

  if p_id is null then
    insert into public.categories (
      store_slug, slug, name, display_order, is_active, is_featured
    )
    values (
      p_store_slug, p_slug, p_name, v_position, p_is_active, p_is_featured
    )
    returning id into v_id;
  else
    update public.categories c
    set slug = p_slug,
        name = p_name,
        display_order = v_position,
        is_active = p_is_active,
        is_featured = p_is_featured,
        updated_at = now()
    where c.store_slug = p_store_slug
      and c.id = p_id
    returning c.id into v_id;
    if v_id is null then
      return;
    end if;
  end if;

  for v_other_id in
    select c.id
    from public.categories c
    where c.store_slug = p_store_slug
      and c.id <> v_id
    order by c.display_order, c.created_at, c.id
  loop
    if v_order = v_position then
      v_order := v_order + 1;
    end if;
    update public.categories c
    set display_order = v_order
    where c.store_slug = p_store_slug
      and c.id = v_other_id;
    v_order := v_order + 1;
  end loop;

  update public.categories c
  set display_order = v_position
  where c.store_slug = p_store_slug
    and c.id = v_id;

  return query
    select c.* from public.categories c
    where c.store_slug = p_store_slug and c.id = v_id;
end;
$$;

create or replace function public.admin_save_product_with_order(
  p_store_slug text,
  p_id text,
  p_category_id uuid,
  p_sort_order integer,
  p_nombre text,
  p_jugador text,
  p_tipo text,
  p_precio numeric,
  p_imagen text,
  p_sizes text[],
  p_available_sizes text[],
  p_is_available boolean,
  p_is_active boolean,
  p_descripcion text
)
returns setof public.products
language plpgsql
as $$
declare
  v_id text;
  v_source_category_id uuid;
  v_other_id text;
  v_count integer;
  v_position integer;
  v_order integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext(p_store_slug), hashtext('products'));

  if p_id is not null then
    select p.category_id into v_source_category_id
    from public.products p
    where p.store_slug = p_store_slug and p.id = p_id;
    if not found then
      return;
    end if;
    v_id := p_id;
  else
    v_id := gen_random_uuid()::text;
  end if;

  select count(*) into v_count
  from public.products p
  where p.store_slug = p_store_slug
    and p.category_id = p_category_id
    and p.id <> v_id;
  v_position := greatest(0, least(p_sort_order, v_count));

  if p_id is null then
    insert into public.products (
      store_slug, id, category_id, sort_order, nombre, jugador, tipo,
      precio, imagen, sizes, available_sizes, is_available, is_active,
      descripcion
    )
    values (
      p_store_slug, v_id, p_category_id, v_position, p_nombre, p_jugador,
      p_tipo, p_precio, p_imagen, p_sizes, p_available_sizes,
      p_is_available, p_is_active, p_descripcion
    );
  else
    update public.products p
    set category_id = p_category_id,
        sort_order = v_position,
        nombre = p_nombre,
        jugador = p_jugador,
        tipo = p_tipo,
        precio = p_precio,
        imagen = p_imagen,
        sizes = p_sizes,
        available_sizes = p_available_sizes,
        is_available = p_is_available,
        is_active = p_is_active,
        descripcion = p_descripcion,
        updated_at = now()
    where p.store_slug = p_store_slug
      and p.id = v_id;

    if v_source_category_id is distinct from p_category_id then
      v_order := 0;
      for v_other_id in
        select p.id
        from public.products p
        where p.store_slug = p_store_slug
          and p.category_id = v_source_category_id
        order by p.sort_order, p.created_at, p.id
      loop
        update public.products p
        set sort_order = v_order
        where p.store_slug = p_store_slug and p.id = v_other_id;
        v_order := v_order + 1;
      end loop;
    end if;
  end if;

  v_order := 0;
  for v_other_id in
    select p.id
    from public.products p
    where p.store_slug = p_store_slug
      and p.category_id = p_category_id
      and p.id <> v_id
    order by p.sort_order, p.created_at, p.id
  loop
    if v_order = v_position then
      v_order := v_order + 1;
    end if;
    update public.products p
    set sort_order = v_order
    where p.store_slug = p_store_slug and p.id = v_other_id;
    v_order := v_order + 1;
  end loop;

  update public.products p
  set sort_order = v_position
  where p.store_slug = p_store_slug and p.id = v_id;

  return query
    select p.* from public.products p
    where p.store_slug = p_store_slug and p.id = v_id;
end;
$$;
