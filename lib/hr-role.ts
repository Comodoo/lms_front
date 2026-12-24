/**
 * HR staff see the menu entry as "HR"; everyone else who can open the page sees "Staff".
 * An HR user is one holding a role whose id is HR, HR_..., ..._HR or contains HUMAN_RESOURCE
 * (a role named "HR" created in Roles & Permissions gets the id ROLE_HR).
 */
export function isHrUser(roles?: string[] | null): boolean {
  return (roles || []).some((id) => /(^|_)HR(_|$)|HUMAN_RESOURCE/i.test(String(id)));
}
