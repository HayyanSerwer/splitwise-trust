import { requireSession, route } from '@/lib/guard';
import { assertMembership } from '@/lib/accounts';
export const dynamic = 'force-dynamic';
export const GET = route(async () => {
  const session = await requireSession();
  const space = await assertMembership(session.spaceId, session);
  return Response.json({ user: session.name, admin: space.owner_id === session.userId,
    guilds: [{ id: space.id, name: space.name, ready: true, icon: null }] });
});
