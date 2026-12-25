import { useCallback, useEffect, useRef, useState } from 'react';
import { askSimulatorCoach } from '../../../services/aiCoachService';
import { coachFacts } from '../../../utils/replayCoach';

/**
 * The simulator's AI. Takes one question at a time, and keeps the answer while
 * another panel is open.
 * @param now  see coachFacts()
 * @returns { answer: { question, at, tradeId, loading, text, error } | null, ask(question) }
 */
export function useSimulatorCoach(now) {
  const [answer, setAnswer] = useState(null);
  const live = useRef({ here: false, busy: false, now });
  useEffect(() => { live.current.now = now; });
  useEffect(() => {
    const { current } = live;
    current.here = true;
    return () => { current.here = false; };
  }, []);

  const ask = useCallback(async (question) => {
    const { current } = live;
    if (current.busy) return;
    current.busy = true;
    const { facts, ...about } = coachFacts(question, current.now);
    setAnswer({ question, ...about, loading: true });
    let result;
    try {
      result = { text: await askSimulatorCoach({ focus: question, ...facts }) };
    } catch (err) {
      result = { error: err.message };
    }
    current.busy = false;
    if (current.here) setAnswer({ question, ...about, ...result });
  }, []);

  return { answer, ask };
}
