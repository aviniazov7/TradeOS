import { he } from 'date-fns/locale';

/** The free space kept between a window of dates and the edge of the screen. */
const MARGIN = 8;

/**
 * Moves a window of dates or hours sideways until all of it is on the screen. The
 * library only turns it to the other side of its field, and on a phone a window that
 * is wider than half the screen does not fit on either side of a field in a column.
 * A Floating UI middleware: `x` is where the window starts, from the left.
 */
export const insideScreen = {
  name: 'insideScreen',
  fn({ x, rects }) {
    const last = document.documentElement.clientWidth - rects.floating.width - MARGIN;
    return { x: Math.max(MARGIN, Math.min(x, last)) };
  },
};

/** What every date picker of the site shares. */
export const PICKER_PROPS = {
  portalId: 'datepicker-portal',
  popperModifiers: [insideScreen],
  locale: he,
  timeCaption: 'שעה',
};
