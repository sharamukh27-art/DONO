-- Private realtime channel "session:<id>" for the two participants only.
create function public.topic_session(topic text) returns uuid
language sql immutable set search_path = '' as $$
  select case when topic ~ '^session:[0-9a-f-]{36}$' then substr(topic, 9)::uuid end;
$$;
grant execute on function public.topic_session(text) to authenticated;

create policy dono_listen on realtime.messages for select to authenticated
  using (public.is_participant(public.topic_session(realtime.topic())));
create policy dono_send on realtime.messages for insert to authenticated
  with check (public.is_participant(public.topic_session(realtime.topic())));

-- Private bucket. Path: <session id>/<user id>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('echoes', 'echoes', false, 1000000, array['audio/webm','audio/mp4','audio/ogg'])
on conflict (id) do nothing;

create function public.echo_session(path text) returns uuid
language sql immutable set search_path = '' as $$
  select case when path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$' then split_part(path, '/', 1)::uuid end;
$$;
grant execute on function public.echo_session(text) to authenticated;

create policy echo_write on storage.objects for insert to authenticated with check (
  bucket_id = 'echoes' and public.is_participant(public.echo_session(name))
  and split_part(name, '/', 2) = auth.uid()::text);
create policy echo_read on storage.objects for select to authenticated using (
  bucket_id = 'echoes' and public.is_participant(public.echo_session(name))
  and (split_part(name, '/', 2) = auth.uid()::text or public.both_submitted(public.echo_session(name), 3)));
create policy echo_delete on storage.objects for delete to authenticated using (
  bucket_id = 'echoes' and public.is_participant(public.echo_session(name)));

-- The cleanup job runs as service_role.
grant select, delete on public.sessions, public.join_attempts to service_role;
