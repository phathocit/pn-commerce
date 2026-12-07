const STORAGE_KEY = 'vnx-chat-guest-session';

export function getGuestChatSession() {
  let token = window.sessionStorage.getItem(STORAGE_KEY);
  if (!token) {
    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(STORAGE_KEY, token);
  }
  return token;
}
