create function cpf_ok(c text) returns boolean language sql immutable as $$
 select c ~ '^\d{11}$' and c !~ '^(\d)\1{10}$' and (select bool_and(
  (select sum(substr(c,i,1)::int*(n+1-i)) from generate_series(1,n-1) i)*10%11%10 = substr(c,n,1)::int)
  from generate_series(10,11) n) $$;
create table profiles(id uuid primary key references auth.users on delete cascade,
 name text not null, cpf text not null unique check(cpf_ok(cpf)), phone text not null check(phone ~ '^\d{10,11}$'), birth date not null check(birth<current_date));
create table admins(user_id uuid primary key references auth.users on delete cascade);
create table categories(id serial primary key, name text unique not null);
create table products(id serial primary key, category_id int not null references categories,
 name text not null, brand text not null, description text, size text, image_url text,
 price numeric(10,2) not null check(price>0), promo_price numeric(10,2) check(promo_price>0 and promo_price<price),
 rating numeric(2,1) check(rating between 0 and 5), stock int not null default 0 check(stock>=0), sold int not null default 0, active boolean not null default true);
create table coupons(code text primary key, percent int not null check(percent between 1 and 90), active boolean default true);
create table orders(id bigserial primary key, user_id uuid not null references profiles, status text not null default 'aguardando pagamento',
 total numeric(10,2) not null default 0, coupon text references coupons, created_at timestamptz default now());
create table order_items(order_id bigint references orders on delete cascade, product_id int references products, qty int check(qty>0), unit_price numeric(10,2), primary key(order_id,product_id));

create function is_admin() returns boolean language sql security definer set search_path=public as $$ select exists(select 1 from admins where user_id=auth.uid()) $$;
create function new_user() returns trigger language plpgsql security definer set search_path=public as $$
declare m jsonb := new.raw_user_meta_data;
begin insert into profiles values(new.id, m->>'name', m->>'cpf', m->>'phone', (m->>'birth')::date); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function new_user();

create function coupon_percent(c text) returns int language sql security definer set search_path=public as $$ select percent from coupons where code=upper(c) and active $$;

-- preços e estoque são calculados no servidor, nunca no navegador
create function place_order(items jsonb, coupon_code text default null) returns bigint language plpgsql security definer set search_path=public as $$
declare oid bigint; it record; p products; t numeric := 0; pc int := 0;
begin
 if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
 if coalesce(jsonb_array_length(items),0)=0 then raise exception 'Carrinho vazio'; end if;
 if coalesce(coupon_code,'')<>'' then
  pc := coupon_percent(coupon_code);
  if pc is null then raise exception 'Cupom inválido'; end if;
 end if;
 insert into orders(user_id,coupon) values(auth.uid(), nullif(upper(coupon_code),'')) returning id into oid;
 for it in select * from jsonb_to_recordset(items) as x(id int, qty int) order by id loop
  if it.qty is null or it.qty<1 then raise exception 'Quantidade inválida'; end if;
  update products set stock=stock-it.qty, sold=sold+it.qty where id=it.id and active and stock>=it.qty returning * into p;
  if not found then raise exception 'Estoque insuficiente'; end if;
  insert into order_items values(oid,p.id,it.qty,coalesce(p.promo_price,p.price));
  t := t + it.qty*coalesce(p.promo_price,p.price);
 end loop;
 update orders set total=round(t*(100-pc)/100,2) where id=oid;
 return oid;
end $$;

alter table profiles enable row level security;
alter table admins enable row level security;
alter table categories enable row level security;
alter table products enable row level security;
alter table coupons enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
create policy a on profiles for select using(id=auth.uid() or is_admin());
create policy b on profiles for update using(id=auth.uid());
create policy a on categories for select using(true);
create policy b on categories for all using(is_admin());
create policy a on products for select using(active or is_admin());
create policy b on products for all using(is_admin());
create policy a on coupons for all using(is_admin());
create policy a on orders for select using(user_id=auth.uid() or is_admin());
create policy b on orders for update using(is_admin());
create policy a on order_items for select using(exists(select 1 from orders o where o.id=order_id));

insert into categories(name) values('Whey Protein'),('Creatina'),('Pré-treino'),('Hipercalóricos'),('Vitaminas'),('Aminoácidos'),('Barras de proteína'),('Acessórios fitness');
insert into products(category_id,name,brand,description,size,price,promo_price,rating,stock,sold) values
(1,'Whey Concentrado Baunilha','Marca Demo','Proteína do soro do leite','900 g',149.90,129.90,4.7,20,40),
(2,'Creatina Monohidratada','Marca Demo','Creatina pura sem sabor','300 g',99.90,null,4.9,35,60),
(3,'Pré-treino Frutas','Outra Demo','Com cafeína','300 g',119.90,99.90,4.4,12,18),
(4,'Hipercalórico Chocolate','Outra Demo','Carboidratos e proteínas','3 kg',139.90,null,4.3,8,9),
(5,'Multivitamínico','Marca Demo','Vitaminas e minerais','60 cápsulas',59.90,null,4.6,30,15),
(6,'BCAA 2:1:1','Outra Demo','Aminoácidos em pó','200 g',79.90,69.90,4.2,0,11),
(7,'Barra de Proteína','Marca Demo','Caixa com 12 unidades','12 un',89.90,null,4.5,25,22),
(8,'Coqueteleira','TwoFit','Com compartimento','600 ml',34.90,null,4.8,50,30);
insert into coupons values('BEMVINDO10',10,true);

-- permissões de acesso do site
grant usage on schema public to anon, authenticated;
grant select on categories, products to anon, authenticated;
grant select on profiles, orders, order_items to authenticated;
grant update (name, phone) on profiles to authenticated;
grant execute on function cpf_ok(text), is_admin(), coupon_percent(text), place_order(jsonb, text) to anon, authenticated;
