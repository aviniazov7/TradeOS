import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { m, AnimatePresence } from 'framer-motion';
import { Archive } from 'lucide-react';

export default function ArchiveAnimation({ isOpen, journalName, onComplete }) {
  const [phase, setPhase] = useState(isOpen ? 'opening' : 'idle');

  // Start over when the overlay opens or closes, in the same render.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setPhase(isOpen ? 'opening' : 'idle');
  }

  // Callers pass an inline onComplete. Reading it through a ref keeps the
  // timers below running across parent re-renders instead of restarting them.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => { onCompleteRef.current = onComplete; }, [onComplete]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const t1 = setTimeout(() => setPhase('closing'), 800);
    const t2 = setTimeout(() => {
      setPhase('done');
      onCompleteRef.current?.();
    }, 1600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [isOpen]);

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <m.div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.85)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          {/* Archive box */}
          <m.div
            initial={{ scale: 0.3, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 200, damping: 20 }}
          >
            <Archive className="w-20 h-20 text-amber-500" />
          </m.div>

          {/* Journal name floating into archive */}
          <m.p
            className="text-lg font-semibold text-text-primary mt-6"
            initial={{ opacity: 1, y: 0 }}
            animate={phase === 'closing' || phase === 'done'
              ? { opacity: 0, y: -30, scale: 0.5 }
              : { opacity: 1, y: 0 }
            }
            transition={{ duration: 0.5 }}
          >
            {journalName}
          </m.p>

          {/* "Archived" text */}
          <m.p
            className="text-sm text-amber-500 mt-3 font-medium"
            initial={{ opacity: 0, y: 10 }}
            animate={phase === 'closing' || phase === 'done'
              ? { opacity: 1, y: 0 }
              : { opacity: 0, y: 10 }
            }
            transition={{ duration: 0.4 }}
          >
            הועבר לארכיון
          </m.p>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
