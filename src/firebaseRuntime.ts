import { getApp, getApps, initializeApp } from 'firebase/app';
import type { FirebaseOptions } from 'firebase/app';
import {
  createUserWithEmailAndPassword, getAuth, onAuthStateChanged,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import type { User } from 'firebase/auth';
import {
  doc, getFirestore, initializeFirestore, onSnapshot, persistentLocalCache, runTransaction, serverTimestamp,
} from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { FamilyDocument, FamilyFirebaseConfig } from './cloud';
import { canonicalJson } from './jsonEquality';

// Family data is JSON-backed locally; strip undefined optional properties before
// Firestore receives it, matching local persistence and canonical comparisons.
const firestoreData = (data: FamilyDocument): FamilyDocument => JSON.parse(JSON.stringify(data)) as FamilyDocument;

const firestoreInstances = new Map<string, Firestore>();
function getServices(config: FamilyFirebaseConfig) {
  const appName = `setareh-${config.projectId}-${config.apiKey?.slice(-6) ?? 'default'}`;
  const app = getApps().some(item => item.name === appName) ? getApp(appName) : initializeApp(config as FirebaseOptions, appName);
  let db = firestoreInstances.get(appName);
  if (!db) {
    try { db = initializeFirestore(app, { localCache: persistentLocalCache() }); }
    catch { db = getFirestore(app); }
    firestoreInstances.set(appName, db);
  }
  return { auth: getAuth(app), db };
}

export function watchAuth(config: FamilyFirebaseConfig, callback: (user: User | null) => void, onError: (error: unknown) => void) {
  try { return onAuthStateChanged(getServices(config).auth, callback, onError); }
  catch (error) { onError(error); return () => undefined; }
}

export async function createFamilyAccount(config: FamilyFirebaseConfig, email: string, password: string) {
  return createUserWithEmailAndPassword(getServices(config).auth, email.trim(), password);
}

export async function loginFamilyAccount(config: FamilyFirebaseConfig, email: string, password: string) {
  return signInWithEmailAndPassword(getServices(config).auth, email.trim(), password);
}

export async function logoutFamilyAccount(config: FamilyFirebaseConfig) {
  await signOut(getServices(config).auth);
}

export function watchFamilyData(config: FamilyFirebaseConfig, userId: string, initialData: FamilyDocument, onData: (data: FamilyDocument) => boolean, onReady: () => void, onError: (error: unknown) => void) {
  const { db } = getServices(config);
  const reference = doc(db, 'families', userId);
  let cancelled = false;
  let creating = false;
  let seenExisting = false;
  const deliver = (cloudData: unknown) => {
    if (cancelled) return;
    if (!cloudData || typeof cloudData !== 'object' || Array.isArray(cloudData)) {
      onError(new Error('invalid-cloud-data'));
      return;
    }
    if (onData(cloudData as FamilyDocument)) onReady();
  };
  const unsubscribe = onSnapshot(reference, snapshot => {
    if (cancelled) return;
    if (!snapshot.exists()) {
      if (creating) return;
      creating = true;
      // A cached "missing" snapshot is not proof the server has no document.
      // The transaction rechecks on the server so two devices cannot overwrite
      // each other's existing family during first-time initialization.
      void runTransaction(db, async transaction => {
        const existing = await transaction.get(reference);
        if (existing.exists()) return { created: false, cloudData: existing.data().appData };
        transaction.set(reference, { appData: firestoreData(initialData), updatedAt: serverTimestamp() });
        return { created: true, cloudData: initialData };
      }).then(result => {
        if (!cancelled && !seenExisting) {
          if (result.created) onReady();
          else deliver(result.cloudData);
        }
      }).catch(error => { if (!cancelled) onError(error); }).finally(() => { creating = false; });
      return;
    }
    seenExisting = true;
    deliver(snapshot.data().appData);
  }, error => { if (!cancelled) onError(error); });
  return () => { cancelled = true; unsubscribe(); };
}

export async function writeFamilyData(config: FamilyFirebaseConfig, userId: string, data: FamilyDocument, base: FamilyDocument) {
  const { db } = getServices(config);
  const reference = doc(db, 'families', userId);
  await runTransaction(db, async transaction => {
    const existing = await transaction.get(reference);
    if (!existing.exists() || canonicalJson(existing.data().appData) !== canonicalJson(firestoreData(base))) {
      throw Object.assign(new Error('cloud-conflict'), { code: 'cloud-conflict' });
    }
    transaction.set(reference, { appData: firestoreData(data), updatedAt: serverTimestamp() });
  });
}
