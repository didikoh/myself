export interface Message {
  role: 'user' | 'assistant';
  content: string;
  translationKey?: string;
  translationPrefix?: string;
}

export const maxMessageCharacters = 4_000;
export const maxChatTurns = 25;

// Count every submitted question, including interrupted or failed turns.
export function hasReachedTurnLimit(messages: Message[]) {
  return messages.filter(message => message.role === 'user').length >= maxChatTurns;
}

// Only completed model replies belong in the transcript. Keep every question
// for the server's turn limit and follow-up retrieval, including failed ones.
export function toChatRequest(messages: Message[]) {
  return messages
    .filter(message => message.role === 'user' || !message.translationKey)
    .map(({ role, content }) => ({ role, content }));
}
