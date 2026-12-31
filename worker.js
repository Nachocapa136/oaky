import { DurableObject } from "cloudflare:workers";

const DEFAULTS = {
  name: "Lomitería Oaky's", slogan: "Lomitos, hamburguesas y más", whatsapp: "5493513944337",
  address: "", hours: "", notice: "", open: true, closedText: "Ahora estamos cerrados",
  accent: "#ffb400", accent2: "#e5391f", bg: "#14100e",
  delivery: true, pickup: true, deliveryCost: 0, showDeliveryCost: false,
  payments: "Efectivo, Transferencia",
  msgStart: "¡Hola Oaky's! 👋 Quiero hacer este pedido:", msgEnd: "¡Muchas gracias!",
  logo: "/logo.png",
  categories: [
    { id: "lomitos", name: "Lomitos", icon: "🥪" },
    { id: "hamburguesas", name: "Hamburguesas", icon: "🍔" },
    { id: "pizzas", name: "Pizzas", icon: "🍕" },
    { id: "bebidas", name: "Bebidas", icon: "🥤" }
  ],
  products: [
    { id: "e1", cat: "lomitos", name: "Lomito (ejemplo)", desc: "Editalo desde el panel", price: 0, img: "", on: true },
    { id: "e2", cat: "hamburguesas", name: "Hamburguesa (ejemplo)", desc: "Editala desde el panel", price: 0, img: "", on: true }
  ]
};

export class Store extends DurableObject {
  async getData() { return (await this.ctx.storage.get("data")) || DEFAULTS; }
  async setData(d) { await this.ctx.storage.put("data", d); }
  async getImg(id) { return await this.ctx.storage.get("img:" + id); }
  async setImg(id, v) { await this.ctx.storage.put("img:" + id, v); }
  // Frena los intentos de adivinar la contraseña: 10 errores cada 15 minutos por IP
  async allowed(ip) { const f = await this.ctx.storage.get("fail:" + ip); return !f || Date.now() - f.t > 9e5 || f.n < 10; }
  async failed(ip) {
    const f = await this.ctx.storage.get("fail:" + ip);
    const fresh = !f || Date.now() - f.t > 9e5;
    await this.ctx.storage.put("fail:" + ip, { n: fresh ? 1 : f.n + 1, t: fresh ? Date.now() : f.t });
  }
}

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), p = url.pathname;
    const store = env.STORE.get(env.STORE.idFromName("oakys"));

    if (p === "/api/data" && req.method === "GET") return json(await store.getData());

    if (p.startsWith("/img/")) {
      const v = await store.getImg(p.slice(5));
      if (!v) return new Response("No existe", { status: 404 });
      const bytes = Uint8Array.from(atob(v), c => c.charCodeAt(0));
      return new Response(bytes, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }

    if (p.startsWith("/api/") && req.method === "POST") {
      if (!env.ADMIN_PASSWORD) return json({ error: "Falta crear el secreto ADMIN_PASSWORD en Cloudflare" }, 500);
      const ip = req.headers.get("cf-connecting-ip") || "local";
      if (!(await store.allowed(ip))) return json({ error: "Demasiados intentos. Esperá 15 minutos." }, 429);
      let pass = "";
      try { pass = decodeURIComponent(req.headers.get("x-pass") || ""); } catch {}
      if (pass !== env.ADMIN_PASSWORD) { await store.failed(ip); return json({ error: "Contraseña incorrecta" }, 401); }

      if (p === "/api/login") return json({ ok: true });
      const body = await req.json().catch(() => null);
      if (p === "/api/data") {
        if (!body || !Array.isArray(body.products) || !Array.isArray(body.categories)) return json({ error: "Datos inválidos" }, 400);
        await store.setData(body);
        return json({ ok: true });
      }
      if (p === "/api/img") {
        const b64 = String(body?.data || "").split(",")[1];
        if (!b64 || b64.length > 900000) return json({ error: "Imagen inválida o muy grande" }, 400);
        const id = crypto.randomUUID();
        await store.setImg(id, b64);
        return json({ url: "/img/" + id });
      }
      return json({ error: "No existe" }, 404);
    }
    return env.ASSETS.fetch(req);
  }
};
