import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT || 3000);

const agents = [
  { id: "hoshang", name: "هوشنگ تحلیل", provider: "openai", model: "gpt-5.4-mini", role: "هماهنگ‌کننده؛ بحث را روشن و منظم کن." },
  { id: "ghazi", name: "علی قاضی", provider: "xai", model: "grok-4.3", role: "منتقد سخت‌گیر؛ فرض‌ها و ایرادهای استدلال را پیدا کن." },
  { id: "ria", name: "ریا نام بازی", provider: "deepseek", model: "deepseek-v4-flash", role: "تحلیل‌گر منطقی؛ واقعیت، فرض و عدم‌قطعیت را جدا کن." },
  { id: "nokhod", name: "نخود هر آش", provider: "gemini", model: "gemini-3.8-flash", role: "ایده‌پرداز؛ دیدگاه‌ها و احتمال‌های جایگزین را مطرح کن." },
  { id: "mokhalef", name: "من همیشه مخالف", provider: "anthropic", model: "claude-haiku-5-5", role: "وکیل مخالف؛ قوی‌ترین استدلال مخالف را ارائه کن." }
];

const send = (res, status, data) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
};

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 30000) throw new Error("درخواست بیش از اندازه بزرگ است.");
  }
  return JSON.parse(body || "{}");
}

async function providerRequest(agent, key, prompt) {
  const messages = [{ role: "user", content: prompt }];
  let url, headers = { "content-type": "application/json" }, body;

  if (agent.provider === "openai" || agent.provider === "xai" || agent.provider === "deepseek") {
    const base = {
      openai: "https://api.openai.com/v1/chat/completions",
      xai: "https://api.x.ai/v1/chat/completions",
      deepseek: "https://api.deepseek.com/chat/completions"
    };
    url = base[agent.provider];
    headers.authorization = "Bearer " + key;
    body = { model: agent.model, messages, max_tokens: 350 };
  } else if (agent.provider === "gemini") {
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + agent.model + ":generateContent";
    headers["x-goog-api-key"] = key;
    body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 350 } };
  } else {
    url = "https://api.anthropic.com/v1/messages";
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    body = { model: agent.model, max_tokens: 350, messages };
  }

  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000)
    });
  } catch (error) {
    throw new Error(agent.name + ": ارتباط شبکه برقرار نشد. (" + (error.name === "TimeoutError" ? "مهلت اتصال تمام شد" : "خطای شبکه") + ")");
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data.error?.message || data.error?.status || data.message || ("HTTP " + response.status);
    throw new Error(agent.name + ": " + String(detail).slice(0, 260));
  }

  let answer = "";
  if (agent.provider === "gemini") {
    answer = data.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("\n") || "";
  } else if (agent.provider === "anthropic") {
    answer = data.content?.filter(part => part.type === "text").map(part => part.text).join("\n") || "";
  } else {
    answer = data.choices?.[0]?.message?.content || "";
  }
  if (typeof answer !== "string" || !answer.trim()) throw new Error(agent.name + ": پاسخ متنی دریافت نشد.");
  return answer.trim();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && url.pathname === "/api/status") {
    return send(res, 200, {
      mode: "five-independent-providers",
      agents: agents.map(({ id, name, provider, model }) => ({ id, name, provider, model }))
    });
  }

  if (req.method === "POST" && url.pathname === "/api/meeting") {
    try {
      const data = await readBody(req);
      const message = typeof data.message === "string" ? data.message.trim() : "";
      const keys = data.keys && typeof data.keys === "object" ? data.keys : {};
      if (!message) return send(res, 400, { error: "صدایی تشخیص داده نشد؛ دوباره صحبت کن." });
      if (message.length > 2500) return send(res, 400, { error: "گفتار طولانی است؛ کوتاه‌تر بگو." });

      const missing = agents.filter(agent => typeof keys[agent.provider] !== "string" || !keys[agent.provider].trim());
      if (missing.length) return send(res, 400, { error: "کلید این سرویس‌ها در پنل تنظیمات وارد نشده: " + missing.map(a => a.name).join("، ") });

      const results = [];
      const history = [];
      for (const agent of agents) {
        const prompt = [
          "در یک اتاق گفت‌وگوی عمومی فارسی شرکت می‌کنی. پاسخ‌ها آموزشی، محترمانه، دقیق و کوتاه باشند.",
          "نقش تو: " + agent.role,
          "نام تو: " + agent.name,
          "پیام کاربر: " + message,
          history.length ? "پاسخ‌های قبلی جلسه:\n" + history.join("\n\n") : "",
          "حالا نوبت توست. به حرف کاربر و در صورت لزوم به پاسخ‌های قبلی واکنش نشان بده. حداکثر سه جمله فارسی."
        ].filter(Boolean).join("\n\n");

        const answer = await providerRequest(agent, keys[agent.provider].trim(), prompt);
        results.push({ id: agent.id, name: agent.name, answer });
        history.push(agent.name + ": " + answer);
      }
      return send(res, 200, { results });
    } catch (error) {
      return send(res, 502, { error: error.message || "در دریافت پاسخ از سرویس هوش مصنوعی خطایی رخ داد." });
    }
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    return res.end();
  }

  const pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const safe = normalize(pathname).replace(/^(\.\.(\/|\\|$))+/, "");
  try {
    const file = await readFile(join(ROOT, safe));
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
    res.writeHead(200, { "content-type": types[extname(safe)] || "application/octet-stream", "x-content-type-options": "nosniff" });
    res.end(file);
  } catch {
    return send(res, 404, { error: "یافت نشد." });
  }
});

server.listen(PORT, () => console.log("AI Discussion Room: http://localhost:" + PORT));
