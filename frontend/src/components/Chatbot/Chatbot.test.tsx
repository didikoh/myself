import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AssistantText from './AssistantText';
import { hasReachedTurnLimit, toChatRequest, type Message } from './chatMessages';

describe('AssistantText', () => {
  const render = (text: string) => renderToStaticMarkup(<AssistantText text={text} />);

  it('renders arbitrary HTML as text and only links HTTP(S) destinations', () => {
    const markup = render('<b>Example</b> [file](file:///notes) [help](https://example.org/guide)');
    expect(markup).toContain('&lt;b&gt;Example&lt;/b&gt;');
    expect(markup).not.toContain('href="file:');
    expect(markup).toContain('href="https://example.org/guide"');
    expect(markup).toContain('rel="noopener noreferrer">help</a>');
  });

  it('keeps punctuation out of plain URLs and styles complete Markdown as it arrives', () => {
    expect(render('See https://example.org/a.')).toContain('href="https://example.org/a"');
    expect(render('查看 https://example.org/b。')).toContain('href="https://example.org/b"');
    expect(render('**半')).toBe('**半');
    expect(render('**完成**\n`React`')).toBe('<strong>完成</strong>\n<code>React</code>');
    expect(render('```<section>demo</section>```')).toBe('<pre><code>&lt;section&gt;demo&lt;/section&gt;</code></pre>');
  });
});

it('allows question 25, counts failures and blocks question 26', () => {
  const messages: Message[] = [{ role: 'assistant', content: 'Welcome' }];
  for (let i = 0; i < 24; i++) {
    messages.push({ role: 'user', content: 'Hello' }, { role: 'assistant', content: 'Hi' });
  }
  expect(hasReachedTurnLimit(messages)).toBe(false);
  messages.push({ role: 'user', content: 'Last question' });
  expect(hasReachedTurnLimit(messages)).toBe(true);
  messages.push({ role: 'assistant', content: 'Error', translationKey: 'chatbot.error' });
  expect(hasReachedTurnLimit(messages)).toBe(true);
  expect(toChatRequest(messages).filter(message => message.role === 'user')).toHaveLength(25);
  expect(hasReachedTurnLimit([])).toBe(false);
});

it('keeps questions and completed replies without sending local UI messages or interrupted text', () => {
  const messages: Message[] = [
    { role: 'assistant', content: 'Welcome', translationKey: 'chatbot.welcome' },
    { role: 'user', content: 'MeowBook?' },
    { role: 'assistant', content: 'A cat yearbook.' },
    { role: 'user', content: '链接呢？' },
    { role: 'assistant', content: '超时', translationKey: 'chatbot.timeout' },
    { role: 'user', content: 'Which database?' },
    { role: 'assistant', content: 'It…', translationPrefix: 'It', translationKey: 'chatbot.interrupted' },
    { role: 'user', content: '再试一次' },
  ];
  expect(toChatRequest(messages)).toEqual([messages[1], messages[2], messages[3], messages[5], messages[7]]);
});
