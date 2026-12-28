export interface SnippetPart {
  text: string;
  marked: boolean;
}

export function splitMarkedSnippet(snippet: string): SnippetPart[] {
  const parts: SnippetPart[] = [];
  const pattern = /<mark>([\s\S]*?)<\/mark>/gi;
  let lastIndex = 0;
  let match = pattern.exec(snippet);
  while (match) {
    if (match.index > lastIndex) {
      parts.push({ text: decodeSnippet(snippet.slice(lastIndex, match.index)), marked: false });
    }
    parts.push({ text: decodeSnippet(match[1] ?? ''), marked: true });
    lastIndex = match.index + match[0].length;
    match = pattern.exec(snippet);
  }
  if (lastIndex < snippet.length) {
    parts.push({ text: decodeSnippet(snippet.slice(lastIndex)), marked: false });
  }
  return parts.filter((part) => part.text.length > 0);
}

function decodeSnippet(value: string): string {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}
