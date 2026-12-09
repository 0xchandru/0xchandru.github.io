import { describe, expect, it } from 'vitest';
import { parseInlineMarkdown, parseSafeMarkdown, sanitizeLinkHref } from './markdown';

describe('safe markdown parser', () => {
  it('parses headings, lists, blockquotes, and fenced code blocks', () => {
    const blocks = parseSafeMarkdown(`
## Architecture Decisions

Zero-trust boundary between public edge and API.

- Rate-limited endpoints
- Audited mutations

> Never trust client-supplied sizes.

\`\`\`ts
export const safe = true;
\`\`\`
`);

    expect(blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'blockquote',
      'code',
    ]);
    expect(blocks[2]).toMatchObject({ type: 'list', ordered: false });
    expect(blocks[4]).toMatchObject({ type: 'code', language: 'ts' });
  });

  it('strips unsafe javascript: links and keeps valid https/mailto/relative links', () => {
    expect(sanitizeLinkHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkHref('data:text/html,<script>')).toBeNull();
    expect(sanitizeLinkHref('https://chandraprakash.me/projects')).toBe(
      'https://chandraprakash.me/projects',
    );
    expect(sanitizeLinkHref('/projects')).toBe('/projects');

    const segments = parseInlineMarkdown(
      'Visit [safe](https://chandraprakash.me) and avoid [bad](javascript:alert(1)) plus **bold** `code`.',
    );
    const linkTargets = segments.filter((s) => s.type === 'link').map((s) => s.href);
    expect(linkTargets).toEqual(['https://chandraprakash.me/']);
    expect(segments.some((s) => s.type === 'bold' && s.value === 'bold')).toBe(true);
    expect(segments.some((s) => s.type === 'code' && s.value === 'code')).toBe(true);
  });
});
