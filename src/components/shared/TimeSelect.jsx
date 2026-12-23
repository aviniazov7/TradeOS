import SelectDropdown from './SelectDropdown';

// Half-hour steps: round times, and a list short enough to scan.
const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const t = `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  return { value: t, label: t };
});

// Styled time picker (SelectDropdown, like every other picker in the app).
// The native <input type="time"> looks different in every browser and shows
// AM/PM in some of them. A value between the steps (00:21) is kept as an extra
// option so it still displays until the user picks a new one.
export default function TimeSelect({ value, onChange, ariaLabel, className = 'w-24', compact = true }) {
  const options = TIME_OPTIONS.some((o) => o.value === value)
    ? TIME_OPTIONS
    : [{ value, label: value }, ...TIME_OPTIONS];
  return (
    <div className={className}>
      <SelectDropdown compact={compact} value={value} onChange={(v) => v && onChange(v)} options={options} ariaLabel={ariaLabel} />
    </div>
  );
}
