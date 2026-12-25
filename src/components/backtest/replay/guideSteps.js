/**
 * What the guide says about the simulator, part by part. Each part of the
 * screen carries `data-guide` with the id of its step. `tab` is what has to be
 * open for the part to be on the screen.
 * @param many there is more than one chart. A phone shows them one at a time
 * @param wide a computer: a bar above the charts, and a keyboard
 * @param news the news of the day are in the trade's panel
 */
export const guideSteps = ({ many, wide, news }) => {
  const step = (id, title, body, more) => ({ id, title, body, ...more });
  const charts = step('charts', 'הגרפים', wide && many
    ? 'כל החלונות עומדים באותו רגע, ומה שקרה אחריו מוסתר. לוחצים על חלון כדי לעבוד בו, גוררים מהנקודות שליד השם כדי להעביר אותו, ומהקו שבין החלונות כדי לשנות גודל.'
    : 'הגרף עומד ברגע אחד בזמן, ומה שקרה אחריו מוסתר, כמו במסחר אמיתי.', { note: 'אפשר גם ללחוץ על כל חלק במסך ולקבל עליו הסבר.' });
  const time = [
    step('play', 'הפעלה וצעדים', `מפעילים את הגרף, או מתקדמים נר אחד בכל לחיצה.${wide ? ' במקלדת: רווח והחצים.' : ''}`),
    step('pace', 'צעד ומהירות', 'הצעד הוא כמה זמן עובר בכל לחיצה. המהירות היא כמה צעדים עוברים בשנייה.'),
    step('jump', 'קפיצה בזמן', 'עוברים לכל תאריך מלוח השנה, או ליום המסחר הבא בשעה קבועה. את השעה בוחרים בהגדרות.'),
  ];
  const indicators = 'מוסיפים לכל חלון ממוצעים, RSI, MACD ועוד, ובוחרים לכל אחד מספרים וצבע.';
  const look = 'צבעי הנרות והרקע, ומה מסומן לבד על הגרף: רמות של היום ושל אתמול, וחדשות.';
  const draw = step('draw', 'כלי ציור', 'קווים, ערוץ, פיבונאצ׳י ואזורים. כל ציור מופיע בכל החלונות ונשמר עם הסימולציה.');
  const today = news ? [step('news', 'חדשות כלכליות', 'מה יוצא היום. מסומן גם על הגרף: אדום מזיז את השוק חזק, כתום פחות. לוחצים כדי לראות את התוצאה ולהוסיף לעסקה.', { tab: 'trade' })] : [];
  const ai = 'ה-AI קורא את הגרפים שעל המסך: מה מצב השוק, בדיקה לפני הכניסה ותחקור אחרי היציאה.';

  if (wide) {
    return [
      charts,
      step('timeframe', 'טווח זמן', 'מחליף את טווח הזמן של החלון עם המסגרת.'),
      step('indicators', 'אינדיקטורים', `${indicators} עוברים עם העכבר על השם שלו בפינת הגרף כדי לשנות או להסיר.`),
      step('windows', 'חלונות', 'בוחרים כמה גרפים על המסך ואיך הם מסודרים.'),
      step('display', 'הגדרות', look),
      draw,
      ...time,
      step('trade', 'עסקה', 'בוחרים לונג או שורט, ובצד נפתח המקום לסטופ וליעדים. כשהעסקה נסגרת היא נשמרת לבד ביומן.'),
      ...today,
      step('ai', 'AI', ai),
      step('screen', 'סימולציה חדשה', 'הכול נשמר בחשבון: אפשר לצאת באמצע ולהמשיך מאותו נר, או להתחיל על נכס או תאריך אחר.'),
    ];
  }
  return [
    charts,
    step('window', 'החלון שעל המסך', many ? 'עוברים בין החלונות, ובוחרים טווח זמן לחלון שרואים.' : 'בוחרים את טווח הזמן של הגרף.'),
    ...time,
    step('trade', 'עסקה', 'בוחרים לונג או שורט, קובעים סטופ ויעדים ופותחים. כשהעסקה נסגרת היא נשמרת לבד ביומן.', { tab: 'trade' }),
    ...today,
    step('ai', 'AI', ai, { tab: 'ai' }),
    step('indicators', 'אינדיקטורים', indicators, { tab: 'indicators' }),
    step('display', 'הגדרות', `כמה חלונות יש. ${look}`, { tab: 'display' }),
    draw,
    step('screen', 'מסך מלא וסימולציה חדשה', 'הכול נשמר בחשבון: אפשר לסגור באמצע ולהמשיך מאותו נר, או להתחיל סימולציה חדשה.'),
  ];
};
