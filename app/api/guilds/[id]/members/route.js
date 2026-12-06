import { requireSession, route } from '@/lib/guard';
import { assertMembership, fetchAllMembers } from '@/lib/accounts';
export const dynamic = 'force-dynamic';
export const GET = route(async (_request, { params }) => {
  const session = await requireSession();
  const { id } = await params;
  const space = await assertMembership(id, session);
  return Response.json({ guild: { id, name: space.name }, members: await fetchAllMembers(id), roles: [] });
});
