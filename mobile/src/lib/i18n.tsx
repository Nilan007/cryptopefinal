import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { I18nManager, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Dict, EN_DICT, LanguageOption, SUPPORTED_LANGUAGES, TRANSLATIONS } from './translations';

export type { LanguageOption };
export const TOP_20_LANGUAGES = SUPPORTED_LANGUAGES;

const LANG_KEY = 'cryptope_lang';

interface I18nCtx {
  lang: string;
  isRTL: boolean;
  setLang: (code: string) => void;
  t: (k: keyof Dict) => string;
}

const Ctx = createContext<I18nCtx>({
  lang: 'en',
  isRTL: false,
  setLang: () => undefined,
  t: (k) => EN_DICT[k],
});

function applyRtlSideEffects(rtl: boolean) {
  try {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    } else if (I18nManager.isRTL !== rtl) {
      I18nManager.allowRTL(rtl);
      I18nManager.forceRTL(rtl);
    }
  } catch {
    /* ignore */
  }
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState('en');
  const isRTL = Boolean(SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.rtl);

  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY)
      .then((v) => {
        if (v) {
          setLangState(v);
          const rtl = Boolean(SUPPORTED_LANGUAGES.find((l) => l.code === v)?.rtl);
          applyRtlSideEffects(rtl);
        }
      })
      .catch(() => undefined);
  }, []);

  const setLang = useCallback((code: string) => {
    setLangState(code);
    AsyncStorage.setItem(LANG_KEY, code).catch(() => undefined);
    const rtl = Boolean(SUPPORTED_LANGUAGES.find((l) => l.code === code)?.rtl);
    applyRtlSideEffects(rtl);
  }, []);

  const t = useCallback(
    (k: keyof Dict) => {
      return TRANSLATIONS[lang]?.[k] ?? EN_DICT[k];
    },
    [lang],
  );

  return <Ctx.Provider value={{ lang, isRTL, setLang, t }}>{children}</Ctx.Provider>;
}

export function useT() {
  return useContext(Ctx);
}
