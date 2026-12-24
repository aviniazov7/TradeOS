// The accessibility menu lives above the whole app (AccessibilityWidget). Anything that wants
// to open it sends this event.
export const OPEN_ACCESSIBILITY = 'openAccessibility';
export const openAccessibility = () => window.dispatchEvent(new Event(OPEN_ACCESSIBILITY));
