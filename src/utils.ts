export function normalizeUsername(u: string): string | null {
  if (!u) return null;
  const v = u.replace(/^@+/, '').trim().toLowerCase();
  if (!/^[a-z0-9_]{1,30}$/.test(v)) return null;
  return v;
}

export function isBroadcasterUser(
  badgesOrHolder: Record<string, string> | { badges?: Record<string, string> | null } | null | undefined
): boolean {
  const badges = extractBadges(badgesOrHolder);
  if (!badges) return false;
  return Object.prototype.hasOwnProperty.call(badges, 'broadcaster') && Boolean(badges.broadcaster);
}

export function isPrivilegedUser(
  badgesOrHolder: Record<string, string> | { badges?: Record<string, string> | null } | null | undefined
): boolean {
  const badges = extractBadges(badgesOrHolder);
  if (!badges) return false;

  return (
    (Object.prototype.hasOwnProperty.call(badges, 'broadcaster') && Boolean(badges.broadcaster)) ||
    (Object.prototype.hasOwnProperty.call(badges, 'moderator') && Boolean(badges.moderator)) ||
    (Object.prototype.hasOwnProperty.call(badges, 'lead_moderator') && Boolean(badges.lead_moderator)) ||
    (Object.prototype.hasOwnProperty.call(badges, 'mod') && Boolean(badges.mod))
  );
}

function extractBadges(
  badgesOrHolder: Record<string, string> | { badges?: Record<string, string> | null } | null | undefined
): Record<string, string> | null {
  if (!badgesOrHolder || typeof badgesOrHolder !== 'object') return null;

  if ('badges' in badgesOrHolder && badgesOrHolder.badges && typeof badgesOrHolder.badges === 'object') {
    return badgesOrHolder.badges as Record<string, string>;
  }

  return badgesOrHolder as Record<string, string>;
}
