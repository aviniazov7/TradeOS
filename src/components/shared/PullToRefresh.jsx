import { useRef, useState, useCallback, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { newVersionIsOut, refreshData } from '../../utils/pageRefresh';
import { endPull, restOfClimb, showPull, showRefreshing } from '../../utils/pullToRefresh';

const THRESHOLD = 80;
const MAX_PULL = 120;
/** A smaller pull is a tap or the start of a scroll. */
const START = 10;

// Walk up from the content wrapper to find the nearest vertically
// scrollable ancestor. In this app the scroll happens inside a div with
// `overflow-y: auto`, not on `window`, so checking window.scrollY would
// always be 0 and falsely report "at top" mid-page.
function getScrollParent(el) {
  let node = el?.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export default function PullToRefresh({ children }) {
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef(0);
  const pulling = useRef(false);
  // Mirrors pulling.current for render: the content follows the finger with no
  // transition while pulling, and eases back once released.
  const [isPulling, setIsPulling] = useState(false);
  const contentRef = useRef(null);
  const open = useRef(false);

  const isAtTop = () => {
    const scroller = getScrollParent(contentRef.current);
    return scroller ? scroller.scrollTop <= 0 : window.scrollY <= 0;
  };

  const handleTouchStart = useCallback((e) => {
    // Don't refresh while modal/form is open
    if (!isAtTop() || refreshing || document.body.style.overflow === 'hidden') return;
    startY.current = e.touches[0].clientY;
    pulling.current = true;
    setIsPulling(true);
  }, [refreshing]);

  const handleTouchMove = useCallback((e) => {
    if (!pulling.current || refreshing) return;
    const diff = e.touches[0].clientY - startY.current;
    if (diff < 0) {
      pulling.current = false;
      setIsPulling(false);
      setPullDistance(0);
      endPull();
      return;
    }
    // Suppress the native iOS rubber-band bounce so our own indicator
    // is visible instead of being masked by the container overscroll.
    if (e.cancelable) e.preventDefault();
    // Damped pull effect
    const distance = Math.min(diff * 0.4, MAX_PULL);
    setPullDistance(distance);
    if (distance > START) showPull((distance - START) / (THRESHOLD - START));
    else endPull();
  }, [refreshing]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    showRefreshing();
    const start = Date.now();
    const data = refreshData();
    if (await newVersionIsOut()) {
      window.location.reload();
      return;
    }
    await data;
    await new Promise((done) => { setTimeout(done, restOfClimb(Date.now() - start)); });
    if (!open.current) return;
    setRefreshing(false);
    endPull();
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (!pulling.current) return;
    pulling.current = false;
    setIsPulling(false);
    setPullDistance(0);
    if (pullDistance >= THRESHOLD) refresh();
    else endPull();
  }, [pullDistance, refresh]);
  // The system took the touch (a call, the app switcher): nobody let go of the page.
  const handleTouchCancel = useCallback(() => {
    if (!pulling.current) return;
    pulling.current = false;
    setIsPulling(false);
    setPullDistance(0);
    endPull();
  }, []);

  useEffect(() => {
    // Only enable on touch devices
    const isTouchDevice = 'ontouchstart' in window;
    if (!isTouchDevice) return;

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    // Non-passive so handleTouchMove can preventDefault the iOS overscroll.
    document.addEventListener('touchmove', handleTouchMove, { passive: false });
    document.addEventListener('touchend', handleTouchEnd, { passive: true });
    document.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('touchend', handleTouchEnd);
      document.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [handleTouchStart, handleTouchMove, handleTouchEnd, handleTouchCancel]);

  useEffect(() => {
    open.current = true;
    return () => { open.current = false; endPull(); };
  }, []);

  const progress = Math.min(pullDistance / THRESHOLD, 1);

  return (
    <>
      {/* On a phone the line in the header shows the pull. A tablet has no logo there. */}
      <div
        data-testid="pull-circle"
        className="fixed top-[5.5rem] left-0 right-0 z-40 hidden md:flex justify-center pointer-events-none transition-opacity duration-200 lg:hidden"
        style={{ opacity: refreshing || pullDistance > START ? 1 : 0, transform: `translateY(${pullDistance * 0.3}px)` }}
      >
        <div className="bg-bg-secondary border border-border-primary rounded-full p-2 shadow-lg">
          <RefreshCw
            className={`w-5 h-5 text-accent-primary ${refreshing ? 'animate-spin' : ''}`}
            style={{ transform: refreshing ? undefined : `rotate(${progress * 360}deg)`, transition: 'transform 0.1s ease' }}
          />
        </div>
      </div>
      <p className="sr-only" role="status">{refreshing ? 'הנתונים מתרעננים' : ''}</p>
      {/* Content with pull offset */}
      <div
        ref={contentRef}
        style={{ transform: pullDistance > 0 ? `translateY(${pullDistance * 0.3}px)` : undefined, transition: isPulling ? 'none' : 'transform 0.3s ease' }}
      >
        {children}
      </div>
    </>
  );
}
