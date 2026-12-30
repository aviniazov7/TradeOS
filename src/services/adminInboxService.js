// Admin mailbox. Firestore access for adminInbox lives here — components
// never import firebase/* themselves. Writes that create messages happen in
// the Worker (service account). The client only reads and updates read /
// archive flags, and only an admin can (see firestore.rules).
import {
  collection, query, orderBy, where, limit, onSnapshot,
  doc, getDocs, updateDoc, writeBatch, serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebaseDb';

const FEED = 'adminInbox';
const PAGE = 100;

function mapDoc(d) {
  return { id: d.id, ...d.data() };
}

export function subscribeAdminInboxItems(onItems, onError) {
  const q = query(collection(db, FEED), orderBy('createdAt', 'desc'), limit(PAGE));
  return onSnapshot(q, (snap) => onItems(snap.docs.map(mapDoc)), onError);
}

export function subscribeAdminMailboxUnread(onCount, onError) {
  const q = query(collection(db, FEED), where('read', '==', false), limit(PAGE));
  return onSnapshot(q, (snap) => onCount(snap.docs.filter((d) => d.data().archived !== true).length), onError);
}

function flagPatch({ read, archived }) {
  const patch = {};
  if (typeof read === 'boolean') {
    patch.read = read;
    patch.readAt = read ? serverTimestamp() : null;
  }
  if (typeof archived === 'boolean') {
    patch.archived = archived;
    patch.archivedAt = archived ? serverTimestamp() : null;
  }
  return patch;
}

export async function updateAdminInboxState(id, flags) {
  const patch = flagPatch(flags);
  if (!Object.keys(patch).length) return;
  await updateDoc(doc(db, FEED, id), patch);
}

export async function markAllAdminInboxRead(kind) {
  const snap = await getDocs(query(collection(db, FEED), where('read', '==', false), limit(400)));
  const docs = snap.docs.filter((d) => d.data().kind === kind && d.data().archived !== true);
  if (!docs.length) return 0;
  const patch = flagPatch({ read: true });
  const batch = writeBatch(db);
  docs.forEach((d) => batch.update(d.ref, patch));
  await batch.commit();
  return docs.length;
}
