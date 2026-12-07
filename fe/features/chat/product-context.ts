export type ChatProductContext = {
  id: string;
  name: string;
  slug: string;
  imageStorageKey: string | null;
  variantId: string | null;
  variantLabel: string | null;
};

let currentContext: ChatProductContext | null = null;
const listeners = new Set<(context: ChatProductContext | null) => void>();

export function setChatProductContext(context: ChatProductContext | null) {
  currentContext = context;
  listeners.forEach((listener) => listener(context));
}

export function subscribeChatProductContext(
  listener: (context: ChatProductContext | null) => void,
) {
  listeners.add(listener);
  listener(currentContext);
  return () => {
    listeners.delete(listener);
  };
}
