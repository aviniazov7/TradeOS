import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import Spotlight from '../shared/Spotlight';
import {
  UI_TOUR_REPLAY_EVENT,
  UI_TOUR_SHADE,
  UI_TOUR_STEPS,
  UI_TOUR_WIZARD_EVENT,
  isTourCandidate,
  isTourTargetVisible,
  noteTourCandidate,
  readTourSeen,
  shouldShowUiTour,
  tourCardPosition,
  tourTargetRect,
  visibleTourSteps,
  writeTourSeen,
} from '../../utils/uiTour';

export default function UiTour() {
  const { user, profile } = useAuth();
  const uid = user?.uid;
  const [seenUid, setSeenUid] = useState(null);
  const [seen, setSeen] = useState(false);
  const [replay, setReplay] = useState(false);
  const [wizardGate, setWizardGate] = useState('unknown');
  const [stepIndex, setStepIndex] = useState(0);
  const [steps, setSteps] = useState(() => UI_TOUR_STEPS.filter((step) => !step.optional));
  const [frame, setFrame] = useState(null);
  const [cardHeight, setCardHeight] = useState(176);
  const cardRef = useRef(null);
  const setCardNode = useCallback((node) => {
    cardRef.current = node;
    const next = node?.offsetHeight || 0;
    if (next) setCardHeight((height) => (height === next ? height : next));
  }, []);

  if (uid && uid !== seenUid) {
    setSeenUid(uid);
    setSeen(readTourSeen(uid));
    setReplay(false);
    setStepIndex(0);
  }

  useEffect(() => {
    noteTourCandidate(uid, profile?.onboardingCompleted);
  }, [uid, profile?.onboardingCompleted]);

  useEffect(() => {
    const onWizard = (event) => setWizardGate(event.detail?.open ? 'open' : 'closed');
    const onReplay = () => {
      setReplay(true);
      setStepIndex(0);
    };
    window.addEventListener(UI_TOUR_WIZARD_EVENT, onWizard);
    window.addEventListener(UI_TOUR_REPLAY_EVENT, onReplay);
    return () => {
      window.removeEventListener(UI_TOUR_WIZARD_EVENT, onWizard);
      window.removeEventListener(UI_TOUR_REPLAY_EVENT, onReplay);
    };
  }, []);

  const open = shouldShowUiTour({
    uid,
    profileKnown: profile != null,
    wizardClosed: wizardGate === 'closed',
    seen,
    candidate: isTourCandidate(uid, profile?.onboardingCompleted),
    replay,
  });

  useEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const nextSteps = visibleTourSteps(
        UI_TOUR_STEPS,
        (step) => isTourTargetVisible(document.querySelector(step.target)),
      );
      const usable = nextSteps.length ? nextSteps : UI_TOUR_STEPS.filter((step) => !step.optional);
      setSteps((prev) => {
        const same = prev.length === usable.length && prev.every((step, i) => step.id === usable[i].id);
        return same ? prev : usable;
      });
      setStepIndex((index) => Math.min(index, usable.length - 1));
      const current = usable[Math.min(stepIndex, usable.length - 1)];
      const rect = tourTargetRect(current ? document.querySelector(current.target) : null);
      const measured = cardRef.current?.offsetHeight;
      const card = tourCardPosition(
        rect,
        { width: window.innerWidth, height: window.innerHeight },
        measured || cardHeight,
      );
      const light = document.documentElement.classList.contains('light');
      setFrame({ rect, card, shade: light ? UI_TOUR_SHADE.light : UI_TOUR_SHADE.dark });
    };
    measure();
    window.addEventListener('resize', measure);
    document.getElementById('app-scroll')?.addEventListener('scroll', measure, { passive: true });
    return () => {
      window.removeEventListener('resize', measure);
      document.getElementById('app-scroll')?.removeEventListener('scroll', measure);
    };
  }, [open, stepIndex, cardHeight]);

  const finish = useCallback(() => {
    if (uid) writeTourSeen(uid);
    setSeen(true);
    setReplay(false);
    setStepIndex(0);
  }, [uid]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      finish();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, finish]);

  if (!open) return null;
  if (!steps.length || !frame) return null;
  return <Spotlight id="ui-tour" frame={frame} cardRef={setCardNode} steps={steps} index={Math.min(stepIndex, steps.length - 1)} onIndex={setStepIndex} onClose={finish} />;
}
