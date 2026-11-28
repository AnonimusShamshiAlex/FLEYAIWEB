// Необязательный прокси: сайт -> /api/p/... -> ИИ-провайдер.
// Переменные окружения Netlify (Site settings -> Environment variables):
//   FLEY_UPSTREAM     база API провайдера, по умолчанию https://api.groq.com/openai/v1
//   FLEY_API_KEY      ваш секретный ключ (необязательно: без него берётся ключ из браузера посетителя)
//   FLEY_ACCESS_CODE  код доступа; ОБЯЗАТЕЛЕН, если задан FLEY_API_KEY (иначе чужие потратят ваш ключ)
const ALLOWED = /^\/(chat\/completions|audio\/transcriptions|audio\/speech|models)$/;

export default async (req) => {
  const env = (k) => (globalThis.Netlify?.env?.get(k) ?? process.env[k] ?? "");
  const base = (env("FLEY_UPSTREAM") || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const serverKey = env("FLEY_API_KEY");
  const code = env("FLEY_ACCESS_CODE");
  if (serverKey && !code) return new Response("Задан FLEY_API_KEY без FLEY_ACCESS_CODE: прокси отключён из соображений безопасности.", { status: 503 });
  if (code && req.headers.get("x-fley-code") !== code) return new Response("Неверный код доступа", { status: 403 });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/p/, "");
  if (!ALLOWED.test(path)) return new Response("Not found", { status: 404 });

  const key = serverKey || (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const headers = new Headers({ authorization: "Bearer " + key });
  const ct = req.headers.get("content-type");
  if (ct) headers.set("content-type", ct);

  const init = { method: req.method, headers };
  if (req.method !== "GET" && req.method !== "HEAD") { init.body = req.body; init.duplex = "half"; }
  const r = await fetch(base + path + url.search, init);
  return new Response(r.body, {
    status: r.status,
    headers: { "content-type": r.headers.get("content-type") || "application/json", "cache-control": "no-store" },
  });
};

export const config = { path: "/api/p/*" };
