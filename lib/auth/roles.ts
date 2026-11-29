// Pure role helpers (no Next.js imports) so domain code and tests can use them.
export type Role = "member" | "moderator" | "admin";

const RANK: Record<Role, number> = { member: 0, moderator: 1, admin: 2 };

export function hasRole(profile: { role: Role }, minimum: Role): boolean {
  return RANK[profile.role] >= RANK[minimum];
}
