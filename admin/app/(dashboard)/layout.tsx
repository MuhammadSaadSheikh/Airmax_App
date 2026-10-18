import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession, SESSION_COOKIE } from '@/lib/session';
import { Sidebar } from '@/components/sidebar';
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await getSession((await cookies()).get(SESSION_COOKIE)?.value);
  } catch {
    redirect('/login');
  }
  return (
    <>
      <Sidebar />
      <main className="min-h-screen p-5 lg:ml-64 lg:p-10">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </>
  );
}
