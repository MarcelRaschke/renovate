import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { GlobalConfig } from '../../config/global.ts';
import type { AiProviderType, RepoGlobalConfig } from '../../config/types.ts';
import { logger } from '../../logger/index.ts';

const AI_PROVIDER_NAME = 'renovate';

type AiProviderOption = keyof Pick<
  RepoGlobalConfig,
  'aiProviderApiKey' | 'aiProviderBaseUrl' | 'aiProviderModel'
>;

const requiredOptions: Record<AiProviderType, AiProviderOption[]> = {
  anthropic: ['aiProviderApiKey', 'aiProviderModel'],
  openai: ['aiProviderApiKey', 'aiProviderModel'],
  'openai-compatible': ['aiProviderBaseUrl', 'aiProviderModel'],
};

/**
 * Builds a `LanguageModel` from the `aiProvider*` global config options, for use with the
 * [Vercel AI SDK](https://ai-sdk.dev/) (`generateText`, `streamText`, etc.).
 *
 * Returns `null` if no AI provider is configured (`aiProviderType` is unset), or if an option
 * which the configured provider requires is missing.
 */
export function getAiLanguageModel(): LanguageModel | null {
  const config = GlobalConfig.get();
  const {
    aiProviderType,
    aiProviderBaseUrl,
    aiProviderModel,
    aiProviderApiKey,
  } = config;

  if (!aiProviderType) {
    return null;
  }

  const missing = requiredOptions[aiProviderType].filter(
    (option) => !config[option],
  );
  if (missing.length) {
    logger.warn(
      { aiProviderType, missing },
      'Required AI provider options are missing, skipping AI provider setup',
    );
    return null;
  }

  // `requiredOptions` guarantees the model is set
  const modelId = aiProviderModel!;

  switch (aiProviderType) {
    case 'anthropic':
      return createAnthropic({
        apiKey: aiProviderApiKey,
        baseURL: aiProviderBaseUrl,
      })(modelId);
    case 'openai':
      // The Chat Completions API is supported by OpenAI and by most proxies in front of it
      return createOpenAI({
        apiKey: aiProviderApiKey,
        baseURL: aiProviderBaseUrl,
      }).chat(modelId);
    case 'openai-compatible':
      // Covers any OpenAI-compatible API, for example a self-hosted Ollama or llama.cpp server
      return createOpenAICompatible({
        name: AI_PROVIDER_NAME,
        baseURL: aiProviderBaseUrl!,
        apiKey: aiProviderApiKey,
      })(modelId);
  }
}
