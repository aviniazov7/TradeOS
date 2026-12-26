import toast from 'react-hot-toast';

// On a computer the simulator has buttons along every side, so its messages
// come under the top bar, over the charts. The text is the id: the same message
// is never on the screen twice.
const place = (text) => ({
  id: text,
  ...(window.matchMedia?.('(min-width: 1024px)').matches ? { position: 'top-center', style: { marginTop: 36 } } : {}),
});

export const tell = (text) => toast(text, place(text));
export const tellDone = (text) => toast.success(text, place(text));
export const tellProblem = (text) => toast.error(text, place(text));
