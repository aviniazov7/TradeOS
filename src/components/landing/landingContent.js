// Copy for the public landing page, kept apart from the component so the
// tests can check it and fast refresh keeps working.

export const LANDING_FEATURES = [
  { title: 'יומן מסחר', text: 'רישום עסקה בחצי דקה: כניסה, סטופ, סיכון, R, הערות ותמונות. הכל במקום אחד.' },
  { title: 'מדדים ונתונים', text: 'אחוז הצלחה, מקדם רווח, תוחלת וירידה מקסימלית. הכל לפי נכס, אסטרטגיה, סשן וכיוון.' },
  { title: 'חיבור לבורסה', text: 'מפתח API לקריאה בלבד או כתובת ארנק. עסקאות של עד 90 ימים אחורה נכנסות מיד, ועסקאות חדשות מוצעות לייבוא.' },
  { title: 'ייבוא מ-‏MetaTrader', text: 'דוח מ-‏MT4 או MT5 הופך ליומן מלא, כולל פורקס, זהב ומדדים.' },
  { title: 'TradeAI', text: 'שואלים שאלה על העסקאות שלך ומקבלים תשובה עם המספרים מהיומן.' },
  { title: 'יומן מנטלי', text: 'בוקר וערב, כדי לראות איך מצב הרוח והמשמעת משפיעים על התוצאות.' },
];

export const LANDING_STEPS = [
  { title: 'פותחים חשבון', text: 'בחינם, עם Google או מייל. לוקח פחות מדקה.' },
  { title: 'מכניסים עסקאות', text: 'ידנית, מחיבור לבורסה או ל-‏Interactive Brokers, או מקובץ של MetaTrader.' },
  { title: 'רואים את המספרים', text: 'אחוז הצלחה, תוחלת ורווח לפי נכס, אסטרטגיה, סשן וכיוון.' },
];

// The "inside the journal" tabs. Each shot is a real screen rendered with the
// public demo book (scripts/capture-landing-shots.cjs).
export const LANDING_SHOWCASE = [
  {
    id: 'stats',
    tab: 'סטטיסטיקה',
    title: 'כל המדדים במסך אחד',
    text: 'יתרה, רווח נקי, אחוז הצלחה, מקדם רווח, תוחלת וירידה מקסימלית, ולידם עקומת ההון והרווח היומי.',
    src: '/landing/stats-desktop.webp',
  },
  {
    id: 'journal',
    tab: 'יומן עסקאות',
    title: 'כל עסקה עם הכניסה, הסטופ וה-R שלה',
    text: 'כניסה, יציאה, סטופ, R ותשואה על היתרה, מקובצים לפי חודש עם הסיכום שלו.',
    src: '/landing/journal-desktop.webp',
  },
  {
    id: 'calendar',
    tab: 'לוח שנה',
    title: 'רווח והפסד לפי יום בחודש',
    text: 'ימי רווח והפסד בצבע, היום הטוב והגרוע, וסך הכל לחודש.',
    src: '/landing/calendar-desktop.webp',
  },
];

// What can bring trades in today. `id` is the app's exchange or broker id
// (for its logo); MetaTrader has no logo. Two kinds only, so the page uses
// the same words everywhere: a read-only connection ("חיבור") or a file
// import ("קובץ").
export const LANDING_CONNECTIONS = [
  { id: 'bybit', name: 'Bybit', how: 'חיבור API' },
  { id: 'okx', name: 'OKX', how: 'חיבור API' },
  { id: 'mexc', name: 'MEXC', how: 'חיבור API' },
  { id: 'bitget', name: 'Bitget', how: 'חיבור API' },
  { id: 'hyperliquid', name: 'Hyperliquid', how: 'חיבור ארנק' },
  { id: 'interactivebrokers', name: 'Interactive Brokers', how: 'חיבור Flex' },
  { id: 'binance', name: 'Binance', how: 'קובץ CSV' },
  { id: null, name: 'MetaTrader 4/5', how: 'קובץ HTML' },
];

export const LANDING_FAQ = [
  {
    q: 'מה זה TradeOS?',
    a: 'יומן מסחר בעברית לסוחרי קריפטו, פורקס, זהב ומדדים. הוא מרכז את העסקאות, ההערות והסטטיסטיקה במקום אחד, כדי שתראה מה באמת עובד לך.',
  },
  {
    q: 'כמה זה עולה?',
    a: 'מתחילים בחינם. מסלול הפרימיום מוסיף עוד יומנים וחיבורים, סימולטור מסחר וניתוח AI על כל ההיסטוריה.',
  },
  {
    q: 'החיבור לבורסה בטוח?',
    a: 'כן. בבורסה מתחברים במפתח API לקריאה בלבד, ו-TradeOS בודק מול הבורסה שהמפתח לא יכול לסחור או למשוך לפני שהוא נשמר. ב-‏Hyperliquid מספיקה כתובת הארנק הציבורית, וב-‏Interactive Brokers ה-Flex Token מאפשר רק להוריד דוחות. מפתחות ו-Token נשמרים מוצפנים בשרת.',
  },
  {
    q: 'אפשר להביא עסקאות מלפני ההרשמה?',
    a: 'כן. בחיבור לבורסה נכנסות עסקאות של עד 90 ימים אחורה, וב-‏Interactive Brokers הסנכרון מביא את השנה האחרונה. מקובץ CSV או מדוח של MetaTrader 4 ו-5 נכנס כל מה שיש בקובץ.',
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
