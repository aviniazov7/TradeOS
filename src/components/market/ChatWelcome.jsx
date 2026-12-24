import { CalendarRange, Clock, ImagePlus, ShieldCheck, Target, TrendingDown } from 'lucide-react';

const QUESTIONS = [
  { Icon: TrendingDown, text: 'איפה אני מפסיד הכי הרבה?' },
  { Icon: Target, text: 'איזו אסטרטגיה הכי טובה שלי?' },
  { Icon: CalendarRange, text: 'מה השתנה החודש?' },
  { Icon: Clock, text: 'באילו שעות אני סוחר הכי טוב?' },
];

function Start({ icon: Icon, text, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2.5 rounded-2xl border border-border-primary bg-bg-tertiary/60 px-3 py-3 text-right transition-colors hover:border-accent-primary/40 hover:bg-accent-primary/5 cursor-pointer md:px-4"
    >
      <Icon className="h-4 w-4 shrink-0 text-accent-hover" aria-hidden />
      <span className="text-[13px] leading-snug text-text-primary md:text-sm">{text}</span>
    </button>
  );
}

/** An empty chat: what it can do, one tap from each. */
export default function ChatWelcome({ onQuestion, onCheck, onPicture }) {
  return (
    <div className="m-auto w-full max-w-xl py-2 text-center">
      <h2 className="text-xl font-bold text-text-primary md:text-2xl">שאל על המסחר שלך</h2>
      <p className="mx-auto mt-1.5 max-w-md text-balance text-[13px] leading-relaxed text-text-secondary md:text-sm">
        תשובות מתוך העסקאות שלך, ניתוח של צילומי גרף והסבר על כל מושג
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {QUESTIONS.map(({ Icon, text }) => <Start key={text} icon={Icon} text={text} onClick={() => onQuestion(text)} />)}
        <Start icon={ShieldCheck} text="בדיקת הסיכון והתוכנית שלי" onClick={onCheck} />
        <Start icon={ImagePlus} text="ניתוח של צילום גרף" onClick={onPicture} />
      </div>
    </div>
  );
}
