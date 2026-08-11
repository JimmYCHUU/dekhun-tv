import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Admin Login — Dekhun TV',
  description: 'Dekhun TV CMS admin panel login',
};

export default function AdminLoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
