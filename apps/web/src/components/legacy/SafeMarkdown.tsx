import { Fragment } from 'react';
import { parseSafeMarkdown, type InlineSegment } from '@/lib/markdown';

function renderInline(segments: InlineSegment[]) {
  return segments.map((seg, idx) => {
    switch (seg.type) {
      case 'bold':
        return <strong key={idx}>{seg.value}</strong>;
      case 'italic':
        return <em key={idx}>{seg.value}</em>;
      case 'code':
        return (
          <code key={idx} className="md-inline-code">
            {seg.value}
          </code>
        );
      case 'link': {
        const external = /^https?:\/\//i.test(seg.href);
        return (
          <a
            key={idx}
            href={seg.href}
            {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          >
            {seg.label}
          </a>
        );
      }
      default:
        return <Fragment key={idx}>{seg.value}</Fragment>;
    }
  });
}

export function SafeMarkdown({ content }: { content: string }) {
  const blocks = parseSafeMarkdown(content);
  if (blocks.length === 0) return null;

  return (
    <div className="md-body">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading':
            return block.level === 2 ? (
              <h3 key={idx} className="md-subheading">
                {block.text}
              </h3>
            ) : (
              <h4 key={idx} className="md-minor-heading">
                {block.text}
              </h4>
            );
          case 'blockquote':
            return (
              <blockquote key={idx} className="md-quote">
                {renderInline(block.segments)}
              </blockquote>
            );
          case 'code':
            return (
              <pre key={idx} className="md-code-block">
                <code>{block.code}</code>
              </pre>
            );
          case 'list':
            return block.ordered ? (
              <ol key={idx} className="md-list md-list-ordered">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInline(item)}</li>
                ))}
              </ol>
            ) : (
              <ul key={idx} className="md-list">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInline(item)}</li>
                ))}
              </ul>
            );
          case 'paragraph':
            return <p key={idx}>{renderInline(block.segments)}</p>;
        }
      })}
    </div>
  );
}
