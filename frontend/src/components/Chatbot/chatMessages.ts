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
