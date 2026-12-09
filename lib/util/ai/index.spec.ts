import { logger } from '~test/util.ts';
import { GlobalConfig } from '../../config/global.ts';
import { getAiLanguageModel } from './index.ts';

describe('util/ai/index', () => {
  afterEach(() => {
    GlobalConfig.reset();
  });

  it('returns null when no AI provider is configured', () => {
    expect(getAiLanguageModel()).toBeNull();
  });

  describe('openai-compatible', () => {
    it.each`
      option                 | config
      ${'aiProviderBaseUrl'} | ${{ aiProviderModel: 'llama3.1' }}
      ${'aiProviderModel'}   | ${{ aiProviderBaseUrl: 'http://localhost:11434/v1' }}
    `(
      'returns null and warns when $option is missing',
      ({ option, config }) => {
        GlobalConfig.set({ aiProviderType: 'openai-compatible', ...config });

        expect(getAiLanguageModel()).toBeNull();
        expect(logger.logger.warn).toHaveBeenCalledWith(
          { aiProviderType: 'openai-compatible', missing: [option] },
          'Required AI provider options are missing, skipping AI provider setup',
        );
      },
    );

    it('returns a language model for a local Ollama server', () => {
      GlobalConfig.set({
        aiProviderType: 'openai-compatible',
        aiProviderBaseUrl: 'http://localhost:11434/v1',
        aiProviderModel: 'llama3.1',
      });

      expect(getAiLanguageModel()).toMatchObject({
        modelId: 'llama3.1',
        provider: 'renovate.chat',
      });
    });

    it('supports an optional aiProviderApiKey', () => {
      GlobalConfig.set({
        aiProviderType: 'openai-compatible',
        aiProviderBaseUrl: 'http://localhost:8080/v1',
        aiProviderModel: 'llama3.1',
        aiProviderApiKey: 'sk-some-key',
      });

      expect(getAiLanguageModel()).toMatchObject({ modelId: 'llama3.1' });
    });
  });

  describe.each(['anthropic', 'openai'] as const)('%s', (aiProviderType) => {
    it.each`
      option                | config
      ${'aiProviderApiKey'} | ${{ aiProviderModel: 'some-model' }}
      ${'aiProviderModel'}  | ${{ aiProviderApiKey: 'some-key' }}
    `(
      'returns null and warns when $option is missing',
      ({ option, config }) => {
        GlobalConfig.set({ aiProviderType, ...config });

        expect(getAiLanguageModel()).toBeNull();
        expect(logger.logger.warn).toHaveBeenCalledWith(
          { aiProviderType, missing: [option] },
          'Required AI provider options are missing, skipping AI provider setup',
        );
      },
    );

    it('returns a language model', () => {
      GlobalConfig.set({
        aiProviderType,
        aiProviderApiKey: 'some-key',
        aiProviderModel: 'some-model',
      });

      expect(getAiLanguageModel()).toMatchObject({
        modelId: 'some-model',
        provider: expect.stringContaining(aiProviderType),
      });
    });

    it('supports a custom aiProviderBaseUrl', () => {
      GlobalConfig.set({
        aiProviderType,
        aiProviderApiKey: 'some-key',
        aiProviderBaseUrl: 'https://proxy.example.com/v1',
        aiProviderModel: 'some-model',
      });

      expect(getAiLanguageModel()).toMatchObject({ modelId: 'some-model' });
    });
  });
});
