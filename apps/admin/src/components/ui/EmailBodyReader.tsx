import { Fragment } from 'react';
import { decodeAndCleanEmailText } from '../../lib/emailFormat.js';

const URL_REGEX = /(https?:\/\/[^\s<>"')\]}]+)/g;

function renderInlineLinks(line: string) {
  const parts = line.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (part.startsWith('https://') || part.startsWith('http://')) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
        >
          {part}
        </a>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function EmailBodyReader({
  bodyText,
  sanitizedHtml,
}: {
  bodyText?: string | null;
  sanitizedHtml?: string | null;
}) {
  const cleanedFromText = decodeAndCleanEmailText(bodyText || '');
  const cleanedFromHtml = sanitizedHtml ? decodeAndCleanEmailText(sanitizedHtml) : '';
  // Prefer richer decoded source if stored bodyText was a tiny snippet
  const effectiveText =
    cleanedFromText.length >= cleanedFromHtml.length ? cleanedFromText : cleanedFromHtml;

  if (!effectiveText) {
    return (
      <p className="text-xs italic text-[var(--text-muted)]">
        No readable message body available for this email.
      </p>
    );
  }

  const blocks = effectiveText.split(/\n{2,}/);

  return (
    <div className="space-y-3 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
      {blocks.map((block, blockIdx) => {
        const lines = block.split('\n').filter((line) => line.length > 0);
        const isQuote = lines.every((l) => l.startsWith('>'));

        if (isQuote) {
          return (
            <blockquote
              key={blockIdx}
              className="border-l-2 border-[var(--border-strong)] pl-3 text-xs leading-relaxed text-[var(--text-secondary)]"
            >
              {lines.map((line, lineIdx) => (
                <p key={lineIdx} className="break-words">
                  {renderInlineLinks(line.replace(/^>\s?/, ''))}
                </p>
              ))}
            </blockquote>
          );
        }

        return (
          <div key={blockIdx} className="space-y-1">
            {lines.map((line, lineIdx) => (
              <p key={lineIdx} className="break-words">
                {renderInlineLinks(line)}
              </p>
            ))}
          </div>
        );
      })}
    </div>
  );
}
