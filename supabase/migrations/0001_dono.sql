-- DONO core schema. Clients never write to tables directly: every change goes
-- through a SECURITY DEFINER function that checks who is calling.
--
-- step: 0 lobby | 1 door | 2 room | 3 door | 4 room | 5 door | 6 room | 7 door
--       8 room | 9 door | 10 room | 11 last door | 12 knock | 13 end

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  invite_token_hash bytea not null unique,
  status text not null default 'waiting' check (status in ('waiting','active','done')),
  step int not null default 0 check (step between 0 and 13),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index sessions_expires on public.sessions (expires_at);
create index sessions_creator on public.sessions (created_by, created_at);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  user_id uuid not null,
  slot text not null check (slot in ('A','B')),
  nickname text not null check (char_length(nickname) between 1 and 24),
  joined_at timestamptz not null default now(),
  unique (session_id, slot),
  unique (session_id, user_id)
);

create table public.door_ready (
  session_id uuid not null references public.sessions on delete cascade,
  step int not null,
  user_id uuid not null,
  ready_at timestamptz not null default now(),
  primary key (session_id, step, user_id)
);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions on delete cascade,
  room int not null check (room between 1 and 5),
  user_id uuid not null,
  payload jsonb not null,
  storage_path text,
  created_at timestamptz not null default now(),
  unique (session_id, room, user_id)
);

create table public.loop_logs (
  session_id uuid primary key references public.sessions on delete cascade,
  motion jsonb,
  word_a text check (char_length(word_a) <= 20),
  word_b text check (char_length(word_b) <= 20),
  created_at timestamptz not null default now()
);

create table public.keepsakes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.sessions on delete cascade,
  public_slug text not null unique,
  design jsonb not null,
  approved_by_a boolean not null default false,
  approved_by_b boolean not null default false,
  words_by_a boolean not null default false,
  words_by_b boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.join_attempts (
  user_id uuid not null,
  at timestamptz not null default now()
);
create index join_attempts_user on public.join_attempts (user_id, at);

-- helpers --------------------------------------------------------------------

create function public.is_participant(sid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.participants p join public.sessions s on s.id = p.session_id
    where p.session_id = sid and p.user_id = auth.uid() and s.expires_at > now());
$$;

create function public.both_submitted(sid uuid, r int) returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) = 2 from public.responses where session_id = sid and room = r;
$$;

create function public.my_slot(sid uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare s text;
begin
  select p.slot into s from public.participants p join public.sessions x on x.id = p.session_id
   where p.session_id = sid and p.user_id = auth.uid() and x.expires_at > now();
  if s is null then raise exception 'not_in_session' using errcode = '42501'; end if;
  return s;
end $$;

-- row level security ---------------------------------------------------------

alter table public.sessions enable row level security;
alter table public.participants enable row level security;
alter table public.door_ready enable row level security;
alter table public.responses enable row level security;
alter table public.loop_logs enable row level security;
alter table public.keepsakes enable row level security;
alter table public.join_attempts enable row level security;

create policy read_own on public.sessions for select to authenticated using (public.is_participant(id));
create policy read_own on public.participants for select to authenticated using (public.is_participant(session_id));
create policy read_own on public.door_ready for select to authenticated using (public.is_participant(session_id));
create policy read_own on public.loop_logs for select to authenticated using (public.is_participant(session_id));
create policy read_own on public.keepsakes for select to authenticated using (public.is_participant(session_id));
create policy read_after_both on public.responses for select to authenticated using (
  public.is_participant(session_id) and (user_id = auth.uid() or public.both_submitted(session_id, room)));

revoke all on public.sessions, public.participants, public.door_ready, public.responses,
  public.loop_logs, public.keepsakes, public.join_attempts from anon, authenticated;
grant select on public.participants, public.door_ready, public.responses,
  public.loop_logs, public.keepsakes to authenticated;
grant select (id, status, step, created_at, expires_at) on public.sessions to authenticated;

-- api ------------------------------------------------------------------------

create function public.create_session(p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare token text; sid uuid;
begin
  if auth.uid() is null then raise exception 'sign_in_first' using errcode = '42501'; end if;
  if (select count(*) from public.sessions where created_by = auth.uid() and created_at > now() - interval '1 hour') >= 10
    then raise exception 'slow_down'; end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''); -- 244 random bits
  insert into public.sessions (invite_token_hash, created_by)
    values (sha256(convert_to(token, 'UTF8')), auth.uid()) returning id into sid;
  insert into public.participants (session_id, user_id, slot, nickname) values (sid, auth.uid(), 'A', trim(p_nickname));
  return jsonb_build_object('id', sid, 'token', token);
end $$;

create function public.join_session(p_token text, p_nickname text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare sid uuid; n int;
begin
  if auth.uid() is null then raise exception 'sign_in_first' using errcode = '42501'; end if;
  if (select count(*) from public.join_attempts where user_id = auth.uid() and at > now() - interval '10 minutes') >= 20
    then raise exception 'slow_down'; end if;
  insert into public.join_attempts (user_id) values (auth.uid());
  -- The row lock makes simultaneous joins queue up, so slot B is given once.
  select id into sid from public.sessions
    where invite_token_hash = sha256(convert_to(p_token, 'UTF8')) and expires_at > now() for update;
  if sid is null then return null; end if; -- null keeps the attempt counted
  if exists (select 1 from public.participants where session_id = sid and user_id = auth.uid()) then return sid; end if;
  select count(*) into n from public.participants where session_id = sid;
  if n >= 2 then raise exception 'room_full'; end if;
  insert into public.participants (session_id, user_id, slot, nickname) values (sid, auth.uid(), 'B', trim(p_nickname));
  update public.sessions set status = 'active' where id = sid;
  return sid;
end $$;

create function public.get_state(sid uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me text := public.my_slot(sid); st int; r jsonb;
begin
  select step into st from public.sessions where id = sid;
  select jsonb_build_object(
    'step', st, 'me', me,
    'names', (select jsonb_object_agg(slot, nickname) from public.participants where session_id = sid),
    'ready', coalesce((select jsonb_agg(p.slot) from public.door_ready d join public.participants p using (session_id, user_id)
                where d.session_id = sid and d.step = st), '[]'),
    'submitted', coalesce((select jsonb_agg(p.slot) from public.responses x join public.participants p using (session_id, user_id)
                where x.session_id = sid and x.room = st / 2 and st % 2 = 0), '[]'),
    'words', (select jsonb_strip_nulls(jsonb_build_object('A', word_a, 'B', word_b)) from public.loop_logs where session_id = sid),
    'motion', case when st >= 11 then (select motion from public.loop_logs where session_id = sid) end,
    'keepsake', (select jsonb_build_object('slug', public_slug, 'A', approved_by_a, 'B', approved_by_b)
                 from public.keepsakes where session_id = sid)
  ) into r;
  return r;
end $$;

create function public.set_word(sid uuid, p_word text) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_slot(sid); w text := trim(p_word);
begin
  if char_length(w) not between 1 and 20 or w ~ '\s' then raise exception 'bad_word'; end if;
  if (select step from public.sessions where id = sid) <> 0 then raise exception 'too_late'; end if;
  insert into public.loop_logs (session_id, word_a, word_b)
    values (sid, case when me = 'A' then w end, case when me = 'B' then w end)
  on conflict (session_id) do update set
    word_a = coalesce(excluded.word_a, public.loop_logs.word_a),
    word_b = coalesce(excluded.word_b, public.loop_logs.word_b);
end $$;

create function public.save_motion(sid uuid, p_motion jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.my_slot(sid);
  if octet_length(p_motion::text) > 40000 or jsonb_typeof(p_motion) <> 'object' then raise exception 'bad_motion'; end if;
  update public.loop_logs set motion = p_motion where session_id = sid and motion is null; -- first one wins
end $$;

create function public.mark_ready(sid uuid, p_step int) returns int
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_slot(sid); cur int; n int;
begin
  select step into cur from public.sessions where id = sid for update;
  if cur <> p_step or cur >= 13 then return cur; end if; -- late or repeated calls change nothing
  if cur = 0 and not exists (select 1 from public.loop_logs where session_id = sid
      and case me when 'A' then word_a else word_b end is not null) then raise exception 'word_first'; end if;
  if cur between 2 and 10 and cur % 2 = 0 and not public.both_submitted(sid, cur / 2)
    then raise exception 'answer_first'; end if;
  insert into public.door_ready (session_id, step, user_id) values (sid, cur, auth.uid()) on conflict do nothing;
  select count(*) into n from public.door_ready where session_id = sid and step = cur;
  if n = 2 then
    update public.sessions set step = cur + 1, status = case when cur = 12 then 'done' else status end where id = sid;
    return cur + 1;
  end if;
  return cur;
end $$;

create function public.submit_response(sid uuid, p_room int, p_payload jsonb, p_path text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare size int := octet_length(p_payload::text); t text := p_payload->>'text';
begin
  perform public.my_slot(sid);
  if (select step from public.sessions where id = sid) <> p_room * 2 then raise exception 'wrong_room'; end if;
  if jsonb_typeof(p_payload) <> 'object' then raise exception 'bad_payload'; end if;
  if p_path is not null and (p_room <> 3 or p_path <> sid::text || '/' || auth.uid()::text) then raise exception 'bad_path'; end if;
  if p_room = 1 and (size > 1000 or coalesce(char_length(trim(t)), 0) not between 1 and 80)
  or p_room = 2 and (size > 60000 or coalesce(jsonb_typeof(p_payload->'strokes'), '') <> 'array')
  or p_room = 3 and (size > 4000 or coalesce(jsonb_typeof(p_payload->'peaks'), '') <> 'array'
       or (p_path is null and coalesce(char_length(trim(t)), 0) not between 1 and 140))
  or p_room = 4 and (size > 4000 or coalesce(jsonb_typeof(p_payload->'stars'), '') <> 'array'
       or coalesce(char_length(trim(p_payload->>'name')), 0) not between 1 and 30)
  or p_room = 5 and (size > 2000 or coalesce(char_length(trim(t)), 0) not between 1 and 200)
  then raise exception 'bad_payload'; end if;
  insert into public.responses (session_id, room, user_id, payload, storage_path)
    values (sid, p_room, auth.uid(), p_payload, p_path) on conflict do nothing;
end $$;

create function public.get_responses(sid uuid, p_room int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.my_slot(sid);
  if not public.both_submitted(sid, p_room) then return null; end if;
  return (select jsonb_object_agg(p.slot, r.payload || jsonb_build_object('path', r.storage_path))
    from public.responses r join public.participants p using (session_id, user_id)
    where r.session_id = sid and r.room = p_room);
end $$;

create function public.approve_keepsake(sid uuid, p_design jsonb, p_words boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me text := public.my_slot(sid);
begin
  if (select step from public.sessions where id = sid) <> 13 then raise exception 'too_early'; end if;
  if octet_length(p_design::text) > 4000 then raise exception 'bad_design'; end if;
  insert into public.keepsakes (session_id, public_slug, design)
    values (sid, substr(replace(gen_random_uuid()::text, '-', ''), 1, 20), p_design) on conflict (session_id) do nothing;
  update public.keepsakes set
    approved_by_a = approved_by_a or me = 'A', approved_by_b = approved_by_b or me = 'B',
    words_by_a = case when me = 'A' then p_words else words_by_a end,
    words_by_b = case when me = 'B' then p_words else words_by_b end
  where session_id = sid;
end $$;

create function public.get_keepsake(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('design', k.design, 'words',
      case when k.words_by_a and k.words_by_b then jsonb_build_array(l.word_a, l.word_b) end)
  from public.keepsakes k join public.sessions s on s.id = k.session_id
  left join public.loop_logs l on l.session_id = k.session_id
  where k.public_slug = p_slug and k.approved_by_a and k.approved_by_b and s.expires_at > now();
$$;

create function public.delete_session(sid uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.my_slot(sid);
  delete from public.sessions where id = sid;
end $$;

create function public.server_now() returns double precision
language sql volatile set search_path = '' as $$ select extract(epoch from clock_timestamp()) * 1000 $$;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.is_participant(uuid), public.both_submitted(uuid, int), public.my_slot(uuid),
  public.create_session(text), public.join_session(text, text), public.get_state(uuid), public.set_word(uuid, text),
  public.save_motion(uuid, jsonb), public.mark_ready(uuid, int), public.submit_response(uuid, int, jsonb, text),
  public.get_responses(uuid, int), public.approve_keepsake(uuid, jsonb, boolean), public.delete_session(uuid),
  public.server_now() to authenticated;
grant execute on function public.get_keepsake(text) to anon, authenticated;
