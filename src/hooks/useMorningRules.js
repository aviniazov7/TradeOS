import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { setUserSetting, subscribeToUserSetting } from '../services/firestoreService';
import { MORNING_RULES_SETTING, normalizeRulesDoc } from '../utils/morningRules';

function sameDoc(a, b) {
  if (!a || !b || a.custom !== b.custom || a.rules.length !== b.rules.length) return false;
  return a.rules.every((r, i) => r === b.rules[i]);
}

// The signed-in trader's own morning rules. No document (or `rules: null`)
// means "follow the trading plan". The first edit writes
// users/{uid}/settings/morningRules.
export function useMorningRules() {
  const { user } = useAuth();
  const [remote, setRemote] = useState(undefined);
  const [optimistic, setOptimistic] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) {
      setRemote(null);
      setOptimistic(null);
      return undefined;
    }
    setRemote(undefined);
    return subscribeToUserSetting(user.uid, MORNING_RULES_SETTING, (data) => setRemote(data));
  }, [user]);

  const normalizedRemote = useMemo(
    () => (remote === undefined ? null : normalizeRulesDoc(remote)),
    [remote],
  );

  useEffect(() => {
    if (!optimistic || !normalizedRemote) return;
    if (sameDoc(optimistic, normalizedRemote)) setOptimistic(null);
  }, [optimistic, normalizedRemote]);

  const doc = optimistic || normalizedRemote;

  // `rules` is the new list, or null to follow the plan again.
  const save = useCallback(async (rules) => {
    const data = { rules: Array.isArray(rules) ? rules : null };
    setOptimistic(normalizeRulesDoc(data));
    if (!user) return;
    setSaving(true);
    try {
      await setUserSetting(user.uid, MORNING_RULES_SETTING, data);
    } catch (err) {
      setOptimistic(null);
      throw err;
    } finally {
      setSaving(false);
    }
  }, [user]);

  return { ready: remote !== undefined, saving, doc, save };
}
