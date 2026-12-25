// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import toast from 'react-hot-toast';
import { tell, tellDone, tellProblem } from './tell';

describe('a message of the simulator', () => {
  beforeEach(() => { vi.clearAllMocks(); });
  afterEach(() => { window.happyDOM.setViewport({ width: 1024, height: 768 }); });

  it('is on the screen once, however many times it is told', () => {
    // Every chart that fails to load says the same thing. The id makes them one.
    tellProblem('הבורסה לא ענתה');
    tellProblem('הבורסה לא ענתה');
    tellProblem('משהו אחר');
    expect(toast.error.mock.calls.map(([text, { id }]) => [text, id])).toEqual([
      ['הבורסה לא ענתה', 'הבורסה לא ענתה'], ['הבורסה לא ענתה', 'הבורסה לא ענתה'], ['משהו אחר', 'משהו אחר'],
    ]);
    tell('אין עדיין יום מסחר הבא');
    tellDone('חלק מהעסקה נסגר');
    expect(toast).toHaveBeenCalledWith('אין עדיין יום מסחר הבא', expect.objectContaining({ id: 'אין עדיין יום מסחר הבא' }));
    expect(toast.success).toHaveBeenCalledWith('חלק מהעסקה נסגר', expect.objectContaining({ id: 'חלק מהעסקה נסגר' }));
  });

  it('is under the top bar on a computer, where it covers no button', () => {
    tell('א');
    expect(toast.mock.lastCall[1]).toMatchObject({ position: 'top-center', style: { marginTop: 36 } });
    // A phone has the place of the rest of the app.
    window.happyDOM.setViewport({ width: 390, height: 800 });
    tell('א');
    expect(toast.mock.lastCall[1]).toEqual({ id: 'א' });
  });
});
