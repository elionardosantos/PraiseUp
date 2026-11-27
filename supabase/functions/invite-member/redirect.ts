export function invitationRedirect(origin: string | null, fallback?: string): string | null {
  try {
    const url = new URL(origin ?? fallback ?? '');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}
