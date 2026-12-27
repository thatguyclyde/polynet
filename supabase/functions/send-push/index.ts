// Sends a lock-screen push whenever a row is added to `notifications`.
// Triggered by a Supabase Database Webhook (see README.md), so every kind of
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
  // The weekly profile-views count stays in the bell only.
  if (n.metadata?.profile_views) return new Response("skipped", { status: 200 });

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
      .select("full_name, is_admin, admin_title")
      .eq("id", n.source_user_id)
      .maybeSingle();
    actor = (person?.is_admin && person.admin_title) || person?.full_name || null;
  }
  const who = actor ?? "Someone";

  const meta = n.metadata ?? {};
  const postId = meta.post_id ?? n.source_id ?? null;
  const raw = String(n.content ?? "").slice(0, 140);
  // Older triggers stored generic sentences; never quote those.
  const text = /^(Someone |You have a new)/.test(raw) ? "" : raw;

  let title = "PolyNet";
  let body = raw;
  let url = "/";
  let tag = n.type ?? "update";

  if (n.type === "message") {
    if (meta.listing_title) {
      title = `${who} asked about ${meta.listing_title}`;
      body = text || "Tap to see the item and reply";
    } else if (meta.is_request) {
      title = `New message request from ${who}`;
      body = text || "Tap to accept or decline";
    } else {
      title = actor ?? "New message";
      body = text || "Sent you a message";
    }
    // One alert per sender, so messages from different people never merge.
    tag = `chat-${n.source_user_id ?? "unknown"}`;
    if (n.source_user_id) {
      url = `/?chat=${n.source_user_id}&name=${encodeURIComponent(actor ?? "")}`;
    }
  } else if (meta.help_skill) {
    title = `${who} needs help: ${meta.help_skill}`;
    body = text ? `“${text}”` : "Tap to see the request";
    if (postId) { url = `/#post-${postId}`; tag = `help-${postId}`; }
  } else if (n.type === "like") {
    const others = Number(meta.others) || 0;
    const more = others > 0 ? ` and ${others} ${others === 1 ? "other" : "others"}` : "";
    title = `${who}${more} liked your post`;
    body = text ? `“${text}”` : "Tap to see your post";
    if (postId) { url = `/#post-${postId}`; tag = `like-${postId}`; }
  } else if (n.type === "comment") {
    title = `${who} commented on your post`;
    body = text ? `“${text}”` : "Tap to read the comment";
    if (meta.post_snippet) body += `\nOn: ${meta.post_snippet}`;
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
  let failed = 0;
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
        const { error: deleteError } = await supabase
          .from("push_subscriptions")
          .delete()
          .eq("id", s.id);
        if (deleteError) console.error("Could not remove expired subscription:", deleteError.message);
      } else {
        failed++;
        console.error("Push failed:", code, (e as Error).message);
      }
    }
  }));

  return new Response(`sent ${sent}/${subs.length}; failed ${failed}`, {
    status: failed > 0 ? 502 : 200,
  });
});
