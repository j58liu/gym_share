import Dashboard from '../../dashboard';
import { Starters } from '../../group';
import { useSession } from '../../session';
import { Intro, Page, Waiting } from '../../ui';

export default function You() {
  const { s, shown } = useSession();
  if (!s) return <Waiting />;
  const g = s.groups.find(g => g.id === shown) || s.groups[0];
  if (!g) return <Page tab top={<Intro title="No group yet" text="Gym days count toward a group. Create one, or join with a link from a friend." />}><Starters /></Page>;
  return <Dashboard tab g={g} m={g.members.find(m => m.id === s.me)} />;
}
