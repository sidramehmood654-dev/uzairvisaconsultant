export function canManageApplicationStatus(roles: readonly string[] | null | undefined): boolean {
  return roles?.some((role) => role === "admin" || role === "staff") ?? false;
}