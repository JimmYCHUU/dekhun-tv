/**
 * Seed script — Bengali tags per category + real news articles
 * Run: npx tsx prisma/seed-tags-articles.ts
 */
import pg from 'pg';
import { v4 as uuidv4 } from 'uuid';

const DATABASE_URL =
  process.env.DATABASE_URL || 'postgresql://dekhun:secret@localhost:5432/dekhuntv?schema=public';

const pool = new pg.Pool({ connectionString: DATABASE_URL });

// ─── TAGS BY CATEGORY ──────────────────────────────────────────
const TAG_MAP: Record<string, { nameBn: string; nameEn: string; slug: string }[]> = {
  politics: [
    { nameBn: 'বিএনপি', nameEn: 'BNP', slug: 'bnp' },
    { nameBn: 'আওয়ামী লীগ', nameEn: 'Awami League', slug: 'awami-league' },
    { nameBn: 'জামায়াতে ইসলামী', nameEn: 'Jamaat-e-Islami', slug: 'jamaat-e-islami' },
    { nameBn: 'জাতীয় পার্টি', nameEn: 'Jatiya Party', slug: 'jatiya-party' },
    { nameBn: 'এনসিপি', nameEn: 'NCP', slug: 'ncp' },
    { nameBn: 'অন্তর্বর্তী সরকার', nameEn: 'Interim Government', slug: 'interim-government' },
    { nameBn: 'নির্বাচন', nameEn: 'Election', slug: 'election' },
    { nameBn: 'অন্যান্য দল', nameEn: 'Other Parties', slug: 'other-parties' },
  ],
  sports: [
    { nameBn: 'বাংলাদেশ দল', nameEn: 'Bangladesh Team', slug: 'bangladesh-team' },
    { nameBn: 'ক্রিকেট', nameEn: 'Cricket', slug: 'cricket' },
    { nameBn: 'ফুটবল', nameEn: 'Football', slug: 'football' },
    { nameBn: 'ইংলিশ প্রিমিয়ার লিগ', nameEn: 'English Premier League', slug: 'english-premier-league' },
    { nameBn: 'বিপিএল', nameEn: 'BPL', slug: 'bpl' },
    { nameBn: 'আইপিএল', nameEn: 'IPL', slug: 'ipl' },
    { nameBn: 'চ্যাম্পিয়নস লিগ', nameEn: 'Champions League', slug: 'champions-league' },
    { nameBn: 'লা লিগা', nameEn: 'La Liga', slug: 'la-liga' },
    { nameBn: 'অলিম্পিক', nameEn: 'Olympic', slug: 'olympic' },
    { nameBn: 'অন্যান্য খেলা', nameEn: 'Other Sports', slug: 'other-sports' },
  ],
  business: [
    { nameBn: 'শেয়ার বাজার', nameEn: 'Share Market', slug: 'share-market' },
    { nameBn: 'বিশ্ব বাণিজ্য', nameEn: 'World Trade', slug: 'world-trade' },
    { nameBn: 'উদ্যোক্তা', nameEn: 'Entrepreneurship', slug: 'entrepreneurship' },
    { nameBn: 'কর্পোরেট', nameEn: 'Corporate', slug: 'corporate' },
    { nameBn: 'ব্যাংক', nameEn: 'Bank', slug: 'bank' },
    { nameBn: 'অর্থনীতি', nameEn: 'Economy', slug: 'economy' },
    { nameBn: 'স্বর্ণের দাম', nameEn: 'Gold Price', slug: 'gold-price' },
    { nameBn: 'রেমিট্যান্স', nameEn: 'Remittance', slug: 'remittance' },
  ],
  entertainment: [
    { nameBn: 'ঢালিউড', nameEn: 'Dhallywood', slug: 'dhallywood' },
    { nameBn: 'বলিউড', nameEn: 'Bollywood', slug: 'bollywood' },
    { nameBn: 'হলিউড', nameEn: 'Hollywood', slug: 'hollywood' },
    { nameBn: 'সংগীত', nameEn: 'Music', slug: 'music' },
    { nameBn: 'টেলিভিশন', nameEn: 'Television', slug: 'television' },
    { nameBn: 'ওটিটি', nameEn: 'OTT', slug: 'ott' },
    { nameBn: 'সেলিব্রিটি', nameEn: 'Celebrity', slug: 'celebrity' },
  ],
  international: [
    { nameBn: 'মধ্যপ্রাচ্য', nameEn: 'Middle East', slug: 'middle-east' },
    { nameBn: 'ভারত', nameEn: 'India', slug: 'india' },
    { nameBn: 'যুক্তরাষ্ট্র', nameEn: 'USA', slug: 'usa' },
    { nameBn: 'চীন', nameEn: 'China', slug: 'china' },
    { nameBn: 'ইউরোপ', nameEn: 'Europe', slug: 'europe' },
    { nameBn: 'রাশিয়া-ইউক্রেন', nameEn: 'Russia-Ukraine', slug: 'russia-ukraine' },
    { nameBn: 'জাতিসংঘ', nameEn: 'United Nations', slug: 'united-nations' },
    { nameBn: 'দক্ষিণ এশিয়া', nameEn: 'South Asia', slug: 'south-asia' },
  ],
};

// ─── REAL NEWS ARTICLES ────────────────────────────────────────
// Based on actual headlines from somoynews.tv (March 2026)
interface SeedArticle {
  titleBn: string;
  subHeadline: string;
  categorySlug: string;
  tagSlugs: string[];
  bodyBn: string;
  imageUrl: string;
}

const ARTICLES: SeedArticle[] = [
  // ── POLITICS (রাজনীতি) ──
  {
    titleBn: 'বিএনপিকে ক্ষমতায় আনতে ষড়যন্ত্র করেছেন বর্তমান পররাষ্ট্রমন্ত্রী: তাহের',
    subHeadline: 'জাতীয় সংসদে বিরোধীদলীয় নেতার বক্তব্যে এই অভিযোগ উঠে আসে',
    categorySlug: 'politics',
    tagSlugs: ['bnp', 'interim-government'],
    bodyBn: 'গত সন্ধ্যায় একটি সংবাদ সম্মেলনে আওয়ামী লীগের সাবেক নেতা তাহের বলেন, বর্তমান পররাষ্ট্রমন্ত্রী একটি সুনির্দিষ্ট পরিকল্পনার অংশ হিসেবে বিএনপিকে ক্ষমতায় আনতে কাজ করেছেন। তিনি বলেন, এই ষড়যন্ত্রের বিরুদ্ধে জনগণকে সচেতন হতে হবে। তাহের আরও জানান, দেশের গণতান্ত্রিক ব্যবস্থা রক্ষায় সকল রাজনৈতিক দলকে একসাথে কাজ করতে হবে।',
    imageUrl: 'https://images.unsplash.com/photo-1529107386315-e1a2ed48a620?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'সাম্য ও গণতন্ত্রের ধারা অব্যাহত রাখার আহ্বান শিমুল বিশ্বাসের',
    subHeadline: 'যুব রাজনীতিতে নতুন প্রজন্মের অংশগ্রহণ বাড়াতে হবে বলে মন্তব্য করেন তিনি',
    categorySlug: 'politics',
    tagSlugs: ['interim-government', 'election'],
    bodyBn: 'গণতন্ত্র ও সাম্যের পথে দেশকে এগিয়ে নিতে হলে তরুণ প্রজন্মকে এগিয়ে আসতে হবে বলে জানিয়েছেন রাজনৈতিক বিশ্লেষক শিমুল বিশ্বাস। তিনি বলেন, বাংলাদেশের ভবিষ্যৎ নির্ভর করছে গণতান্ত্রিক প্রতিষ্ঠানগুলোর শক্তির ওপর। রাজনৈতিক সংলাপ ও সহনশীলতার মাধ্যমে দেশকে সামনে নিয়ে যেতে হবে।',
    imageUrl: 'https://images.unsplash.com/photo-1575320181282-9afab399332c?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'একটি দল শুরু থেকেই সরকারকে ব্যর্থ প্রমাণের চেষ্টা করছে: মির্জা আব্বাস',
    subHeadline: 'বিএনপির কেন্দ্রীয় কমিটির বৈঠকে এই মন্তব্য করেন তিনি',
    categorySlug: 'politics',
    tagSlugs: ['bnp'],
    bodyBn: 'বিএনপির স্থায়ী কমিটির সদস্য মির্জা আব্বাস বলেছেন, একটি রাজনৈতিক দল শুরু থেকেই অন্তর্বর্তী সরকারকে ব্যর্থ প্রমাণ করতে চাইছে। তিনি বলেন, দেশের স্বার্থে সকল রাজনৈতিক দলের উচিত সরকারকে সহযোগিতা করা। মির্জা আব্বাস আরও বলেন, জনগণের প্রত্যাশা পূরণে সকলকে একযোগে কাজ করতে হবে।',
    imageUrl: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'নির্বাচন কমিশন গঠন নিয়ে সংলাপ শুরু হচ্ছে আগামী সপ্তাহে',
    subHeadline: 'সকল রাজনৈতিক দলের সাথে আলোচনা করা হবে বলে জানিয়েছেন প্রধান উপদেষ্টা',
    categorySlug: 'politics',
    tagSlugs: ['election', 'interim-government'],
    bodyBn: 'আগামী সপ্তাহ থেকে নির্বাচন কমিশন পুনর্গঠন নিয়ে সকল রাজনৈতিক দলের সাথে আনুষ্ঠানিক সংলাপ শুরু হতে যাচ্ছে। প্রধান উপদেষ্টার কার্যালয় থেকে জানানো হয়েছে, অবাধ, সুষ্ঠু ও নিরপেক্ষ নির্বাচনের জন্য একটি শক্তিশালী নির্বাচন কমিশন গঠন করা সরকারের অগ্রাধিকার। সংলাপে বিএনপি, জামায়াতসহ প্রধান দলগুলো আমন্ত্রিত।',
    imageUrl: 'https://images.unsplash.com/photo-1494172961521-33799ddd43a5?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'জামায়াতের নতুন কমিটি ঘোষণা, পরিবর্তন এলো নেতৃত্বে',
    subHeadline: 'তরুণ নেতৃত্বকে সামনে আনতে নতুন কমিটি গঠন করা হয়েছে',
    categorySlug: 'politics',
    tagSlugs: ['jamaat-e-islami'],
    bodyBn: 'জামায়াতে ইসলামী বাংলাদেশ তাদের নতুন কেন্দ্রীয় কমিটি ঘোষণা করেছে। নতুন কমিটিতে বেশ কয়েকজন তরুণ নেতাকে গুরুত্বপূর্ণ পদে আনা হয়েছে। দলের আমির জানিয়েছেন, সময়ের সাথে তাল মিলিয়ে দলকে আধুনিক ও গণমুখী করাই এই পরিবর্তনের লক্ষ্য।',
    imageUrl: 'https://images.unsplash.com/photo-1495020689067-958852a7765e?w=800&h=450&fit=crop',
  },

  // ── SPORTS (খেলাধুলা) ──
  {
    titleBn: 'পিএসএলের সূচি ঘোষণা, মোস্তাফিজ-রিশাদ ও নাহিদদের ম্যাচ কবে কখন',
    subHeadline: 'পাকিস্তান সুপার লিগের ১১তম আসরের পূর্ণাঙ্গ সূচি প্রকাশ করেছে পিসিবি',
    categorySlug: 'sports',
    tagSlugs: ['cricket', 'bangladesh-team'],
    bodyBn: 'পাকিস্তান সুপার লিগের (পিএসএল) ১১তম আসরের পূর্ণাঙ্গ সূচি ঘোষণা করেছে পাকিস্তান ক্রিকেট বোর্ড (পিসিবি)। আগামী ২৬ মার্চ থেকে ৩ মে পর্যন্ত চলবে এবারের টুর্নামেন্ট। বাংলাদেশের মোস্তাফিজুর রহমান, রিশাদ হোসেন ও নাহিদ রানা এবারের পিএসএলে খেলবেন। তাদের দলগুলোর প্রথম ম্যাচ এপ্রিলের প্রথম সপ্তাহে নির্ধারিত হয়েছে।',
    imageUrl: 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'বাংলাদেশ-পাকিস্তান সিরিজে স্টেডিয়ামে ফ্রি পানির ব্যবস্থা',
    subHeadline: 'দর্শকদের জন্য বিনামূল্যে খাবার পানির ব্যবস্থা করেছে বিসিবি',
    categorySlug: 'sports',
    tagSlugs: ['cricket', 'bangladesh-team'],
    bodyBn: 'বাংলাদেশ ও পাকিস্তানের মধ্যকার ওয়ানডে সিরিজে মিরপুরের শের-ই বাংলা জাতীয় ক্রিকেট স্টেডিয়ামে খেলা দেখতে আসা দর্শকদের জন্য বিনামূল্যে খাবার পানির ব্যবস্থা করেছে বিসিবি। এই উদ্যোগের ফলে দর্শকদের স্টেডিয়ামে আসার আগ্রহ বাড়বে বলে মনে করছে বোর্ড কর্তৃপক্ষ।',
    imageUrl: 'https://images.unsplash.com/photo-1540747913346-19e32dc3e97e?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'ফেডারেশন কাপে পয়েন্ট হারাল আবাহনী, শীর্ষস্থান মজবুত করলো ব্রাদার্স',
    subHeadline: 'ঢাকা লীগের শীর্ষ ম্যাচে ব্রাদার্স ইউনিয়ন আবাহনীকে হারিয়ে পয়েন্ট তালিকায় শীর্ষে',
    categorySlug: 'sports',
    tagSlugs: ['football'],
    bodyBn: 'ফেডারেশন কাপ ফুটবলে আবাহনী লিমিটেড পয়েন্ট হারিয়েছে। অন্যদিকে ব্রাদার্স ইউনিয়ন জয় পেয়ে পয়েন্ট তালিকায় শীর্ষস্থান আরও মজবুত করেছে। ম্যাচটি অনুষ্ঠিত হয় বঙ্গবন্ধু জাতীয় স্টেডিয়ামে। উত্তেজনাপূর্ণ এই ম্যাচে ব্রাদার্স ইউনিয়ন ২-১ গোলে জয় পায়।',
    imageUrl: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'লম্বা সময়ের জন্য মাঠের বাইরে রিয়াল মাদ্রিদের ব্রাজিলিয়ান তারকা',
    subHeadline: 'ভিনিসিয়াস জুনিয়রের আঘাত গুরুতর, ফিরতে সময় লাগবে বলে জানিয়েছে ক্লাব',
    categorySlug: 'sports',
    tagSlugs: ['football', 'la-liga'],
    bodyBn: 'রিয়াল মাদ্রিদের ব্রাজিলিয়ান তারকা ভিনিসিয়াস জুনিয়র দীর্ঘ সময়ের জন্য মাঠের বাইরে থাকতে হবে। সাম্প্রতিক ম্যাচে হাঁটুতে আঘাত পান তিনি। ক্লাব কর্তৃপক্ষ জানিয়েছে, তার সুস্থ হতে কমপক্ষে ৬ সপ্তাহ সময় লাগবে। এই অনুপস্থিতি রিয়াল মাদ্রিদের লা লিগা শিরোপা লড়াইয়ে বড় ধাক্কা দিতে পারে।',
    imageUrl: 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'বাংলাদেশকে সমীহ করে আফ্রিদি বললেন, আমরাও প্রস্তুত',
    subHeadline: 'পাকিস্তানের অধিনায়ক শাহিন শাহ আফ্রিদি বাংলাদেশ সিরিজের আগে সংবাদ সম্মেলনে কথা বলেন',
    categorySlug: 'sports',
    tagSlugs: ['cricket', 'bangladesh-team'],
    bodyBn: 'ঘরের মাঠে বাংলাদেশ খেলতে এসে যে-কোনো দলই বাংলাদেশকে সমীহ করে। পাকিস্তানের ক্ষেত্রেও এর ব্যত্যয় ঘটেনি। সিরিজ শুরুর আগের দিন আনুষ্ঠানিক সংবাদ সম্মেলনেও টাইগারদের সমীহ করেই কথা বলেছেন শাহিন শাহ আফ্রিদি। তিনি বলেন, বাংলাদেশের মাটিতে তাদের দলের বিরুদ্ধে খেলা সবসময়ই কঠিন।',
    imageUrl: 'https://images.unsplash.com/photo-1624526267942-ab0ff8a3e972?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'বিশ্বকাপ জেতার একদিন না যেতেই শাস্তি পেলেন ভারতীয় পেসার',
    subHeadline: 'টি-টোয়েন্টি বিশ্বকাপের ফাইনালে আচরণবিধি ভঙ্গের অভিযোগে জরিমানা',
    categorySlug: 'sports',
    tagSlugs: ['cricket'],
    bodyBn: 'টি-টোয়েন্টি বিশ্বকাপ জেতার পরদিনই আইসিসি কর্তৃক শাস্তি পেলেন ভারতীয় পেসার আর্শদীপ সিং। নিউজিল্যান্ডের বিপক্ষে ফাইনালে আচরণবিধি ভঙ্গ করার অভিযোগে জরিমানা করা হয়েছে তাকে। ম্যাচ রেফারি জানিয়েছেন, খেলার মাঠে অশোভন আচরণের জন্য তাকে ম্যাচ ফির ২০ শতাংশ জরিমানা করা হয়েছে।',
    imageUrl: 'https://images.unsplash.com/photo-1587280501635-68a0e82cd5ff?w=800&h=450&fit=crop',
  },

  // ── BUSINESS (অর্থনীতি) ──
  {
    titleBn: 'স্বর্ণের পতন অব্যাহত, দুই দফায় ভরিতে কমলো সাড়ে ১২ হাজার টাকা',
    subHeadline: 'আন্তর্জাতিক বাজারে স্বর্ণের দাম কমায় দেশেও প্রভাব পড়েছে',
    categorySlug: 'business',
    tagSlugs: ['gold-price', 'economy'],
    bodyBn: 'আন্তর্জাতিক বাজারে স্বর্ণের দামে বড় পতন ঘটেছে। এর প্রভাবে বাংলাদেশেও স্বর্ণের দাম কমেছে। দুই দফায় ভরিতে সাড়ে ১২ হাজার টাকা কমেছে স্বর্ণের দাম। বাংলাদেশ জুয়েলার্স অ্যাসোসিয়েশন (বাজুস) নতুন দাম কার্যকর করেছে। বর্তমানে ২২ ক্যারেট স্বর্ণের ভরি ১ লাখ ৫ হাজার টাকায় বিক্রি হচ্ছে।',
    imageUrl: 'https://images.unsplash.com/photo-1610375461246-83df859d849d?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'শেয়ার বাজারে ধারাবাহিক পতন, বিনিয়োগকারীদের উদ্বেগ বাড়ছে',
    subHeadline: 'সূচক ১০০ পয়েন্ট কমে নতুন নিম্নে নেমে এসেছে',
    categorySlug: 'business',
    tagSlugs: ['share-market', 'economy'],
    bodyBn: 'ঢাকা স্টক এক্সচেঞ্জে (ডিএসই) ধারাবাহিক পতন অব্যাহত রয়েছে। আজকের লেনদেনে প্রধান সূচক ডিএসইএক্স আরও ১০০ পয়েন্ট কমেছে। ক্ষুদ্র বিনিয়োগকারীরা সবচেয়ে বেশি ক্ষতিগ্রস্ত হচ্ছেন। বাজার বিশ্লেষকরা বলছেন, রাজনৈতিক অনিশ্চয়তা ও বৈশ্বিক অর্থনৈতিক মন্দার প্রভাবে এই পতন হচ্ছে।',
    imageUrl: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'রেমিট্যান্স প্রবাহে রেকর্ড, ফেব্রুয়ারিতে এলো ২.৫ বিলিয়ন ডলার',
    subHeadline: 'প্রবাসী বাংলাদেশিদের পাঠানো রেমিট্যান্সে নতুন মাসিক রেকর্ড স্থাপিত',
    categorySlug: 'business',
    tagSlugs: ['remittance', 'economy'],
    bodyBn: 'ফেব্রুয়ারি মাসে বাংলাদেশে রেমিট্যান্স এসেছে ২.৫ বিলিয়ন ডলার, যা একটি নতুন মাসিক রেকর্ড। বাংলাদেশ ব্যাংকের তথ্য অনুযায়ী, প্রবাসী বাংলাদেশিরা বৈধ চ্যানেলে আগের চেয়ে বেশি অর্থ পাঠাচ্ছেন। ডলারের বিপরীতে টাকার মান কিছুটা স্থিতিশীল হওয়ায় এটি ইতিবাচক সংকেত।',
    imageUrl: 'https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'নতুন ব্যাংক লাইসেন্স দেওয়ার সিদ্ধান্ত স্থগিত করলো কেন্দ্রীয় ব্যাংক',
    subHeadline: 'আর্থিক খাতে শৃঙ্খলা ফেরাতে এই সিদ্ধান্ত নেওয়া হয়েছে',
    categorySlug: 'business',
    tagSlugs: ['bank', 'economy'],
    bodyBn: 'বাংলাদেশ ব্যাংক নতুন ব্যাংকের লাইসেন্স প্রদানের সিদ্ধান্ত আপাতত স্থগিত করেছে। কেন্দ্রীয় ব্যাংকের গভর্নর জানিয়েছেন, বর্তমানে দেশে যে পরিমাণ ব্যাংক রয়েছে তা যথেষ্ট। এখন প্রয়োজন বিদ্যমান ব্যাংকগুলোর সুশাসন নিশ্চিত করা ও খেলাপি ঋণ কমানো।',
    imageUrl: 'https://images.unsplash.com/photo-1501167786227-4cba60f6d58f?w=800&h=450&fit=crop',
  },

  // ── ENTERTAINMENT (বিনোদন) ──
  {
    titleBn: 'একুশে বইমেলায় এবার রেকর্ড বই বিক্রি, পাঠকদের উপচে পড়া ভিড়',
    subHeadline: 'বাংলা একাডেমি প্রাঙ্গণে চলমান অমর একুশে গ্রন্থমেলায় বিক্রি ছাড়িয়েছে ১০০ কোটি টাকা',
    categorySlug: 'entertainment',
    tagSlugs: ['dhallywood', 'celebrity'],
    bodyBn: 'এবারের অমর একুশে গ্রন্থমেলায় বই বিক্রিতে নতুন রেকর্ড তৈরি হয়েছে। ফেব্রুয়ারি মাসজুড়ে চলা এই মেলায় মোট বই বিক্রি ছাড়িয়েছে ১০০ কোটি টাকার বেশি। তরুণ পাঠকদের ভিড় ছিল চোখে পড়ার মতো। প্রকাশকরা জানিয়েছেন, উপন্যাস ও কবিতার বই সবচেয়ে বেশি বিক্রি হয়েছে।',
    imageUrl: 'https://images.unsplash.com/photo-1524578271613-d550eacf6090?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'নতুন বাংলা ছবির ট্রেইলার মুক্তি, দর্শকদের প্রত্যাশা তুঙ্গে',
    subHeadline: 'ঢালিউডের জনপ্রিয় পরিচালকের নতুন ছবি ঈদে মুক্তি পাবে',
    categorySlug: 'entertainment',
    tagSlugs: ['dhallywood'],
    bodyBn: 'ঢালিউডের জনপ্রিয় পরিচালকের নতুন বাংলা ছবির ট্রেইলার মুক্তি পেয়েছে। ছবিটি আসন্ন ঈদুল ফিতরে মুক্তি পাবে। ট্রেইলারটি মুক্তির পর সোশ্যাল মিডিয়ায় ব্যাপক সাড়া পড়েছে। ছবিতে অভিনয় করেছেন দেশের শীর্ষ কয়েকজন তারকা। পরিচালক বলেছেন, এটি তার ক্যারিয়ারের সেরা কাজ।',
    imageUrl: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'বলিউডে বাংলাদেশি শিল্পীর গান নিয়ে হইচই, ভাইরাল হচ্ছে সোশ্যাল মিডিয়ায়',
    subHeadline: 'বাংলাদেশি সংগীত শিল্পীর গান ভারতীয় চলচ্চিত্রে ব্যবহার করা হয়েছে',
    categorySlug: 'entertainment',
    tagSlugs: ['bollywood', 'music'],
    bodyBn: 'বাংলাদেশি সংগীত শিল্পীর একটি গান সম্প্রতি একটি বলিউড ছবিতে ব্যবহার করা হয়েছে। গানটি ইতিমধ্যে সোশ্যাল মিডিয়ায় ভাইরাল হয়েছে। ভারতীয় সংগীতপ্রেমীরাও গানটির প্রশংসা করেছেন। শিল্পী বলেছেন, বাংলা গান আন্তর্জাতিক মঞ্চে জায়গা করে নিচ্ছে, এটি তার জন্য গর্বের বিষয়।',
    imageUrl: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'নতুন ওয়েব সিরিজ নিয়ে মুখোমুখি জনপ্রিয় দুই অভিনেত্রী',
    subHeadline: 'ওটিটি প্ল্যাটফর্মে নতুন সিরিজে একসাথে অভিনয় করছেন তারা',
    categorySlug: 'entertainment',
    tagSlugs: ['ott', 'television'],
    bodyBn: 'দেশের দুই জনপ্রিয় অভিনেত্রী প্রথমবারের মতো একই ওয়েব সিরিজে অভিনয় করছেন। ওটিটি প্ল্যাটফর্মে আসতে যাওয়া এই সিরিজটি নিয়ে দর্শকদের মধ্যে ব্যাপক আগ্রহ তৈরি হয়েছে। পরিচালক বলেছেন, সিরিজটি সামাজিক একটি বিষয় নিয়ে তৈরি এবং দর্শকদের ভাবাবে।',
    imageUrl: 'https://images.unsplash.com/photo-1522869635100-9f4c5e86aa37?w=800&h=450&fit=crop',
  },

  // ── INTERNATIONAL (আন্তর্জাতিক) ──
  {
    titleBn: 'মৃত্যুর গুঞ্জনের মধ্যে যা জানাল নেতানিয়াহুর অফিস',
    subHeadline: 'ইসরায়েলের প্রধানমন্ত্রীর স্বাস্থ্য নিয়ে বিভ্রান্তি ছড়ানোর অভিযোগ উঠেছে',
    categorySlug: 'international',
    tagSlugs: ['middle-east'],
    bodyBn: 'ইসরায়েলের প্রধানমন্ত্রী বেঞ্জামিন নেতানিয়াহুর মৃত্যুর গুঞ্জন ছড়িয়ে পড়ার পর তার অফিস থেকে এই বিষয়ে বিবৃতি দেওয়া হয়েছে। প্রধানমন্ত্রীর কার্যালয় জানিয়েছে, নেতানিয়াহু সুস্থ আছেন এবং স্বাভাবিক কাজকর্ম চালিয়ে যাচ্ছেন। তবে ইরানি সংবাদমাধ্যম তাসনিম নিউজের প্রতিবেদনে ভিন্ন চিত্র উপস্থাপন করা হয়েছিল।',
    imageUrl: 'https://images.unsplash.com/photo-1529180979161-06b8b6d6f2be?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'ইরান পরিস্থিতি উত্তপ্ত, মধ্যপ্রাচ্যে উত্তেজনা বাড়ছে',
    subHeadline: 'ইরান ও ইসরায়েলের মধ্যে উত্তেজনা বৃদ্ধি পেয়েছে',
    categorySlug: 'international',
    tagSlugs: ['middle-east'],
    bodyBn: 'মধ্যপ্রাচ্যে ইরান পরিস্থিতি আরও উত্তপ্ত হয়ে উঠেছে। ইরান ও ইসরায়েলের মধ্যে পারস্পরিক হুমকি বৃদ্ধি পেয়েছে। বিশ্বের প্রধান দেশগুলো পরিস্থিতি নিয়ে উদ্বেগ প্রকাশ করেছে। জাতিসংঘ মহাসচিব সংযম রক্ষার আহ্বান জানিয়েছেন। বিশ্লেষকরা বলছেন, এই সংকট দীর্ঘায়িত হলে বৈশ্বিক তেলের বাজারে প্রভাব পড়বে।',
    imageUrl: 'https://images.unsplash.com/photo-1547036967-23d11aacaee0?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'ভারতে নতুন শিক্ষা নীতি নিয়ে বিতর্ক, ছাত্র আন্দোলন জোরদার',
    subHeadline: 'নতুন জাতীয় শিক্ষা নীতির বিরুদ্ধে ভারতের বিভিন্ন বিশ্ববিদ্যালয়ে প্রতিবাদ',
    categorySlug: 'international',
    tagSlugs: ['india', 'south-asia'],
    bodyBn: 'ভারতের নতুন জাতীয় শিক্ষা নীতি নিয়ে দেশজুড়ে বিতর্ক তৈরি হয়েছে। বিভিন্ন বিশ্ববিদ্যালয়ের ছাত্ররা এই নীতির বিরুদ্ধে প্রতিবাদ জানাচ্ছে। তারা বলছে, এই নীতি শিক্ষার বাণিজ্যিকীকরণ করবে। সরকারপক্ষ অবশ্য জানিয়েছে, নতুন নীতি শিক্ষার মান উন্নয়নে ভূমিকা রাখবে।',
    imageUrl: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'রাশিয়া-ইউক্রেন যুদ্ধে নতুন মোড়, শান্তি আলোচনার সম্ভাবনা দেখা যাচ্ছে',
    subHeadline: 'তুরস্কের মধ্যস্থতায় দুই পক্ষই টেবিলে বসতে রাজি হয়েছে বলে জানা গেছে',
    categorySlug: 'international',
    tagSlugs: ['russia-ukraine', 'europe'],
    bodyBn: 'রাশিয়া-ইউক্রেন যুদ্ধে নতুন মোড় এসেছে। তুরস্কের মধ্যস্থতায় দুই পক্ষ শান্তি আলোচনায় বসতে রাজি হয়েছে বলে জানা গেছে। তবে এখনও আনুষ্ঠানিক তারিখ নির্ধারিত হয়নি। ইউরোপীয় ইউনিয়ন এই উদ্যোগকে স্বাগত জানিয়েছে। যুদ্ধ শুরুর পর এটিই সবচেয়ে ইতিবাচক সংকেত বলে মনে করছেন বিশ্লেষকরা।',
    imageUrl: 'https://images.unsplash.com/photo-1580752300992-559f8e0734e0?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'জাতিসংঘে জলবায়ু পরিবর্তন নিয়ে নতুন প্রস্তাব, বাংলাদেশের সমর্থন',
    subHeadline: 'ক্ষতিগ্রস্ত দেশগুলোর জন্য বিশেষ তহবিল গঠনের দাবি উঠেছে',
    categorySlug: 'international',
    tagSlugs: ['united-nations'],
    bodyBn: 'জাতিসংঘে জলবায়ু পরিবর্তনের প্রভাব মোকাবেলায় একটি নতুন প্রস্তাব উপস্থাপন করা হয়েছে। প্রস্তাবে ক্ষতিগ্রস্ত দেশগুলোর জন্য বিশেষ ক্ষতিপূরণ তহবিল গঠনের কথা বলা হয়েছে। বাংলাদেশ এই প্রস্তাবকে সমর্থন জানিয়েছে। পররাষ্ট্র মন্ত্রণালয় জানিয়েছে, বাংলাদেশ জলবায়ু পরিবর্তনের সবচেয়ে ক্ষতিগ্রস্ত দেশগুলোর অন্যতম।',
    imageUrl: 'https://images.unsplash.com/photo-1569163139599-0f4517e36f51?w=800&h=450&fit=crop',
  },

  // ── More articles for variety ──
  {
    titleBn: 'মাদারীপুরে সড়ক দুর্ঘটনায় ৫ জন নিহত',
    subHeadline: 'মাদারীপুর-শরীয়তপুর মহাসড়কে বাস ও ট্রাকের মুখোমুখি সংঘর্ষ',
    categorySlug: 'breaking-news',
    tagSlugs: [],
    bodyBn: 'মাদারীপুর-শরীয়তপুর মহাসড়কে আজ সকালে একটি যাত্রীবাহী বাস ও ট্রাকের মুখোমুখি সংঘর্ষে ৫ জন নিহত হয়েছেন। আহত অবস্থায় আরও ১২ জনকে নিকটস্থ হাসপাতালে ভর্তি করা হয়েছে। পুলিশ ঘটনাস্থলে পৌঁছে উদ্ধার কাজ চালিয়েছে। নিহতদের পরিবারকে ক্ষতিপূরণ দেওয়ার দাবি উঠেছে।',
    imageUrl: 'https://images.unsplash.com/photo-1590073844006-33379778ae09?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'ঢাকায় পানি সরবরাহ বিঘ্নিত, ওয়াসার ক্ষমাপ্রার্থনা',
    subHeadline: 'প্রধান সরবরাহ লাইনে ত্রুটির কারণে ঢাকার বেশ কয়েকটি এলাকায় পানি সংকট',
    categorySlug: 'breaking-news',
    tagSlugs: [],
    bodyBn: 'ঢাকার প্রধান পানি সরবরাহ লাইনে ত্রুটি দেখা দেওয়ায় শহরের বেশ কয়েকটি এলাকায় পানি সরবরাহ বিঘ্নিত হয়েছে। ঢাকা ওয়াসা ক্ষমাপ্রার্থনা করে জানিয়েছে, জরুরি মেরামত কাজ চলছে এবং আগামী ২৪ ঘণ্টার মধ্যে পূর্ণ সরবরাহ চালু হবে। ক্ষতিগ্রস্ত এলাকায় ট্যাংকারের মাধ্যমে পানি সরবরাহ করা হচ্ছে।',
    imageUrl: 'https://images.unsplash.com/photo-1541544537156-7627a7a4aa1c?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'মিরাজ ৭ নম্বরে ব্যাটিং করবেন, জানালেন নিজেই',
    subHeadline: 'পাকিস্তান সিরিজ থেকে ব্যাটিং পজিশন নির্দিষ্ট করতে চান ওয়ানডে অধিনায়ক',
    categorySlug: 'sports',
    tagSlugs: ['cricket', 'bangladesh-team'],
    bodyBn: 'ওয়ানডে অধিনায়ক মেহেদী হাসান মিরাজ জানিয়েছেন, আসন্ন পাকিস্তান সিরিজ থেকে তিনি ৭ নম্বর পজিশনে ব্যাটিং করবেন। প্রায় এক দশক ধরে বাংলাদেশ একাদশে সবচেয়ে নিয়মিত খেলোয়াড়দের একজন হলেও ব্যাটিং অর্ডারে মিরাজের পজিশন নিয়ে এখনও চলে নানাবিধ পরীক্ষা-নিরীক্ষা।',
    imageUrl: 'https://images.unsplash.com/photo-1624526267942-ab0ff8a3e972?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'কর্পোরেট খাতে নতুন কর নীতি ঘোষণা, ব্যবসায়ীদের মিশ্র প্রতিক্রিয়া',
    subHeadline: 'এনবিআর নতুন অর্থবছরের জন্য কর্পোরেট করহার পুনর্বিন্যাস করেছে',
    categorySlug: 'business',
    tagSlugs: ['corporate', 'economy'],
    bodyBn: 'জাতীয় রাজস্ব বোর্ড (এনবিআর) নতুন অর্থবছরের জন্য কর্পোরেট করহার পুনর্বিন্যাস করেছে। নতুন নীতিতে আইটি খাতের কোম্পানিগুলোকে বিশেষ ছাড় দেওয়া হয়েছে। তবে ব্যাংকিং ও টেলিকম খাতে কর বৃদ্ধি করা হয়েছে। ব্যবসায়ী নেতারা মিশ্র প্রতিক্রিয়া দেখিয়েছেন।',
    imageUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'চীনের সাথে বাংলাদেশের নতুন বাণিজ্য চুক্তি স্বাক্ষরিত',
    subHeadline: 'দ্বিপাক্ষিক বাণিজ্য ১০ বিলিয়ন ডলারে উন্নীত করার লক্ষ্যমাত্রা',
    categorySlug: 'international',
    tagSlugs: ['china', 'world-trade'],
    bodyBn: 'বাংলাদেশ ও চীনের মধ্যে একটি নতুন বাণিজ্য চুক্তি স্বাক্ষরিত হয়েছে। এই চুক্তির আওতায় দুই দেশের মধ্যে বাণিজ্য ১০ বিলিয়ন ডলারে উন্নীত করার লক্ষ্যমাত্রা নির্ধারণ করা হয়েছে। চীন বাংলাদেশের পোশাক শিল্পের পণ্যে শুল্কমুক্ত প্রবেশাধিকার দেবে বলে জানানো হয়েছে।',
    imageUrl: 'https://images.unsplash.com/photo-1547981609-4b6bfe67ca0b?w=800&h=450&fit=crop',
  },
  {
    titleBn: 'হলিউডে বাংলাদেশি চলচ্চিত্রকারের স্বীকৃতি, আন্তর্জাতিক পুরস্কার জয়',
    subHeadline: 'স্বল্পদৈর্ঘ্য চলচ্চিত্রে সেরা পরিচালকের পুরস্কার পেয়েছেন তিনি',
    categorySlug: 'entertainment',
    tagSlugs: ['hollywood', 'celebrity'],
    bodyBn: 'হলিউডে আন্তর্জাতিক চলচ্চিত্র উৎসবে বাংলাদেশি চলচ্চিত্রকার একটি বিশেষ পুরস্কার জিতেছেন। তার স্বল্পদৈর্ঘ্য চলচ্চিত্রটি সেরা বিদেশি স্বল্পদৈর্ঘ্য বিভাগে মনোনীত হয়েছিল। তিনি বলেছেন, এই পুরস্কার বাংলাদেশের চলচ্চিত্র শিল্পের জন্য বড় অর্জন।',
    imageUrl: 'https://images.unsplash.com/photo-1440404653325-ab127d49abc1?w=800&h=450&fit=crop',
  },
];

// ─── HELPER: Generate slug ──────────────────────────────────
function generateArticleSlug(titleBn: string): string {
  const romanised = titleBn
    .trim()
    .toLowerCase()
    .replace(/[\u0980-\u09FF]+/g, (match) =>
      match
        .replace(/অ/g, 'a').replace(/আ/g, 'aa').replace(/ই/g, 'i')
        .replace(/ঈ/g, 'ii').replace(/উ/g, 'u').replace(/ঊ/g, 'uu')
        .replace(/এ/g, 'e').replace(/ঐ/g, 'oi').replace(/ও/g, 'o')
        .replace(/ঔ/g, 'ou').replace(/ক/g, 'k').replace(/খ/g, 'kh')
        .replace(/গ/g, 'g').replace(/ঘ/g, 'gh').replace(/ঙ/g, 'ng')
        .replace(/চ/g, 'ch').replace(/ছ/g, 'chh').replace(/জ/g, 'j')
        .replace(/ঝ/g, 'jh').replace(/ঞ/g, 'ny').replace(/ট/g, 't')
        .replace(/ঠ/g, 'th').replace(/ড/g, 'd').replace(/ঢ/g, 'dh')
        .replace(/ণ/g, 'n').replace(/ত/g, 't').replace(/থ/g, 'th')
        .replace(/দ/g, 'd').replace(/ধ/g, 'dh').replace(/ন/g, 'n')
        .replace(/প/g, 'p').replace(/ফ/g, 'ph').replace(/ব/g, 'b')
        .replace(/ভ/g, 'bh').replace(/ম/g, 'm').replace(/য/g, 'j')
        .replace(/র/g, 'r').replace(/ল/g, 'l').replace(/শ/g, 'sh')
        .replace(/ষ/g, 'sh').replace(/স/g, 's').replace(/হ/g, 'h')
        .replace(/ড়/g, 'r').replace(/ঢ়/g, 'rh').replace(/য়/g, 'y')
        .replace(/ৎ/g, 't').replace(/ং/g, 'ng').replace(/ঃ/g, 'h')
        .replace(/ঁ/g, 'n')
        .replace(/[\u09BE-\u09CC\u09CD\u09D7]/g, ''),
    )
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 180);

  return `${romanised}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ─── MAIN SEED FUNCTION ─────────────────────────────────────
async function main() {
  const client = await pool.connect();

  try {
    console.log('🏷  Seeding tags...');

    // Get all categories
    const catResult = await client.query('SELECT id, slug FROM categories');
    const catMap = new Map<string, string>();
    for (const row of catResult.rows) {
      catMap.set(row.slug, row.id);
    }

    // Get admin user for author
    const userResult = await client.query(
      "SELECT id FROM users WHERE role = 'SUPER_ADMIN' LIMIT 1",
    );
    if (userResult.rows.length === 0) {
      throw new Error('No SUPER_ADMIN user found. Run main seed first.');
    }
    const authorId = userResult.rows[0].id;

    // Upsert tags (skip existing slugs)
    const tagMap = new Map<string, string>(); // slug -> id

    for (const [_catSlug, tags] of Object.entries(TAG_MAP)) {
      for (const tag of tags) {
        const existing = await client.query(
          'SELECT id FROM tags WHERE slug = $1',
          [tag.slug],
        );
        if (existing.rows.length > 0) {
          tagMap.set(tag.slug, existing.rows[0].id);
          console.log(`  ✓ Tag exists: ${tag.nameBn} (${tag.slug})`);
        } else {
          const id = uuidv4();
          await client.query(
            'INSERT INTO tags (id, name_bn, name_en, slug, created_at, updated_at) VALUES ($1, $2, $3, $4, NOW(), NOW())',
            [id, tag.nameBn, tag.nameEn, tag.slug],
          );
          tagMap.set(tag.slug, id);
          console.log(`  + Tag created: ${tag.nameBn} (${tag.slug})`);
        }
      }
    }

    console.log(`\n📰 Seeding ${ARTICLES.length} articles...\n`);

    for (const art of ARTICLES) {
      const categoryId = catMap.get(art.categorySlug);
      if (!categoryId) {
        console.log(`  ⚠ Category not found: ${art.categorySlug}, skipping`);
        continue;
      }

      const slug = generateArticleSlug(art.titleBn);

      // Check if similar article already exists (by title)
      const existCheck = await client.query(
        'SELECT id FROM articles WHERE title_bn = $1 LIMIT 1',
        [art.titleBn],
      );
      if (existCheck.rows.length > 0) {
        console.log(`  ✓ Article exists: ${art.titleBn.substring(0, 50)}...`);
        continue;
      }

      const bodyJson = JSON.stringify({
        type: 'doc',
        content: art.bodyBn.split('।').filter(Boolean).map((sentence) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: sentence.trim() + '।' }],
        })),
      });

      // Randomize published time within last 48 hours
      const hoursAgo = Math.floor(Math.random() * 48);
      const publishedAt = new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
      const viewsCount = Math.floor(Math.random() * 5000) + 100;

      const articleId = uuidv4();
      await client.query(
        `INSERT INTO articles (id, slug, title_bn, sub_headline, body_bn, featured_image_url, category_id, author_id, status, is_breaking, views_count, published_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, 'PUBLISHED', false, $9, $10, $10, $10)`,
        [
          articleId,
          slug,
          art.titleBn,
          art.subHeadline,
          bodyJson,
          art.imageUrl,
          categoryId,
          authorId,
          viewsCount,
          publishedAt,
        ],
      );

      // Add article-tag relations
      for (const tagSlug of art.tagSlugs) {
        const tagId = tagMap.get(tagSlug);
        if (tagId) {
          await client.query(
            'INSERT INTO article_tags (article_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [articleId, tagId],
          );
        }
      }

      console.log(`  + Article: ${art.titleBn.substring(0, 60)}...`);
    }

    console.log('\n✅ Seed complete!');
  } catch (err) {
    console.error('❌ Seed error:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
