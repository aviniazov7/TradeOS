// What the AI is asked about a picture of a chart. One complete, professional read: the
// prompt on the server owns the structure and forbids entry and exit advice. Tight sections
// keep the request well under the limit of the vision model.
const ANALYSIS_PROMPT = 'נתח את הגרף שבתמונה ניתוח מקצועי ומלא לפי המבנה הקבוע (הטיה טכנית + 6 הסעיפים הממוספרים): מגמה ומבנה שוק, שלב במחזור ויקוף ואירועים (Spring/UTAD/LPS/LPSY), תבניות מחיר, אזורי תמיכה והתנגדות מרכזיים, נפח מול תנועת מחיר, ושני תרחישים (שורי ודובי) עם הרמה שמאשרת כל אחד והרמה שמבטלת אותו. כל סעיף 2-4 שורות, חד, בלי חזרות ובלי מילוי. כותרות נקיות בלי כוכביות, למשל "1. מבנה כללי".';

/** The question under a picture. What the trader wrote beside it is answered first. */
export const chartPrompt = (question) => (question
  ? `${ANALYSIS_PROMPT}\n\nהסוחר צירף שאלה. ענה עליה בקצרה לפני הניתוח: ${question}`
  : ANALYSIS_PROMPT);

/** Under every analysis. */
export const CHART_NOTE = 'הניתוח מופק אוטומטית למטרות לימוד ואינו ייעוץ השקעות. ההחלטות והאחריות הן של הסוחר בלבד.';
