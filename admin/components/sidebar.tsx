import { Logout } from './logout';
import Link from 'next/link';
import {
  BarChart3,
  CreditCard,
  Headphones,
  LayoutDashboard,
  Package,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';
const links = [
  ['/', 'Overview', LayoutDashboard],
  ['/customers', 'Customers', Users],
  ['/users', 'Accounts', UserCheck],
  ['/packages', 'Packages', Package],
  ['/payments', 'Payments', CreditCard],
  ['/complaints', 'Complaints', Headphones],
  ['/reports', 'Reports', BarChart3],
  ['/audit', 'Audit', BarChart3],
  ['/settings', 'Settings', Settings],
] as const;
export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-[#20365e] bg-[#07142b] p-6 lg:block">
      <div className="mb-10 text-2xl font-black tracking-[.2em] text-[#00c8ff]">
        AIRMAX
      </div>
      <nav className="space-y-2">
        {links.map(([href, label, Icon]) => (
          <Link
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-[#b9cae6] hover:bg-[#102548] hover:text-white"
            href={href}
            key={href}
          >
            <Icon size={19} />
            {label}
          </Link>
        ))}
      </nav>
      <Logout />
    </aside>
  );
}
