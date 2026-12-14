// Day labels under the home-page equity chart.

const fmtDate = (ms) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1}`; };
const dayKey = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

// Date labels under the chart. Points are spaced by trade, not by time, so
// several trades on one day used to print that day three times ("7/12 7/12
// 7/12"). Label each day once, at its first trade (the last day at the last
// point, so the right edge shows where the line ends), and keep at most
// `count` labels spread across the days.
export function pickDateLabels(points, count) {
  const days = [];
  (points || []).forEach((p, index) => {
    if (!p?.t) return;
    const key = dayKey(p.t);
    const last = days[days.length - 1];
    if (last && last.key === key) last.lastIndex = index;
    else days.push({ key, index, lastIndex: index, t: p.t });
  });
  if (!days.length) return [];
  let picked = days;
  if (days.length > count) {
    const n = Math.max(2, count);
    picked = [];
    for (let i = 0; i < n; i += 1) {
      const day = days[Math.round((i / (n - 1)) * (days.length - 1))];
      if (picked[picked.length - 1] !== day) picked.push(day);
    }
  }
  return picked.map((day, i) => ({
    index: i === picked.length - 1 && picked.length > 1 ? day.lastIndex : day.index,
    text: fmtDate(day.t),
  }));
}

// Two days a few trades apart would print on top of each other. Keep the
// first and the last label and drop any label closer than `minGap` pixels to
// the one before it (or to the last one).
export function spaceLabels(labels, minGap = 44) {
  if (labels.length <= 2) return labels;
  const last = labels[labels.length - 1];
  const kept = [labels[0]];
  for (const label of labels.slice(1, -1)) {
    const prev = kept[kept.length - 1];
    if (label.x - prev.x >= minGap && last.x - label.x >= minGap) kept.push(label);
  }
  if (last.x - kept[kept.length - 1].x >= minGap || kept.length === 1) kept.push(last);
  else kept[kept.length - 1] = last;
  return kept;
}
