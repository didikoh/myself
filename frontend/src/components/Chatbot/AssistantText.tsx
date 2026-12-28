import { memo, type ReactNode } from 'react';

// Render a small set of text styles with React. All other output stays text,
// including partial Markdown and HTML received while a response streams.
const tokens = /```[\s\S]+?```|`[^`\n]+`|\*{3}[^*\n]+\*{3}|\*{2}[^*\n]+\*{2}|\*[^*\n]+\*|\[[^\]\n]+\]\(https?:\/\/[^\s<>"'()]+\)|https?:\/\/[^\s<>"'()（）。，！？、]+/gi;

function renderToken(token: string, index: number): ReactNode {
  if (token.startsWith('```')) return <pre key={index}><code>{token.slice(3, -3)}</code></pre>;
  if (token.startsWith('`')) return <code key={index}>{token.slice(1, -1)}</code>;
  if (token.startsWith('***')) return <strong key={index}><em>{token.slice(3, -3)}</em></strong>;
  if (token.startsWith('**')) return <strong key={index}>{token.slice(2, -2)}</strong>;
  if (token.startsWith('*')) return <em key={index}>{token.slice(1, -1)}</em>;

  const labelEnd = token.startsWith('[') ? token.indexOf('](') : -1;
  const href = labelEnd >= 0 ? token.slice(labelEnd + 2, -1) : token.replace(/[.,!?:;\]]+$/, '');
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return token;
  } catch {
    return token;
  }
  const label = labelEnd >= 0 ? token.slice(1, labelEnd) : href;
  return <span key={index}>
    <a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
    {labelEnd < 0 && token.slice(href.length)}
  </span>;
}

const AssistantText = memo(function AssistantText({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    nodes.push(text.slice(offset, match.index), renderToken(match[0], match.index));
    offset = match.index + match[0].length;
  }
  nodes.push(text.slice(offset));
  return <>{nodes}</>;
});

export default AssistantText;
