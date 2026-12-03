export const TELEGRAM_PUBLISH_FIELDS = [
  'TELEGRAM_BOT_TOKEN', 'TELEGRAM_PUBLISH_CHAT_ID', 'TELEGRAM_PUBLISH_ENABLED', 'TELEGRAM_PUBLISH_EMOJI_ID',
] as const;

export function isTelegramBotToken(value: string) {
  return /^\d{1,20}:[A-Za-z0-9_-]{20,128}$/.test(value);
}

export function isTelegramGroupId(value: string) {
  return /^-[1-9]\d{0,15}$/.test(value) && Math.abs(Number(value)) < 2 ** 52;
}

export function isTelegramEmojiId(value: string) {
  return /^[1-9]\d{0,19}$/.test(value);
}
