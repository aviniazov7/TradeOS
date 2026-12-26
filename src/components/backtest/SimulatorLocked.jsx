import { useNavigate } from 'react-router-dom';
import { BrainCircuit, ChartCandlestick, Crown, History, LayoutGrid, Lock, Target } from 'lucide-react';

const POINTS = [
  { Icon: ChartCandlestick, text: 'גרף מהעבר שמתקדם נר אחרי נר: קריפטו, זהב, פורקס ומדדים' },
  { Icon: Target, text: 'כניסה, סטופ וכמה יעדים ישר על הגרף, והתוצאה ב-R נשמרת לבד ביומן' },
  { Icon: LayoutGrid, text: 'עד 4 גרפים יחד, עם אינדיקטורים, כלי ציור וצבעים שלך' },
  { Icon: BrainCircuit, text: 'AI שבודק את העסקה לפני הכניסה, ומסביר אחרי היציאה מה היה טוב ומה לשפר' },
  { Icon: History, text: 'ממשיכים מאותו נר, גם מחר וגם ממכשיר אחר' },
];

/** What a free account sees in the simulator's place. The chart code is not loaded for it. */
export default function SimulatorLocked() {
  const navigate = useNavigate();
  return (
    <div data-testid="simulator-locked" className="max-w-md mx-auto text-center py-8">
      <span className="inline-grid place-items-center w-14 h-14 rounded-2xl mb-4" style={{ background: 'var(--accent-gradient)' }}>
        <Lock className="w-6 h-6" style={{ color: '#06060a' }} />
      </span>
      <h2 className="text-lg font-bold text-text-primary">הסימולטור הוא חלק מ-Premium</h2>
      <p className="text-sm text-text-secondary leading-relaxed mt-2">מתאמנים על העבר כאילו הוא קורה עכשיו, ומגלים אם האסטרטגיה שלך עובדת לפני שמסכנים כסף.</p>
      <ul className="my-6 space-y-3 text-right">
        {POINTS.map(({ Icon, text }) => (
          <li key={text} className="flex items-start gap-3 text-sm text-text-primary">
            <Icon className="w-5 h-5 shrink-0 text-accent-hover" /> {text}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => navigate('/premium')} className="h-11 px-5 inline-flex items-center gap-2 rounded-xl bg-accent-muted hover:bg-accent-primary text-white text-sm font-bold transition-colors cursor-pointer">
        <Crown className="w-4 h-4" /> שדרוג ל-Premium
      </button>
    </div>
  );
}
