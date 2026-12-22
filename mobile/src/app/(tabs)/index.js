import Dashboard from '../../dashboard';
import { useSession } from '../../session';
import { Waiting } from '../../ui';

export default function You() {
  const { s } = useSession();
  return s ? <Dashboard tab m={s.members.find(m => m.id === s.me)} /> : <Waiting />;
}
