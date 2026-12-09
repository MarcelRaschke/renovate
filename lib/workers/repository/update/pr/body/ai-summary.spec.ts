import type { LanguageModel } from 'ai';
import { generateText } from 'ai';
import { logger, partial } from '~test/util.ts';
import { GlobalConfig } from '../../../../../config/global.ts';
import { getAiLanguageModel } from '../../../../../util/ai/index.ts';
import * as packageCache from '../../../../../util/cache/package/index.ts';
import type {
  BranchConfig,
  BranchUpgradeConfig,
  ReleaseWithNotes,
} from '../../../../types.ts';
import { addAiChangelogSummary } from './ai-summary.ts';

vi.mock('ai', () => ({ generateText: vi.fn() }));
vi.mock('../../../../../util/ai/index.ts');

function getConfig(...bodies: (string | undefined)[]): BranchConfig {
  return partial<BranchConfig>({
    hasReleaseNotes: true,
    upgrades: [
      partial<BranchUpgradeConfig>({
        depName: 'some-dep',
        hasReleaseNotes: true,
        releases: bodies.map((body, idx) =>
          partial<ReleaseWithNotes>({
            version: `1.0.${idx}`,
            releaseNotes:
              body === undefined
                ? undefined
                : {
                    body,
                    notesSourceUrl: 'https://example.com',
                    url: 'https://example.com',
                  },
          }),
        ),
      }),
    ],
  });
}

type GenerateTextResult = Awaited<ReturnType<typeof generateText>>;

describe('workers/repository/update/pr/body/ai-summary', () => {
  const model = partial<Exclude<LanguageModel, string>>({
    modelId: 'some-model',
  });

  beforeEach(() => {
    GlobalConfig.set({
      aiChangelogSummary: true,
      aiProviderType: 'anthropic',
      aiProviderModel: 'some-model',
    });
    vi.mocked(getAiLanguageModel).mockReturnValue(model);
    vi.mocked(generateText).mockResolvedValue(
      partial<GenerateTextResult>({ text: '- Fixes a bug' }),
    );
    vi.spyOn(packageCache, 'get').mockResolvedValue(undefined);
    vi.spyOn(packageCache, 'set').mockResolvedValue();
  });

  afterEach(() => {
    GlobalConfig.reset();
  });

  it('does nothing when aiChangelogSummary is disabled', async () => {
    GlobalConfig.set({ aiChangelogSummary: false });
    const config = getConfig('Some notes');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('does nothing when there are no release notes', async () => {
    const config = getConfig('Some notes');
    config.hasReleaseNotes = false;

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('does nothing when the release notes are empty', async () => {
    const config = getConfig(undefined, '  ');
    config.upgrades.push(
      partial<BranchUpgradeConfig>({ hasReleaseNotes: false, releases: [] }),
      partial<BranchUpgradeConfig>({ hasReleaseNotes: true }),
    );

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('uses a cached summary', async () => {
    vi.spyOn(packageCache, 'get').mockResolvedValue('- Cached');
    const config = getConfig('Some notes');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toContain('> - Cached');
    expect(generateText).not.toHaveBeenCalled();
    expect(packageCache.set).not.toHaveBeenCalled();
  });

  it('does nothing when no AI provider is available', async () => {
    vi.mocked(getAiLanguageModel).mockReturnValue(null);
    const config = getConfig('Some notes');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('generates, caches and quotes the summary', async () => {
    vi.mocked(generateText).mockResolvedValue(
      partial<GenerateTextResult>({
        text: '\n- Breaking: drops Node 18\n\n- Fixes a bug\n',
      }),
    );
    const config = getConfig('Notes for 1.0.0', 'Notes for 1.0.1');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBe(
      [
        '> **AI-generated summary** (may be inaccurate, check the release notes below)',
        '>',
        '> - Breaking: drops Node 18',
        '>',
        '> - Fixes a bug',
      ].join('\n'),
    );
    expect(generateText).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        model,
        temperature: 0,
        prompt:
          '<release-notes>\n## some-dep 1.0.0\n\nNotes for 1.0.0\n\n## some-dep 1.0.1\n\nNotes for 1.0.1\n</release-notes>',
      }),
    );
    expect(packageCache.set).toHaveBeenCalledExactlyOnceWith(
      'ai-changelog-summary',
      expect.any(String),
      '- Breaking: drops Node 18\n\n- Fixes a bug',
      43200,
    );
  });

  it('truncates very long release notes', async () => {
    const config = getConfig('x'.repeat(50_000));

    await addAiChangelogSummary(config);

    const { prompt } = vi.mocked(generateText).mock.calls[0][0] as {
      prompt: string;
    };
    expect(prompt.length).toBeLessThan(20_100);
  });

  it('ignores an empty response', async () => {
    vi.mocked(generateText).mockResolvedValue(
      partial<GenerateTextResult>({ text: ' \n' }),
    );
    const config = getConfig('Some notes');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(packageCache.set).not.toHaveBeenCalled();
  });

  it('continues without a summary when the request fails', async () => {
    const err = new Error('boom');
    vi.mocked(generateText).mockRejectedValue(err);
    const config = getConfig('Some notes');

    await addAiChangelogSummary(config);

    expect(config.releaseNotesAiSummary).toBeUndefined();
    expect(packageCache.set).not.toHaveBeenCalled();
    expect(logger.logger.warn).toHaveBeenCalledWith(
      { err },
      'Failed to generate AI changelog summary',
    );
  });
});
