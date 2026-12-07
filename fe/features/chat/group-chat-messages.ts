import type { ChatMessage } from "./chat.types";

export function groupChatMessages(messages: ChatMessage[]) {
  const groups: ChatMessage[][] = [];
  for (const message of messages) {
    const previous = groups[groups.length - 1];
    if (message.batchGroupId && previous?.[0]?.batchGroupId === message.batchGroupId) {
      previous.push(message);
    } else {
      groups.push([message]);
    }
  }
  return groups;
}
