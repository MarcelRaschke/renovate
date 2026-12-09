import { regEx } from '../../../../../util/regex.ts';
import * as template from '../../../../../util/template/index.ts';
import releaseNotesHbs from './hbs-template.ts';

// the PR body collapses runs of blank lines
function render(input: object): string {
  return template
    .compile(releaseNotesHbs, input, false)
    .replace(regEx(/\n{3,}/g), '\n\n');
}

describe('workers/repository/update/pr/changelog/hbs-template', () => {
  const config = {
    upgrades: [
      {
        hasReleaseNotes: true,
        releaseNotesSummaryTitle: 'some/repo (some-dep)',
        releases: [
          {
            version: '1.0.0',
            releaseNotes: { url: 'https://example.com/1.0.0', body: 'Notes' },
          },
        ],
      },
    ],
  };

  it('renders the AI summary before the release notes', () => {
    const res = render({
      ...config,
      releaseNotesAiSummary: '> **Summary**\n>\n> - A change',
    });

    expect(res).toStartWith(
      '### Release Notes\n\n> **Summary**\n>\n> - A change\n\n',
    );
    expect(res.indexOf('- A change')).toBeLessThan(res.indexOf('<details>'));
  });

  it('renders no AI summary by default', () => {
    const res = render(config);

    expect(res).toStartWith('### Release Notes\n\n');
    expect(res).not.toContain('Summary');
    expect(res).toContain('<summary>some/repo (some-dep)</summary>');
  });
});
