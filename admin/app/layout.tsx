import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'AIRMAX Admin',
  description: 'ISP operations dashboard',
};

// Browser extensions (ColorZilla, Grammarly, password managers) add
// attributes to <html>/<body> before React hydrates. suppressHydrationWarning
// ignores attribute differences on these two elements only, not their content.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
