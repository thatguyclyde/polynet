// Sends a lock-screen push whenever a row is added to `notifications`.
// Triggered by a Supabase Database Webhook (see SETUP.md), so every kind of
// notification the app already creates (messages, likes, comments...) is covered.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

webpush.setVapidDetails(
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@polynet.co.zw",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!,
);

const GENERIC_MESSAGE = "You have a new message";

Deno.serve(async (req) => {
  // Only our own webhook may call this.
  if (req.headers.get("x-webhook-secret") !== Deno.env.get("PUSH_WEBHOOK_SECRET")) {
    return new Response("unauthorized", { status: 401 });
  }

  const payload = await req.json().catch(() => null);
  const n = payload?.record;
  if (!n) return new Response("no record", { status: 200 });

  // "Your report was submitted" is only for the in-app list, not the lock screen.
  if (n.type === "report") return new Response("skipped", { status: 200 });

  // The person the notification is for.
  const userId = n.user_id ?? n.recipient_id ?? n.receiver_id;
  if (!userId) {
    console.log("No recipient column found. Columns seen:", Object.keys(n));
    return new Response("no recipient", { status: 200 });
  }

  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);
  if (error) {
    console.error("Could not load subscriptions:", error.message);
    return new Response("db error", { status: 500 });
  }
  if (!subs || subs.length === 0) return new Response("no devices", { status: 200 });

  // Who caused it (the person who liked, commented or messaged).
  let actor: string | null = null;
  if (n.source_user_id) {
    const { data: person } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", n.source_user_id)
      .maybeSingle();
    actor = person?.full_name || null;
  }
  const who = actor ?? "Someone";

  const postId = n.metadata?.post_id ?? n.source_id ?? null;
  const content = String(n.content ?? "").slice(0, 140);

  let title = "PolyNet";
  let body = content;
  let url = "/";
  let tag = n.type ?? "update";

  if (n.type === "message") {
    title = actor ?? "New message";
    body = !content || content === GENERIC_MESSAGE ? "Sent you a message" : content;
    // One alert per sender, so messages from different people never merge.
    tag = `chat-${n.source_user_id ?? "unknown"}`;
    if (n.source_user_id) {
      url = `/?chat=${n.source_user_id}&name=${encodeURIComponent(actor ?? "")}`;
    }
  } else if (n.type === "like") {
    title = "New like";
    body = `${who} liked your post`;
    if (postId) { url = `/#post-${postId}`; tag = `like-${postId}`; }
  } else if (n.type === "comment") {
    title = "New comment";
    body = `${who} commented on your post`;
    if (postId) { url = `/#post-${postId}`; tag = `comment-${postId}`; }
  }

  const message = JSON.stringify({
    title,
    body,
    url,
    tag,
    type: n.type ?? "update",
    actor_name: actor ?? undefined,
  });

  let sent = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        message,
        { TTL: 3600, urgency: "high" },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // 404/410 = the phone removed its subscription: clean it up.
      if (code === 404 || code === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", s.id);
      } else {
        console.error("Push failed:", code, (e as Error).message);
      }
    }
  }));

  return new Response(`sent ${sent}/${subs.length}`, { status: 200 });
});
