export function isAllowedSocketOrigin(origin: string | undefined) {
  if (!origin) return false;
  const configured = [
    process.env.FRONTEND_URL,
    ...(process.env.CORS_ORIGINS ?? '').split(','),
  ]
    .map((item) => item?.trim())
    .filter((item): item is string => Boolean(item));
  return configured.includes(origin);
}
