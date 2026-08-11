import type { Metadata } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  title: 'অনুসন্ধান — দেখুন টিভি',
  description: 'দেখুন টিভিতে খবর অনুসন্ধান করুন। Search news on Dekhun TV.',
  alternates: {
    canonical: `${SITE_URL}/search`,
  },
  openGraph: {
    title: 'অনুসন্ধান — দেখুন টিভি',
    description: 'দেখুন টিভিতে খবর অনুসন্ধান করুন।',
    url: `${SITE_URL}/search`,
    type: 'website',
  },
};

export default function SearchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
