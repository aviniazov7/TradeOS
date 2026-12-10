// Copy for the public landing page, kept apart from the component so the
// tests can check it and fast refresh keeps working.

export const LANDING_FEATURES = [
  { title: 'יומן מסחר', text: 'רישום עסקה בחצי דקה: כניסה, סטופ, סיכון, R, הערות ותמונות. הכל במקום אחד.' },
  { title: 'סטטיסטיקה שאפשר לסמוך עליה', text: 'אחוז הצלחה, פקטור רווח, תוחלת ודראודאון, עם פילוח לפי צמד, אסטרטגיה, סשן וכיוון.' },
  { title: 'סנכרון עם הבורסה', text: 'חיבור במפתח לקריאה בלבד, והעסקאות שנסגרו נכנסות ליומן לבד.' },
  { title: 'ייבוא מ-‏MetaTrader', text: 'דוח מ-‏MT4 או MT5 הופך ליומן מלא, כולל פורקס, זהב ומדדים.' },
  { title: 'סוכן AI אישי', text: 'עובר על ההיסטוריה שלך ומראה איפה אתה מרוויח, איפה אתה מפסיד ומה כדאי לשנות.' },
  { title: 'יומן מנטלי', text: 'בוקר וערב, כדי לראות איך מצב הרוח והמשמעת משפיעים על התוצאות.' },
];

export const LANDING_STEPS = [
  { title: 'פותחים חשבון', text: 'בחינם, עם Google או מייל. לוקח פחות מדקה.' },
  { title: 'מכניסים עסקאות', text: 'ידנית, מחיבור לבורסה או ל-‏Interactive Brokers, או מקובץ של MetaTrader.' },
  { title: 'רואים מה עובד', text: 'המספרים מראים מה להמשיך לעשות, וממה כדאי להפסיק.' },
];

// The "inside the journal" tabs. Each shot is a real screen rendered with the
// public demo book (scripts/capture-landing-shots.cjs).
export const LANDING_SHOWCASE = [
  {
    id: 'stats',
    tab: 'סטטיסטיקה',
    title: 'כל המספרים. במבט אחד.',
    text: 'יתרה, רווח נקי, אחוז הצלחה, מקדם רווח, תוחלת וירידה מקסימלית, ולידם עקומת ההון והרווח היומי.',
    src: '/landing/stats-desktop.webp',
  },
  {
    id: 'journal',
    tab: 'יומן עסקאות',
    title: 'כל עסקה. עם ההקשר שלה.',
    text: 'כניסה, יציאה, סטופ, R ותשואה על היתרה, מקובצים לפי חודש עם הסיכום שלו.',
    src: '/landing/journal-desktop.webp',
  },
  {
    id: 'calendar',
    tab: 'לוח שנה',
    title: 'החודש שלך. יום אחרי יום.',
    text: 'ימי רווח והפסד בצבע, היום הטוב והגרוע, וסך הכל לחודש.',
    src: '/landing/calendar-desktop.webp',
  },
];

// What can bring trades in today. `id` is the app's exchange or broker id
// (for its logo); MetaTrader and CSV have no logo.
export const LANDING_CONNECTIONS = [
  { id: 'bybit', name: 'Bybit', how: 'API' },
  { id: 'okx', name: 'OKX', how: 'API' },
  { id: 'mexc', name: 'MEXC', how: 'API' },
  { id: 'bitget', name: 'Bitget', how: 'API' },
  { id: 'hyperliquid', name: 'Hyperliquid', how: 'ארנק' },
  { id: 'binance', name: 'Binance', how: 'CSV' },
  { id: null, name: 'MetaTrader 4/5', how: 'HTML' },
  { id: 'interactivebrokers', name: 'Interactive Brokers', how: 'סנכרון' },
];

export const LANDING_FAQ = [
  {
    q: 'מה זה TradeOS?',
    a: 'יומן מסחר בעברית לסוחרי קריפטו, פורקס, זהב ומדדים. הוא מרכז את העסקאות, ההערות והסטטיסטיקה במקום אחד, כדי שתראה מה באמת עובד לך.',
  },
  {
    q: 'כמה זה עולה?',
    a: 'מתחילים בחינם. יש מסלול פרימיום עם יותר חיבורים, אנליטיקה מתקדמת וניתוח AI על כל ההיסטוריה, ומשדרגים רק אם זה שווה לך.',
  },
  {
    q: 'החיבור לבורסה בטוח?',
    a: 'החיבור הוא במפתח API לקריאה בלבד. TradeOS בודק מול הבורסה שהמפתח לא יכול לסחור או למשוך לפני שהוא נשמר, ושומר אותו מוצפן בשרת.',
  },
  {
    q: 'אפשר להביא עסקאות מלפני ההרשמה?',
    a: 'כן. אפשר לייבא קובץ CSV או דוח מ-‏MetaTrader 4 ו-5. בבורסה מחוברת העסקאות שנסגרו נכנסות ליומן לבד, וב-‏Interactive Brokers מחובר לחיצה על סנכרון מביאה את השנה האחרונה.',
  },
  {
    q: 'צריך להתקין משהו?',
    a: 'לא. TradeOS עובד בדפדפן, במחשב ובטלפון, ואפשר להוסיף אותו למסך הבית כמו אפליקציה.',
  },
  {
    q: 'TradeOS נותן המלצות מסחר?',
    a: 'לא. זה כלי לתיעוד וניתוח של המסחר שלך, לא ייעוץ השקעות ולא המלצה לקנות או למכור.',
  },
];
