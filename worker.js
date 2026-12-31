import { DurableObject } from "cloudflare:workers";

const DEFAULTS = {
  name: "Lomitería Oaky's", slogan: "Sabor casero en cada bocado", whatsapp: "5493513944337",
  instagram: "", address: "", hours: "", notice: "",
  autoSchedule: true, openTime: "20:30", closeTime: "01:30", deliveryUntil: "01:00", closedDays: [2], // 0 = domingo, 2 = martes
  open: true, closedText: "Ahora estamos cerrados",
  accent: "#ffb400", accent2: "#e5391f", bg: "#14100e",
  delivery: true, pickup: true, deliveryCost: 0, showDeliveryCost: false,
  payments: "Efectivo, Transferencia",
  msgStart: "¡Hola Oaky's! Quiero hacer este pedido:", msgEnd: "¡Muchas gracias!",
  logo: "/logo.png",
  categories: [
    { id: "lomitos", name: "Lomitos", icon: "🥪" },
    { id: "hamburguesas", name: "Hamburguesas", icon: "🍔" },
    { id: "papas", name: "Papas", icon: "🍟" },
    { id: "adicionales", name: "Adicionales", icon: "➕" }
  ],
  products: [
    {"id": "p1", "cat": "lomitos", "name": "Lomo super", "desc": "Lomo super + papas · 30 cm. Mayonesa y salsa golf, lechuga y tomate, queso, jamón, huevo y chimi.", "price": 18000, "img": "/fotos/super.jpg", "on": true},
    {"id": "p2", "cat": "lomitos", "name": "Lomo tradicional", "desc": "Lomo tradicional + papas. Mayonesa y salsa golf, lechuga y tomate, queso, huevo y chimi.", "price": 16000, "img": "/fotos/tradicional.jpg", "on": true},
    {"id": "p3", "cat": "lomitos", "name": "Lomo cheddar bacon", "desc": "Aderezos, lechuga y tomate, cheddar, jamón, huevo, bacon ahumado y chimi.", "price": 20000, "img": "/fotos/cheddar.jpg", "on": true},
    {"id": "p4", "cat": "lomitos", "name": "Lomo Mexicano", "desc": "Mayonesa, lechuga y tomate, queso pategrás, jamón, cebolla morada, salsa picante, ajíes y morrón.", "price": 20000, "img": "/fotos/mexicano.jpg", "on": true},
    {"id": "p7", "cat": "lomitos", "name": "Lomo vegetariano", "desc": "Lomo vegetariano de 30 cm con papas. Aderezo, huevo, queso, chimi y cebollita morada.", "price": 12000, "img": "/fotos/vegetariano.jpg", "on": true},
    {"id": "p6", "cat": "hamburguesas", "name": "Hamburguesa gourmet + papas", "desc": "Pan brioche, mayonesa, ketchup, lechuga y tomate. Doble carne y cheddar. Opcional: cebolla morada.", "price": 12000, "img": "/fotos/hamburguesa.jpg", "on": true},
    {"id": "a1", "cat": "adicionales", "name": "Adicional bacon (hamburguesa)", "desc": "", "price": 1500, "img": "", "on": true},
    {"id": "a2", "cat": "adicionales", "name": "Adicional huevo (hamburguesa)", "desc": "", "price": 1500, "img": "", "on": true},
    {"id": "a3", "cat": "adicionales", "name": "Adicional doble cheddar (hamburguesa)", "desc": "", "price": 1500, "img": "", "on": true},
    {"id": "p5", "cat": "papas", "name": "Papas con cheddar bacon y cebollita", "desc": "Papas con cheddar y bacon. Podés agregarle cebolla de verdeo también.", "price": 9000, "img": "/fotos/papas.jpg", "on": true}
  ]
};

export class Store extends DurableObject {
  async getData() { return { ...DEFAULTS, ...(await this.ctx.storage.get("data")) }; }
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
