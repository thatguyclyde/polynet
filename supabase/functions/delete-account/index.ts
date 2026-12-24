// Permanently deletes the signed-in person's account.
// Called from Profile > Settings > Account > Delete Account.
//
// The app can only flag a profile; removing someone's login (and their data)
// needs the service-role key, which must never reach the browser. So this
// function does it on the server, for the caller only.
//
// Deploy:  supabase functions deploy delete-account
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

// Used only to check the password. It keeps nothing, so checking never signs
// anyone in or out on the phone.
const verifier = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_ANON_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const BUCKETS = ["avatars", "post-images", "marketplace-images"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Who is asking? Only ever the person's own account.
  const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
  if (!token) return json({ error: "Not signed in" }, 401);
  const { data: { user }, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !user) return json({ error: "Not signed in" }, 401);
  const uid = user.id;

  // The password must be right, checked here on the server.
  const body = await req.json().catch(() => ({}));
  const password = String(body?.password ?? "");
  if (!password) return json({ error: "wrong_password" }, 400);
  const { error: pwErr } = await verifier.auth.signInWithPassword({ email: user.email!, password });
  if (pwErr) {
    const m = (pwErr.message ?? "").toLowerCase();
    const limited = (pwErr.code ?? "").includes("rate_limit") || m.includes("rate limit") || m.includes("too many");
    return json({ error: limited ? "rate_limited" : "wrong_password" }, limited ? 429 : 400);
  }

  // The founder / admin accounts can't be deleted from the app.
  const { data: profile } = await admin.from("profiles").select("is_admin").eq("id", uid).maybeSingle();
  if (profile?.is_admin) {
    return json({ error: "Admin accounts can't be deleted from the app." }, 403);
  }

  // 1) Their rows, in one transaction: all removed, or none.
  const { error: dataErr } = await admin.rpc("polynet_delete_user_data", { p_uid: uid });
  if (dataErr) {
    console.error("Could not delete data:", dataErr.message);
    return json({ error: "Could not delete the account. Please try again." }, 500);
  }

  // 2) Their uploaded files. On failure, keep the login so they can retry.
  for (const bucket of BUCKETS) {
    for (;;) {
      const { data: files, error: listErr } = await admin.storage.from(bucket).list(uid, { limit: 100 });
      if (listErr) {
        console.error(`Could not list ${bucket}:`, listErr.message);
        return json({ error: "Could not delete the account. Please try again." }, 500);
      }
      if (!files || files.length === 0) break;
      const { data: removed, error: removeErr } = await admin.storage
        .from(bucket).remove(files.map((f) => `${uid}/${f.name}`));
      if (removeErr || !removed?.length) {
        console.error(`Could not clear ${bucket}:`, removeErr?.message);
        return json({ error: "Could not delete the account. Please try again." }, 500);
      }
    }
  }

  // 3) Their login. Without this they could still sign in.
  const { error: deleteErr } = await admin.auth.admin.deleteUser(uid);
  if (deleteErr) {
    console.error("Could not delete auth user:", deleteErr.message);
    return json({ error: "Could not delete the account." }, 500);
  }

  return json({ ok: true });
});
