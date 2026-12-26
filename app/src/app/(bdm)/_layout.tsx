import { Map, SquareCheck, Store, User } from 'lucide-react-native';
import { TabNav } from '@/ui/tabs';
export default () => <TabNav tabs={[{ name: 'today', label: 'Today', icon: Map }, { name: 'outlets', label: 'Outlets', icon: Store }, { name: 'promises', label: 'Promises', icon: SquareCheck }, { name: 'me', label: 'Me', icon: User }]} />;
