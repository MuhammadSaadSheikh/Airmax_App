import { Logout } from './logout';
import Link from 'next/link';
import {
  BarChart3,
  CreditCard,
  Headphones,
  LayoutDashboard,
  Package,
  Settings,
  ClipboardList,
  UserCheck,
  Wrench,
  Users,
} from 'lucide-react';
const links = [
  ['/', 'Overview', LayoutDashboard],
  ['/customers', 'Customers', Users],
  ['/users', 'Accounts', UserCheck],
  ['/packages', 'Packages', Package],
  ['/payments', 'Payments', CreditCard],
  ['/complaints', 'Complaints', Headphones],
  ['/technicians', 'Technicians', Wrench],
  ['/work-orders', 'Work orders', ClipboardList],
  ['/reports', 'Reports', BarChart3],
  ['/audit', 'Audit', BarChart3],
  ['/settings', 'Settings', Settings],
] as const;
export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-slate-200 bg-white p-6 lg:block">
      <div className="mb-10 text-2xl font-black tracking-[.2em] text-blue-600">
        AIRMAX
      </div>
      <nav className="space-y-2">
        {links.map(([href, label, Icon]) => (
          <Link
            className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-blue-50 hover:text-blue-700"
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
