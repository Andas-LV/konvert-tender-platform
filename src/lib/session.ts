import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { userByToken } from './accounts.ts';
import type { Role } from './format.ts';

export const COOKIE = 'konvert_session';

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? userByToken(token) : undefined;
});
export async function requireUser(...roles: Role[]) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (roles.length && !roles.includes(user.role)) redirect('/tenders');
  return user;
}
