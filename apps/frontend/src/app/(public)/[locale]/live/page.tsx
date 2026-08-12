import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import SiteHeader from '@/components/SiteHeader';
import SiteFooter from '@/components/SiteFooter';
import ArticleCard from '@/components/ArticleCard';
import SectionHead from '@/components/SectionHead';
import Band from '@/components/layout/Band';
import Shell from '@/components/layout/Shell';
import LiveStage from '@/components/live/LiveStage';
import OffAirCard from '@/components/live/OffAirCard';
import ScheduleRail from '@/components/live/ScheduleRail';
import {
  getArticlesByCategory,
  getLiveSchedule,
  getLiveState,
  orEmpty,
} from '@/lib/news-api';
import { localeTags, type Locale } from '@/i18n/routing';
import type { LiveState } from '@/lib/types';

/**
 * Live TV.
 *
 * The one page on the site that is entirely STUDIO ground: near-black,
 * invariant across themes, because this is the channel speaking rather than the
 * newsroom publishing. Everything inside re-reads the same semantic tokens and
 * comes out correct without knowing it changed ground.
 *
 * The player is the only client component. The schedule, the off-air card and
 * the related coverage are all server-rendered — which matters most in the
 * default state, where the channel is off and the whole page should cost no
 * JavaScript at all.
 */

// Literal, because Next only statically analyses the literal — `REVALIDATE.live`
// would not be read. Shorter than the homepage: a handover is time-visible.
export const revalidate = 20;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('live');

  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    alternates: {
      canonical: `/${locale}/live`,
      languages: {
        bn: '/bn/live',
        en: '/en/live',
        'x-default': '/bn/live',
      },
    },
    openGraph: {
      type: 'video.other',
      title: t('metaTitle'),
      description: t('metaDescription'),
      locale: localeTags[locale as Locale],
    },
  };
}

export default async function LivePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;
  setRequestLocale(rawLocale);
  const locale = rawLocale as Locale;

  const [t, tArticle, liveResult, scheduleResult] = await Promise.all([
    getTranslations('live'),
    getTranslations('article'),
    getLiveState(),
    getLiveSchedule(),
  ]);

  // A failed upstream is rendered as off air rather than as an error. From the
  // reader's side those are the same fact, and an error page would be a worse
  // answer to "is the channel on?" than "no".
  const state: LiveState = liveResult.ok
    ? liveResult.data
    : {
        stream: null,
        isOnAir: false,
        airState: 'AUTO',
        nowPlaying: null,
        upNext: [],
        nextTransitionAt: null,
        serverTime: new Date().toISOString(),
      };

  const schedule = orEmpty(scheduleResult);

  // Keyed off what is actually on air, so "related coverage" is about the
  // programme rather than whatever happens to be newest.
  const relatedSlug = state.nowPlaying?.categorySlug ?? 'breaking-news';
  const related = orEmpty(await getArticlesByCategory(relatedSlug, 4));

  const title =
    (locale === 'en' ? state.stream?.titleEn : state.stream?.titleBn) ??
    state.stream?.titleBn ??
    t('navLabel');

  return (
    <>
      <SiteHeader locale={locale} suppressOnAir />

      <main id="main">
        {/* ═══ THE STAGE ══════════════════════════════════════════════════ */}
        <Band ground="studio" className="pb-14 pt-10 lg:pb-20 lg:pt-14">
          <h1 className="sr-only">{title}</h1>

          {state.isOnAir && state.stream ? (
            <LiveStage initial={state} locale={locale} />
          ) : (
            <div className="grid gap-y-8 lg:grid-cols-12 lg:gap-x-gutter">
              <div className="lg:col-span-8">
                <OffAirCard state={state} locale={locale} />
              </div>
              <div className="lg:col-span-4">
                <p className="dateline">{t('offAir')}</p>
                <p
                  className="mt-4 font-bn-display text-head-lg font-bold text-content"
                  lang={locale === 'en' && state.stream?.titleEn ? 'en' : 'bn'}
                >
                  {title}
                </p>
                {state.upNext[0] && (
                  <p className="mt-4 text-body-sm text-content-secondary">
                    {t('upNext')} ·{' '}
                    {(locale === 'en'
                      ? state.upNext[0].titleEn
                      : state.upNext[0].titleBn) ?? state.upNext[0].titleBn}
                  </p>
                )}
              </div>
            </div>
          )}
        </Band>

        {/* ═══ THE RUNNING ORDER ══════════════════════════════════════════
            Back on paper. The schedule is something you read, and a wall of
            near-black behind a list of fifteen rows is a worse reading surface
            than the paper ground the rest of the site uses. */}
        {schedule.length > 0 && (
          <Shell className="py-14 lg:py-20">
            <div className="lg:max-w-[62rem]">
              <ScheduleRail
                occurrences={schedule}
                nowPlayingId={state.nowPlaying?.occurrenceId ?? null}
                locale={locale}
              />
            </div>
          </Shell>
        )}

        {/* ═══ RELATED ════════════════════════════════════════════════════ */}
        {related.length > 0 && (
          <Band ground="sunken" className="py-14 lg:py-20">
            <SectionHead
              title={t('relatedCoverage')}
              href={`/${relatedSlug}`}
              linkLabel={tArticle('seeAll')}
              locale={locale}
            />
            <div className="mt-8 grid gap-x-gutter gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((item) => (
                <ArticleCard
                  key={item.id}
                  article={item}
                  locale={locale}
                  variant="stacked"
                  size="md"
                  imageSizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 23vw"
                />
              ))}
            </div>
          </Band>
        )}
      </main>

      <SiteFooter locale={locale} />
    </>
  );
}
