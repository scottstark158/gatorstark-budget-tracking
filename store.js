// Everything that talks to Firebase. The screens in app.js only use this file's functions.
import * as fb from './firebase.js';
import { firebaseConfig } from './config.js';

export const configured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
export const demo = false;
let auth, db, stops = [];

export function start({ onUser, onBudget, onEntries, onError, since }) {
  const app = fb.initializeApp(firebaseConfig);
  auth = fb.initializeAuth(app, { persistence: fb.indexedDBLocalPersistence });
  db = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() })
  });
  fb.onAuthStateChanged(auth, user => {
    stops.forEach(stop => stop());
    stops = [];
    onUser(user && { uid: user.uid, email: user.email });
    if (!user) return;
    const meta = { includeMetadataChanges: true };
    stops.push(fb.onSnapshot(fb.doc(db, 'shared/budget'), meta,
      s => onBudget(s.data() || null, s.metadata), onError));
    stops.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'entries'), fb.where('month', '>=', since)), meta,
      s => onEntries(s.docs.map(d => ({ ...d.data(), id: d.id })), s.metadata), onError));
  });
}

export const signIn = (email, password) => fb.signInWithEmailAndPassword(auth, email, password);
export const resetPassword = email => fb.sendPasswordResetEmail(auth, email);

// Removes the copy of the data kept on this phone too.
export async function signOut() {
  stops.forEach(stop => stop());
  stops = [];
  await fb.signOut(auth);
  await fb.terminate(db);
  await fb.clearIndexedDbPersistence(db).catch(() => {});
}

// These resolve only once the server has the change. Offline, they wait and sync later.
export const newId = () => fb.doc(fb.collection(db, 'entries')).id;
export const saveEntry = ({ id, ...entry }) => fb.setDoc(fb.doc(db, 'entries', id), entry);
export const removeEntry = id => fb.deleteDoc(fb.doc(db, 'entries', id));
export const mergeBudget = patch => fb.setDoc(fb.doc(db, 'shared/budget'), patch, { merge: true });
