import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
}

/** Top 20 Languages supported in CryptoPe */
export const TOP_20_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'ar', name: 'Arabic', native: 'العربية' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'de', name: 'German', native: 'Deutsch' },
  { code: 'fr', name: 'French', native: 'Français' },
  { code: 'es', name: 'Spanish', native: 'Español' },
  { code: 'pt', name: 'Portuguese', native: 'Português' },
  { code: 'zh', name: 'Chinese', native: '中文' },
  { code: 'ja', name: 'Japanese', native: '日本語' },
  { code: 'ko', name: 'Korean', native: '한국어' },
  { code: 'ru', name: 'Russian', native: 'Русский' },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'th', name: 'Thai', native: 'ไทย' },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe' },
  { code: 'it', name: 'Italian', native: 'Italiano' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
];

type Dict = {
  home: string;
  pay: string;
  swap: string;
  history: string;
  quickActions: string;
  payPeople: string;
  earnTop25: string;
  bankUpi: string;
  swapFiat: string;
  liveMarket: string;
  connectWallet: string;
  onChainAssets: string;
  recentActivity: string;
  seeAll: string;
  aiPulse: string;
  top10News: string;
  selfCustody: string;
};

const EN: Dict = {
  home: 'Home',
  pay: 'Pay',
  swap: 'Swap',
  history: 'History',
  quickActions: 'Quick Actions',
  payPeople: 'Pay\nPeople',
  earnTop25: 'Earn\nTop 25',
  bankUpi: 'Bank &\nUPI',
  swapFiat: 'Swap\n25 Fiat',
  liveMarket: 'LIVE CRYPTO MARKET',
  connectWallet: 'Connect Wallet',
  onChainAssets: 'On-Chain Assets',
  recentActivity: 'Recent Activity',
  seeAll: 'See all',
  aiPulse: 'CRYPTOPE AI PULSE',
  top10News: 'Top 10 News →',
  selfCustody: 'Self-Custody · Live Balance · 0% Fee',
};

const TRANSLATIONS: Record<string, Partial<Dict>> = {
  en: EN,
  ta: {
    home: 'முகப்பு',
    pay: 'அனுப்பு',
    swap: 'மாற்று',
    history: 'வரலாறு',
    quickActions: 'விரைவு செயல்கள்',
    payPeople: 'மக்களுக்கு\nஅனுப்பு',
    earnTop25: 'சம்பாதி\nTop 25',
    bankUpi: 'வங்கி &\nUPI',
    swapFiat: 'பணம்\nமாற்று',
    liveMarket: 'நேரடி கிரிப்டோ சந்தை',
    connectWallet: 'வாலட் இணை',
    onChainAssets: 'உங்கள் சொத்துக்கள்',
    recentActivity: 'சமீபத்திய பரிவர்த்தனைகள்',
    seeAll: 'அனைத்தும்',
    aiPulse: 'CRYPTOPE AI செய்திகள்',
    top10News: 'Top 10 செய்திகள் →',
    selfCustody: 'சுய-பாதுகாப்பு · நேரடி இருப்பு · 0% கட்டணம்',
  },
  ar: {
    home: 'الرئيسية',
    pay: 'دفع',
    swap: 'تحويل',
    history: 'السجل',
    quickActions: 'إجراءات سريعة',
    payPeople: 'الدفع\nللأشخاص',
    earnTop25: 'اربح\nأفضل 25',
    bankUpi: 'البنك و\nUPI',
    swapFiat: 'تحويل\n25 عملة',
    liveMarket: 'سوق العملات المباشر',
    connectWallet: 'ربط المحفظة',
    onChainAssets: 'الأصول على الشبكة',
    recentActivity: 'النشاط الأخير',
    seeAll: 'عرض الكل',
    aiPulse: 'نبض CryptoPe الذكي',
    top10News: 'أهم 10 أخبار ←',
    selfCustody: 'حفظ ذاتي · رصيد مباشر · رسوم 0%',
  },
  hi: {
    home: 'होम',
    pay: 'भुगतान',
    swap: 'स्वैप',
    history: 'इतिहास',
    quickActions: 'त्वरित कार्य',
    payPeople: 'लोगों को\nभेजें',
    earnTop25: 'कमाएं\nTop 25',
    bankUpi: 'बैंक और\nUPI',
    swapFiat: 'स्वैप\n25 मुद्रा',
    liveMarket: 'लाइव क्रिप्टो मार्केट',
    connectWallet: 'वॉलेट जोड़ें',
    onChainAssets: 'ऑन-चेन संपत्तियां',
    recentActivity: 'हाल की गतिविधि',
    seeAll: 'सभी देखें',
    aiPulse: 'CRYPTOPE AI पल्स',
    top10News: 'टॉप 10 न्यूज़ →',
    selfCustody: 'सेल्फ-कस्टडी · लाइव बैलेंस · 0% शुल्क',
  },
  de: {
    home: 'Start',
    pay: 'Senden',
    swap: 'Tauschen',
    history: 'Verlauf',
    quickActions: 'Schnellaktionen',
    payPeople: 'An Kontakte\nsenden',
    earnTop25: 'Verdienen\nTop 25',
    bankUpi: 'Bank &\nKonto',
    swapFiat: 'Tausch\n25 Währ.',
    liveMarket: 'LIVE KRYPTO-MARKT',
    connectWallet: 'Wallet verbinden',
    onChainAssets: 'On-Chain Assets',
    recentActivity: 'Letzte Aktivitäten',
    seeAll: 'Alle',
    aiPulse: 'CRYPTOPE AI PULS',
    top10News: 'Top 10 News →',
    selfCustody: 'Selbstverwahrung · Live-Saldo · 0% Gebühr',
  },
  fr: {
    home: 'Accueil',
    pay: 'Payer',
    swap: 'Échanger',
    history: 'Historique',
    quickActions: 'Actions rapides',
    payPeople: 'Payer un\ncontact',
    earnTop25: 'Gagner\nTop 25',
    bankUpi: 'Banque &\nIBAN',
    swapFiat: 'Échange\n25 Devises',
    liveMarket: 'MARCHÉ CRYPTO EN DIRECT',
    connectWallet: 'Connecter Wallet',
    onChainAssets: 'Actifs On-Chain',
    recentActivity: 'Activité récente',
    seeAll: 'Tout voir',
    aiPulse: 'CRYPTOPE AI PULSE',
    top10News: 'Top 10 Actus →',
    selfCustody: 'Auto-garde · Solde en direct · 0% frais',
  },
  es: {
    home: 'Inicio',
    pay: 'Pagar',
    swap: 'Cambiar',
    history: 'Historial',
    quickActions: 'Acciones rápidas',
    liveMarket: 'MERCADO CRIPTO EN VIVO',
    connectWallet: 'Conectar Billetera',
    onChainAssets: 'Activos On-Chain',
    recentActivity: 'Actividad reciente',
    seeAll: 'Ver todo',
    top10News: 'Top 10 Noticias →',
  },
  pt: { home: 'Início', pay: 'Pagar', swap: 'Trocar', history: 'Histórico', connectWallet: 'Conectar Carteira' },
  zh: { home: '首页', pay: '支付', swap: '兑换', history: '记录', liveMarket: '实时加密行情', connectWallet: '连接钱包' },
  ja: { home: 'ホーム', pay: '送金', swap: 'スワップ', history: '履歴', liveMarket: 'ライブ暗号資産市場', connectWallet: 'ウォレット接続' },
  ko: { home: '홈', pay: '결제', swap: '스왑', history: '내역', liveMarket: '실시간 암호화폐 시세', connectWallet: '지갑 연결' },
  ru: { home: 'Главная', pay: 'Оплата', swap: 'Обмен', history: 'История', connectWallet: 'Подключить кошелек' },
  ms: { home: 'Utama', pay: 'Bayar', swap: 'Tukar', history: 'Sejarah', connectWallet: 'Sambung Dompet' },
  id: { home: 'Beranda', pay: 'Bayar', swap: 'Tukar', history: 'Riwayat', connectWallet: 'Hubungkan Dompet' },
  th: { home: 'หน้าแรก', pay: 'จ่าย', swap: 'แลกเปลี่ยน', history: 'ประวัติ', connectWallet: 'เชื่อมต่อกระเป๋า' },
  vi: { home: 'Trang chủ', pay: 'Thanh toán', swap: 'Đổi tiền', history: 'Lịch sử', connectWallet: 'Kết nối ví' },
  tr: { home: 'Ana Sayfa', pay: 'Öde', swap: 'Takas', history: 'Geçmiş', connectWallet: 'Cüzdan Bağla' },
  it: { home: 'Home', pay: 'Paga', swap: 'Scambia', history: 'Cronologia', connectWallet: 'Collega Wallet' },
  nl: { home: 'Home', pay: 'Betaal', swap: 'Wissel', history: 'Geschiedenis', connectWallet: 'Wallet Koppelen' },
  te: { home: 'హోమ్', pay: 'చెల్లించు', swap: 'మార్చు', history: 'చరిత్ర', connectWallet: 'వాలెట్ కనెక్ట్' },
};

const LANG_KEY = 'cryptope_lang';

interface I18nCtx {
  lang: string;
  setLang: (code: string) => void;
  t: (k: keyof Dict) => string;
}

const Ctx = createContext<I18nCtx>({
  lang: 'en',
  setLang: () => undefined,
  t: (k) => EN[k],
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState('en');

  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY)
      .then((v) => {
        if (v) setLangState(v);
      })
      .catch(() => undefined);
  }, []);

  const setLang = useCallback((code: string) => {
    setLangState(code);
    AsyncStorage.setItem(LANG_KEY, code).catch(() => undefined);
  }, []);

  const t = useCallback(
    (k: keyof Dict) => {
      return TRANSLATIONS[lang]?.[k] ?? EN[k];
    },
    [lang],
  );

  return <Ctx.Provider value={{ lang, setLang, t }}>{children}</Ctx.Provider>;
}

export function useT() {
  return useContext(Ctx);
}
