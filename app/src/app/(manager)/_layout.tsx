import { ChartColumn, ShieldCheck, SquareCheck, User } from 'lucide-react-native';
import { TabNav } from '@/ui/tabs';
export default () => <TabNav tabs={[{ name: 'overview', label: 'Overview', icon: ChartColumn }, { name: 'visits', label: 'Visits', icon: ShieldCheck }, { name: 'all-promises', label: 'Promises', icon: SquareCheck }, { name: 'account', label: 'Me', icon: User }]} />;
