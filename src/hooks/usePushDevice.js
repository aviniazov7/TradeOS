import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { setUserSetting } from '../services/firestoreService';
import { askPushPermission, hasPushSubscription, onPushChange, pushSupported, subscribeToPush } from '../services/pushService';

const readPermission = () => (typeof Notification === 'undefined' ? 'denied' : Notification.permission);

/**
 * Notifications on this one device.
 *
 *   state    'unsupported' | 'blocked' | 'off' | 'checking' | 'on'
 *   enable   asks for permission when it is needed and registers the device.
 *            Resolves to false when the user said no. Call it first thing after
 *            a tap: Safari shows its question only then.
 */
export function usePushDevice() {
  const uid = useAuth().user?.uid;
  const supported = pushSupported();
  const [permission, setPermission] = useState(readPermission);
  const [registered, setRegistered] = useState(null);

  useEffect(() => {
    if (!supported) return undefined;
    let last = 0;
    const look = () => {
      if (readPermission() !== 'granted') return;
      last += 1;
      const mine = last;
      hasPushSubscription().then((yes) => { if (mine === last) setRegistered(yes); }).catch(() => {});
    };
    look();
    // Another place on the page can switch them on too.
    const stop = onPushChange(() => { setPermission(readPermission()); look(); });
    return () => { last = 0; stop(); };
  }, [supported]);

  const enable = async () => {
    let answer = permission;
    if (answer !== 'granted') {
      answer = await askPushPermission();
      setPermission(answer);
    }
    if (answer !== 'granted') return false;
    await subscribeToPush();
    setRegistered(true);
    setUserSetting(uid, 'notifications', { pushEnabled: true }, true).catch(() => {});
    return true;
  };

  let state = 'off';
  if (!supported) state = 'unsupported';
  else if (permission === 'denied') state = 'blocked';
  else if (permission === 'granted' && registered !== false) state = registered ? 'on' : 'checking';

  return { state, enable };
}
