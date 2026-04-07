const { safeJsonParse } = require("../../http");

const USD_PER_AUD = 0.7088;
const AUD_PER_USD = 1 / USD_PER_AUD;

const WINDOW_RANGES = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

const OPENAI_PRICING = [
  { match: /^gpt-5\.2-pro/i, input: 21.0, output: 168.0 },
  { match: /^gpt-5\.2/i, input: 1.75, output: 14.0 },
  { match: /^gpt-5\.1/i, input: 1.25, output: 10.0 },
  { match: /^gpt-5(-chat-latest|$)/i, input: 1.25, output: 10.0 },
  { match: /^gpt-5-mini/i, input: 0.25, output: 2.0 },
  { match: /^gpt-5-nano/i, input: 0.05, output: 0.4 },
  { match: /^gpt-4\.1-mini/i, input: 0.4, output: 1.6 },
  { match: /^gpt-4\.1-nano/i, input: 0.1, output: 0.4 },
  { match: /^gpt-4\.1/i, input: 2.0, output: 8.0 },
  { match: /^gpt-4o-mini/i, input: 0.15, output: 0.6 },
  { match: /^gpt-4o/i, input: 2.5, output: 10.0 },
  { match: /^o4-mini/i, input: 1.1, output: 4.4 },
  { match: /^o3-mini/i, input: 1.1, output: 4.4 },
  { match: /^o3/i, input: 2.0, output: 8.0 },
  { match: /^o1-mini/i, input: 1.1, output: 4.4 },
  { match: /^o1-pro/i, input: 150.0, output: 600.0 },
  { match: /^o1/i, input: 15.0, output: 60.0 },
  { match: /^gpt-4-turbo/i, input: 10.0, output: 30.0 },
  { match: /^gpt-4-32k/i, input: 60.0, output: 120.0 },
  { match: /^gpt-4/i, input: 30.0, output: 60.0 },
  { match: /^gpt-3\.5-turbo-16k/i, input: 3.0, output: 4.0 },
  { match: /^gpt-3\.5-turbo/i, input: 0.5, output: 1.5 },
];

const ANTHROPIC_PRICING = [
  { match: /^claude-opus-4\.1/i, input: 15.0, output: 75.0 },
  { match: /^claude-opus-4/i, input: 15.0, output: 75.0 },
  { match: /^claude-sonnet-4/i, input: 3.0, output: 15.0 },
  { match: /^claude-3-7-sonnet/i, input: 3.0, output: 15.0 },
  { match: /^claude-3-5-sonnet/i, input: 3.0, output: 15.0 },
  { match: /^claude-3-5-haiku/i, input: 0.8, output: 4.0 },
  { match: /^claude-3-opus/i, input: 15.0, output: 75.0 },
  { match: /^claude-3-sonnet/i, input: 3.0, output: 15.0 },
  { match: /^claude-3-haiku/i, input: 0.25, output: 1.25 },
];

function normalizeProvider(provider = "") {
  const value = String(provider).trim().toLowerCase();
  if (!value) return null;

  if (value.includes("openai") || value === "openai") return "openai";
  if (value === "azure") return "openai";
  if (value.includes("anthropic") || value === "anthropic") return "anthropic";

  return value;
}

function normalizeModel(model = "") {
  const value = String(model).trim();
  if (!value) return null;

  const withoutProviderPrefix = value.split("/").pop()?.trim() || value;
  return withoutProviderPrefix;
}

function inferProviderFromModel(model = "") {
  const normalizedModel = normalizeModel(model);
  if (!normalizedModel) return null;

  if (/^(gpt-|o[1345]|chatgpt-)/i.test(normalizedModel)) return "openai";
  if (/^claude-/i.test(normalizedModel)) return "anthropic";

  return null;
}

function getPriceTable(provider = "") {
  switch (normalizeProvider(provider)) {
    case "openai":
      return OPENAI_PRICING;
    case "anthropic":
      return ANTHROPIC_PRICING;
    default:
      return [];
  }
}

function getModelPricing({ provider = "", model = "" } = {}) {
  const normalizedModel = normalizeModel(model);
  if (!normalizedModel) return null;

  const providerCandidates = [
    normalizeProvider(provider),
    inferProviderFromModel(normalizedModel),
  ].filter(Boolean);

  for (const candidate of providerCandidates) {
    const pricing = getPriceTable(candidate).find(({ match }) =>
      match.test(normalizedModel)
    );
    if (!pricing) continue;

    return {
      ...pricing,
      provider: candidate,
      model: normalizedModel,
    };
  }

  return null;
}

function estimateChatCost({
  promptTokens = 0,
  completionTokens = 0,
  provider = "",
  model = "",
} = {}) {
  const prompt = Number(promptTokens);
  const completion = Number(completionTokens);
  if (!Number.isFinite(prompt) || !Number.isFinite(completion)) {
    return { pricing: null, costUsd: null, costAud: null };
  }

  const pricing = getModelPricing({ provider, model });
  if (!pricing) return { pricing: null, costUsd: null, costAud: null };

  const costUsd =
    (prompt / 1_000_000) * pricing.input +
    (completion / 1_000_000) * pricing.output;

  return {
    pricing,
    costUsd,
    costAud: costUsd * AUD_PER_USD,
  };
}

function emptyWindowSummary() {
  return {
    chatCount: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    estimatedCostAud: 0,
    pricedChats: 0,
    unpricedChats: 0,
    modelBreakdown: {},
  };
}

function createWindowSummaries() {
  return {
    all: emptyWindowSummary(),
    "24h": emptyWindowSummary(),
    "7d": emptyWindowSummary(),
    "30d": emptyWindowSummary(),
  };
}

function bumpModelBreakdown(
  summary,
  { provider, model, costUsd, costAud, total }
) {
  const key = `${provider || "unknown"}:${model || "unknown"}`;
  if (!summary.modelBreakdown[key]) {
    summary.modelBreakdown[key] = {
      provider: provider || "unknown",
      model: model || "unknown",
      chats: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      estimatedCostAud: 0,
    };
  }

  summary.modelBreakdown[key].chats += 1;
  summary.modelBreakdown[key].totalTokens += total;
  summary.modelBreakdown[key].estimatedCostUsd += costUsd;
  summary.modelBreakdown[key].estimatedCostAud += costAud;
}

function applyUsageToSummary(summary, usage) {
  summary.chatCount += 1;
  summary.promptTokens += usage.prompt;
  summary.completionTokens += usage.completion;
  summary.totalTokens += usage.total;

  if (usage.pricing) {
    summary.pricedChats += 1;
    summary.estimatedCostUsd += usage.costUsd;
    summary.estimatedCostAud += usage.costAud;
  } else {
    summary.unpricedChats += 1;
  }

  bumpModelBreakdown(summary, usage);
}

function finalizeWindowSummary(summary) {
  const modelBreakdown = Object.values(summary.modelBreakdown)
    .sort((a, b) => b.estimatedCostAud - a.estimatedCostAud)
    .slice(0, 5)
    .map((item) => ({
      ...item,
      estimatedCostUsd: Number(item.estimatedCostUsd.toFixed(6)),
      estimatedCostAud: Number(item.estimatedCostAud.toFixed(6)),
    }));

  return {
    ...summary,
    estimatedCostUsd: Number(summary.estimatedCostUsd.toFixed(6)),
    estimatedCostAud: Number(summary.estimatedCostAud.toFixed(6)),
    modelBreakdown,
  };
}

function summarizeChatsUsage(chats = [], fallback = {}) {
  const summaries = createWindowSummaries();
  const now = Date.now();

  for (const chat of chats) {
    const data = safeJsonParse(chat.response, {});
    const metrics = data?.metrics || {};
    const prompt = Number(metrics.prompt_tokens) || 0;
    const completion = Number(metrics.completion_tokens) || 0;
    const total = Number(metrics.total_tokens) || prompt + completion;

    if (prompt === 0 && completion === 0 && total === 0) continue;

    const provider = metrics.provider || fallback.provider || null;
    const model = metrics.model || fallback.model || null;

    // Use stored cost columns when available (written at message-save time).
    // Fall back to on-the-fly calculation for legacy records that predate the columns.
    const hasStoredCost = chat.cost_usd != null;
    const estimated = estimateChatCost({
      promptTokens: prompt,
      completionTokens: completion,
      provider,
      model,
    });
    const pricing = hasStoredCost ? true : estimated.pricing;
    const costUsd = hasStoredCost ? chat.cost_usd : estimated.costUsd ?? 0;
    const costAud = hasStoredCost ? chat.cost_aud : costUsd * AUD_PER_USD;
    const createdAt = new Date(chat.createdAt).getTime();

    const usage = {
      provider: normalizeProvider(provider),
      model,
      pricing,
      prompt,
      completion,
      total,
      costUsd,
      costAud,
    };

    applyUsageToSummary(summaries.all, usage);

    Object.entries(WINDOW_RANGES).forEach(([windowKey, durationMs]) => {
      if (createdAt >= now - durationMs) {
        applyUsageToSummary(summaries[windowKey], usage);
      }
    });
  }

  return {
    windows: Object.fromEntries(
      Object.entries(summaries).map(([key, summary]) => [
        key,
        finalizeWindowSummary(summary),
      ])
    ),
    fx: {
      usdPerAud: USD_PER_AUD,
      audPerUsd: Number(AUD_PER_USD.toFixed(6)),
      source: "RBA exchange rates",
      publishedAt: "2026-03-20",
    },
  };
}

module.exports = {
  AUD_PER_USD,
  USD_PER_AUD,
  estimateChatCost,
  getModelPricing,
  summarizeChatsUsage,
};
