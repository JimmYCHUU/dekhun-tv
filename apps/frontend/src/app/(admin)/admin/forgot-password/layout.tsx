import type { Metadata } from 'next';

export const metadata: Metadata = {
  // Bare, because the admin root layout already carries
  // `template: '%s — Dekhun TV CMS'`. Repeating the brand here produced
  // "Reset password — Dekhun TV — Dekhun TV CMS" in the tab.
  title: 'Reset password',
  description: 'Recover access to the Dekhun TV newsroom CMS',
};

export default function ForgotPasswordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
