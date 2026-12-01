// API de datos del panel: /api/c/<coleccion>[/<id>]
// Protegida por Cloudflare Access: cada petición debe traer un JWT válido de Access.
const COLS = new Set(["leads", "ventas", "config"]);
const ID = /^[A-Za-z0-9_-]{1,64}$/;

let certCache = { at: 0, keys: [] };
let tableReady = false;

function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), c => c.charCodeAt(0));
}

async function verifyAccess(request, env) {
  if (env.DEV_BYPASS === "1") return true; // solo en desarrollo local (.dev.vars)
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD) return false;
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return false;
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  if (Date.now() - certCache.at > 3600_000 || !certCache.keys.some(k => k.kid === header.kid)) {
    const r = await fetch(`https://${env.TEAM_DOMAIN}/cdn-cgi/access/certs`);
    certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = certCache.keys.find(k => k.kid === header.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s), new TextEncoder().encode(h + "." + p));
  if (!ok) return false;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.POLICY_AUD)) return false;
  if (payload.exp && payload.exp * 1000 < Date.now()) return false;
  if (env.ALLOWED_EMAILS) {
    const list = env.ALLOWED_EMAILS.toLowerCase().split(",").map(x => x.trim());
    if (!list.includes(String(payload.email || "").toLowerCase())) return false;
  }
  return true;
}

const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function onRequest({ request, env, params }) {
  if (!(await verifyAccess(request, env))) return json({ error: "no_autorizado" }, 401);
  if (!tableReady) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS docs (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY (col, id))").run();
    tableReady = true;
  }
  const path = params.path || [];
  if (path[0] !== "c" || !COLS.has(path[1])) return json({ error: "ruta_invalida" }, 404);
  const col = path[1], id = path[2];
  if (id !== undefined && !ID.test(id)) return json({ error: "id_invalido" }, 400);

  if (request.method === "GET" && id === undefined) {
    const { results } = await env.DB.prepare("SELECT id, data FROM docs WHERE col = ?").bind(col).all();
    return json(results.map(r => ({ id: r.id, data: JSON.parse(r.data) })));
  }
  if (request.method === "PUT" && id) {
    const body = await request.text();
    if (body.length > 200_000) return json({ error: "muy_grande" }, 413);
    let obj; try { obj = JSON.parse(body); } catch { return json({ error: "json_invalido" }, 400); }
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return json({ error: "json_invalido" }, 400);
    await env.DB.prepare("INSERT INTO docs (col, id, data, updated) VALUES (?, ?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data, updated = excluded.updated")
      .bind(col, id, JSON.stringify(obj), Date.now()).run();
    return json({ ok: true });
  }
  if (request.method === "DELETE" && id) {
    await env.DB.prepare("DELETE FROM docs WHERE col = ? AND id = ?").bind(col, id).run();
    return json({ ok: true });
  }
  return json({ error: "metodo_no_permitido" }, 405);
}
