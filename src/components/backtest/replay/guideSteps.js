/**
 * What the guide says about the simulator, part by part. Each part of the
 * screen carries `data-guide` with the id of its step. `tab` is the tab of the
 * panel that the part is in, or the part itself.
 * @param many  more than one chart is on the screen, so they can be moved
 * @param touch no keyboard
 * @param news  the news of the day are in the panel
 */
export const guideSteps = ({ many, touch, news }) => [
  {
    id: 'charts', title: 'הגרפים', note: 'אפשר גם ללחוץ על כל חלק במסך ולקבל עליו הסבר.',
    body: many ? 'כל החלונות עומדים באותו רגע בזמן, ומה שקרה אחריו מוסתר. לוחצים על חלון כדי לעבוד בו.' : 'הגרף עומד ברגע אחד בזמן, ומה שקרה אחריו מוסתר, כמו במסחר אמיתי.',
  },
  {
    id: 'window', title: 'הכותרת של החלון',
    body: many ? 'בוחרים טווח זמן. גוררים מהנקודות כדי להעביר את החלון לצד אחר, ומהקו שבין החלונות כדי לשנות גודל.' : 'בוחרים טווח זמן. החץ מחזיר את הגרף לנר האחרון.',
  },
  { id: 'play', title: 'הפעלה וצעדים', body: `מפעילים את הגרף, או מתקדמים נר אחד בכל לחיצה.${touch ? '' : ' במקלדת: רווח והחצים.'}` },
  { id: 'pace', title: 'צעד ומהירות', body: 'הצעד הוא כמה זמן עובר בכל לחיצה. המהירות היא כמה צעדים עוברים בשנייה.' },
  { id: 'jump', title: 'קפיצה בזמן', body: 'עוברים ליום המסחר הבא בשעה קבועה, או לכל תאריך מלוח השנה. את השעה בוחרים בלשונית תצוגה.' },
  { id: 'trade', tab: 'trade', title: 'עסקה', body: 'בוחרים לונג או שורט, קובעים סטופ ויעדים ופותחים. כשהעסקה נסגרת היא נשמרת לבד ביומן.' },
  ...(news ? [{ id: 'news', tab: 'trade', title: 'חדשות כלכליות', body: 'מה יוצא היום. מסומן גם על הגרף: אדום מזיז את השוק חזק, כתום פחות. לוחצים כדי לראות את התוצאה ולהוסיף לעסקה.' }] : []),
  { id: 'ai', tab: 'ai', title: 'AI', body: 'ה-AI קורא את הגרפים שעל המסך: מה מצב השוק, בדיקה לפני הכניסה ותחקור אחרי היציאה.' },
  { id: 'indicators', tab: 'indicators', title: 'אינדיקטורים', body: 'מוסיפים לכל חלון ממוצעים, RSI, MACD ועוד, ובוחרים לכל אחד מספרים וצבע.' },
  { id: 'display', tab: 'display', title: 'תצוגה', body: 'בוחרים כמה חלונות ואיך הם מסודרים, את צבעי הנרות, ומה מסומן לבד על הגרף: רמות וחדשות.' },
  { id: 'draw', title: 'כלי ציור', body: 'קווים, ערוץ, פיבונאצ׳י ואזורים. כל ציור מופיע בכל החלונות ונשמר עם הסימולציה.' },
  { id: 'screen', title: 'מסך מלא וסימולציה חדשה', body: 'הכול נשמר בחשבון: אפשר לסגור באמצע ולהמשיך מאותו נר, או להתחיל סימולציה חדשה.' },
];
