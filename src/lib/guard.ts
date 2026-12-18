import { cookies } from "next/headers";
import { currentUser, isAdmin, type User } from "./session";
import { err, sameOrigin } from "./http";

export async function requireUser(req: Request): Promise<{ user: User } | { res: Response }> {
  if (!sameOrigin(req)) return { res: err("Cross-origin request blocked.", 403) };
  await cookies();
  const user = await currentUser();
  if (!user) return { res: err("Sign in required.", 401) };
  return { user };
}

export async function requireAdmin(req: Request): Promise<{ user: User } | { res: Response }> {
  if (!sameOrigin(req)) return { res: err("Cross-origin request blocked.", 403) };
  const user = await currentUser();
  if (!isAdmin(user)) return { res: err("Forbidden.", 403) };
  return { user };
}
