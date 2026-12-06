import { db } from '@/lib/db';
import { requireSession, route, httpError } from '@/lib/guard';
import { assertMembership, authBody } from '@/lib/accounts';
import { newToken, digest } from '@/lib/password.mjs';
export const dynamic = 'force-dynamic';
async function admin() {
  const session = await requireSession();
  const space = await assertMembership(session.spaceId, session);
  if (space.owner_id !== session.userId) throw httpError('Only the space owner can manage setup links', 403);
  return space;
}
export const GET = route(async () => {
  const space = await admin();
  const members = await db()`select id, name, username, claimed_at from accounts where space_id = ${space.id} order by name, username`;
  return Response.json({ members }, { headers: { 'Cache-Control': 'no-store' } });
});
export const POST = route(async (request) => {
  const space = await admin();
  const { userId } = await authBody(request);
  const token = newToken();
  const [account] = await db()`update accounts set invite_hash = ${digest(token)}, invite_expires_at = now() + interval '7 days'
    where id = ${userId} and space_id = ${space.id} returning id`;
  if (!account) throw httpError('Member not found', 404);
  return Response.json({ path: `/activate#${token}` }, { headers: { 'Cache-Control': 'no-store' } });
});
