import Anthropic from "@anthropic-ai/sdk";

// Claude من Anthropic. الافتراضي Haiku 5.5: أرخص نموذج عندهم، ويكفي لتنسيق السيرة والتقارير.
// effort منخفض عشان يفكّر أقل ويصرف توكنات أقل. السعر: ‎$0.10 إدخال و‎$0.50 إخراج لكل مليون توكن.
export const DEFAULT_MODEL = "claude-haiku-5-5";

let cached = { key: "", client: null };
function clientFor(apiKey) {
  if (cached.key !== apiKey) cached = { key: apiKey, client: new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 }) };
  return cached.client;
}

// يرجّع نص JSON خام من Claude
export async function generate(cfg, { system, user, maxTokens = 4096 }) {
  const response = await clientFor(cfg.apiKey).messages.create({
    model: cfg.model || DEFAULT_MODEL,
    max_tokens: maxTokens,
    output_config: { effort: "low" },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (response.stop_reason === "refusal") throw new Error("Claude رفض الطلب");
  if (response.stop_reason === "max_tokens") throw new Error("الرد أطول من الحد");
  return response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

export async function test(cfg) {
  try {
    const text = await generate(cfg, { system: 'Reply only with JSON: {"ok":true}', user: "ping", maxTokens: 512 });
    if (!/ok/i.test(text)) throw new Error("رد غير متوقع من Claude");
    return "Claude يرد بنجاح";
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error("المفتاح غير صحيح");
    if (error instanceof Anthropic.PermissionDeniedError) throw new Error("المفتاح ما عنده صلاحية على هذا النموذج");
    if (error instanceof Anthropic.NotFoundError) throw new Error("اسم النموذج غير موجود");
    if (error instanceof Anthropic.RateLimitError) throw new Error("وصلت حد الطلبات أو الرصيد خلص");
    if (error instanceof Anthropic.APIError) throw new Error(`خطأ من Anthropic (${error.status ?? "اتصال"})`);
    throw error;
  }
}
