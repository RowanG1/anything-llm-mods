/* eslint-env jest */
const {
  estimateChatCost,
  getModelPricing,
} = require("../../../../utils/helpers/chat/usage");

describe("chat usage pricing", () => {
  test("matches routed OpenAI models even when provider is indirect", () => {
    const pricing = getModelPricing({
      provider: "OpenRouterLLM",
      model: "openai/gpt-4o",
    });

    expect(pricing).toMatchObject({
      provider: "openai",
      model: "gpt-4o",
      input: 2.5,
      output: 10.0,
    });
  });

  test("infers Anthropic pricing from the model name when provider is generic", () => {
    const pricing = getModelPricing({
      provider: "GenericOpenAiLLM",
      model: "anthropic/claude-3-5-sonnet",
    });

    expect(pricing).toMatchObject({
      provider: "anthropic",
      model: "claude-3-5-sonnet",
      input: 3.0,
      output: 15.0,
    });
  });

  test("treats Azure as OpenAI pricing when the configured model is known", () => {
    const estimate = estimateChatCost({
      promptTokens: 1000,
      completionTokens: 500,
      provider: "azure",
      model: "gpt-4o-mini",
    });

    expect(estimate.pricing).toMatchObject({
      provider: "openai",
      model: "gpt-4o-mini",
    });
    expect(estimate.costUsd).toBeCloseTo(0.00045, 8);
    expect(estimate.costAud).toBeGreaterThan(estimate.costUsd);
  });
});
