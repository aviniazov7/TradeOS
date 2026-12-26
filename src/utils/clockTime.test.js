import { expect, it } from 'vitest';
import { clockText, readClock } from './clockTime';

it('reads an hour the way people type it', () => {
  expect(readClock('15')).toBe(900);
  expect(readClock('15:30')).toBe(930);
  expect(readClock('930')).toBe(570);
  expect(readClock(' 0:05 ')).toBe(5);
});

it('refuses what is not an hour', () => {
  for (const text of ['', '24', '12:60', '7:5', 'abc', '15:00:00']) expect(readClock(text)).toBeNull();
});

it('writes it back as HH:mm', () => {
  expect(clockText(0)).toBe('00:00');
  expect(clockText(905)).toBe('15:05');
});
