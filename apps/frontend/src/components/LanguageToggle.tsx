'use client';

import { useLanguage, type Language } from '@/lib/language-context';

/**
 * Bengali ↔ English language toggle switch.
 * Shows as a compact pill in the header.
 */
export default function LanguageToggle() {
  const { lang, setLang } = useLanguage();

  function toggle() {
    setLang(lang === 'bn' ? 'en' : 'bn');
  }

  return (
    <button
      onClick={toggle}
      className="relative flex items-center gap-0.5 px-1 py-0.5 bg-subtle/60 rounded-full text-xs font-ui transition hover:bg-subtle"
      aria-label={`Switch to ${lang === 'bn' ? 'English' : 'Bengali'}`}
    >
      <LangOption value="bn" active={lang === 'bn'} label="বাং" onClick={setLang} />
      <LangOption value="en" active={lang === 'en'} label="EN" onClick={setLang} />
    </button>
  );
}

function LangOption({
  value,
  active,
  label,
  onClick,
}: {
  value: Language;
  active: boolean;
  label: string;
  onClick: (lang: Language) => void;
}) {
  return (
    <span
      onClick={(e) => {
        e.stopPropagation();
        onClick(value);
      }}
      className={`px-2 py-1 rounded-full cursor-pointer transition-all ${
        active
          ? 'bg-brand text-white font-semibold shadow-sm'
          : 'text-ink/40 hover:text-ink/60'
      }`}
    >
      {label}
    </span>
  );
}
