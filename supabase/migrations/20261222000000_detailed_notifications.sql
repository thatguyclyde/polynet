-- Detailed notifications. The database is now the ONLY thing that creates
-- like / comment / message notifications, with the details filled in.
-- Safe to run more than once.

create or replace function notif_snippet(t text, n int default 90)
returns text language sql immutable as $$
  select case when length(s) > n then rtrim(left(s, n)) || '…' else s end
  from (select btrim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')) as s) x
$$;

create or replace function notify_on_like_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare _author uuid; _caption text; _others int;
begin
  select author_id, content into _author, _caption from feed_posts where id = new.post_id;
  if _author is null or _author = new.user_id then return new; end if;

  -- like, unlike, like again must not alert twice
  if exists (select 1 from notifications
             where user_id = _author and type = 'like' and source_user_id = new.user_id
               and source_id = new.post_id and not read) then
    return new;
  end if;

  select count(*) into _others from post_likes
  where post_id = new.post_id and user_id not in (new.user_id, _author);

  insert into notifications (user_id, type, content, source_user_id, source_type, source_id, metadata)
  values (_author, 'like', notif_snippet(_caption), new.user_id, 'feed_post', new.post_id,
          jsonb_build_object('post_id', new.post_id, 'others', _others));
  return new;
exception when others then
  raise warning 'notify_on_like_insert: %', sqlerrm;
  return new;
end $$;

create or replace function notify_on_comment_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare _author uuid; _caption text;
begin
  select author_id, content into _author, _caption from feed_posts where id = new.post_id;
  if _author is null or _author = new.author_id then return new; end if;

  insert into notifications (user_id, type, content, source_user_id, source_type, source_id, metadata)
  values (_author, 'comment', notif_snippet(new.content), new.author_id, 'feed_post', new.post_id,
          jsonb_build_object('post_id', new.post_id, 'comment_id', new.id,
                             'post_snippet', notif_snippet(_caption, 40)));
  return new;
exception when others then
  raise warning 'notify_on_comment_insert: %', sqlerrm;
  return new;
end $$;

create or replace function notify_on_chat_message_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record; _recipient uuid;
begin
  select buyer_id, seller_id, status into c from conversations where id = new.conversation_id;
  _recipient := case when c.buyer_id = new.sender_id then c.seller_id else c.buyer_id end;
  if _recipient is null or _recipient = new.sender_id then return new; end if;

  insert into notifications (user_id, type, content, source_user_id, source_type, source_id, metadata)
  values (_recipient, 'message', notif_snippet(new.content), new.sender_id, 'chat_message', new.id,
          jsonb_build_object(
            'conversation_id', new.conversation_id,
            'listing_title', new.ref_listing_title,
            'is_request', coalesce(c.status = 'pending' and new.sender_id = c.buyer_id, false)));
  return new;
exception when others then
  raise warning 'notify_on_chat_message_insert: %', sqlerrm;
  return new;
end $$;

drop trigger if exists trg_notify_on_like_insert on post_likes;
create trigger trg_notify_on_like_insert after insert on post_likes
  for each row execute function notify_on_like_insert();
drop trigger if exists trg_notify_on_comment_insert on feed_comments;
create trigger trg_notify_on_comment_insert after insert on feed_comments
  for each row execute function notify_on_comment_insert();
drop trigger if exists trg_notify_on_chat_message_insert on chat_messages;
create trigger trg_notify_on_chat_message_insert after insert on chat_messages
  for each row execute function notify_on_chat_message_insert();

-- The old direct push for chat messages would double-alert.
drop trigger if exists trg_notify_on_new_chat_message on chat_messages;

-- Users can no longer write notifications for other people from the browser.
drop policy if exists "Authenticated users can insert notifications" on notifications;
