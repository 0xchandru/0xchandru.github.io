const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
  zwnj: '',
  zwj: '',
  shy: '',
};

/**
 * Decodes HTML entities and invisible newsletter spacer characters (`&nbsp;`, `&#8203;`, `\u034F`,
 * repeated non-breaking spaces and excessive vertical blank runs) into readable plain text.
 */
export function decodeAndCleanEmailText(raw: string): string {
  if (!raw) return '';

  const decoded = raw
    .replace(/<(script|style|head|title|meta)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/blockquote)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      if (code === 160) return ' ';
      if (code === 8203 || code === 8204 || code === 8205 || code === 65279 || code === 847) {
        return '';
      }
      return String.fromCodePoint(code);
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      if (code === 0xa0) return ' ';
      if (
        code === 0x200b ||
        code === 0x200c ||
        code === 0x200d ||
        code === 0xfeff ||
        code === 0x034f
      ) {
        return '';
      }
      return String.fromCodePoint(code);
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => {
      const lower = name.toLowerCase();
      return lower in NAMED_ENTITIES ? NAMED_ENTITIES[lower]! : match;
    });

  return decoded
    .replace(/(?:\u00A0|\u200B|\u200C|\u200D|\uFEFF|\u034F|\u00AD|\u2060)+/g, ' ')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatEmailPreviewSnippet(raw: string): string {
  return decodeAndCleanEmailText(raw).replace(/\s+/g, ' ').trim();
}

export function parseSenderDisplay(fromEmail: string): {
  displayName: string;
  address: string;
  initials: string;
} {
  const cleaned = fromEmail.trim();
  const match = cleaned.match(/^"?([^"<]+?)"?\s*<([^>]+)>$/);
  const displayName = (match?.[1] || '').trim() || cleaned.split('@')[0] || 'Unknown';
  const address = (match?.[2] || cleaned).trim();
  const words = displayName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0]![0]}${words[1]![0]}`.toUpperCase()
      : (words[0] || address).slice(0, 2).toUpperCase() || '@';
  return { displayName, address, initials };
}
