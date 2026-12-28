import { splitMarkedSnippet } from '../lib/snippet';

export function SnippetText({ text }: { text: string }) {
  const parts = splitMarkedSnippet(text);
  return (
    <p className="text-base leading-relaxed text-slate-800">
      {parts.map((part, index) =>
        part.marked ? (
          <mark key={`${part.text}-${index}`}>{part.text}</mark>
        ) : (
          <span key={`${part.text}-${index}`}>{part.text}</span>
        ),
      )}
    </p>
  );
}
