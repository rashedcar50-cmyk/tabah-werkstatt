// Only a signed-in Tabah Werkstatt user may have a picture read (review 14.12.2026, H24). The app sends the user's
// session token in the request body (userToken); the public key alone is not enough. The count lives in the database:
// 5 pictures in a trial, 300 different ones per month and workshop, the same picture at most 5 times (function
// consume_ocr, migrations 0019, 0041, 0045, 0047). One file for all five functions that read pictures.
export async function gate(req: Request, body: any, cors: Record<string, string>): Promise<Response | null> {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const out = (status: number, error: string) =>
    new Response(JSON.stringify({ error }), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const header = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const tokens = [body && body.userToken, header];
  let uid = "";
  for (const token of tokens) {
    if (typeof token !== "string" || token.length < 20 || token === anon) continue;
    try {
      const r = await fetch(url + "/auth/v1/user", {
        headers: { apikey: anon, Authorization: "Bearer " + token },
      });
      if (r.ok) {
        const user = await r.json();
        if (user && user.id) { uid = String(user.id); break; }
      }
    } catch (_e) {
      // not reachable: treated as not signed in
    }
  }
  if (!uid) return out(401, "auth");
  if (!service) return out(503, "not_configured");
  try {
    const img = String((body && body.image) || "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(img));
    const hash = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
    const r = await fetch(url + "/rest/v1/rpc/consume_ocr", {
      method: "POST",
      headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
      // The workshop that is open on the device pays for the picture (review A2/A3, B06).
      body: JSON.stringify({ p_user: uid, p_hash: hash, p_company: typeof body?.companyId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.companyId) ? body.companyId : null }),
    });
    if (!r.ok) return out(503, "gate");
    const verdict = String(await r.json());
    if (verdict === "ok") return null;
    return out(verdict === "denied" ? 401 : 403, verdict === "denied" ? "auth" : verdict);
  } catch (_e) {
    return out(503, "gate");
  }
}
