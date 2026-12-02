import { beforeEach, describe, expect, it, vi } from 'vitest';
const m = vi.hoisted(() => ({ callback: null, errorCallback: null, unsubscribe: vi.fn(), runTransaction: vi.fn(), setDoc: vi.fn() }));
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}), getApp: () => ({}) }));
vi.mock('firebase/auth', () => ({ getAuth: () => ({}), createUserWithEmailAndPassword: vi.fn(), onAuthStateChanged: vi.fn(), signInWithEmailAndPassword: vi.fn(), signOut: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: () => 'family', getFirestore: () => ({}), initializeFirestore: () => ({}), persistentLocalCache: () => ({}), serverTimestamp: () => 'timestamp',
  onSnapshot: (_ref, callback, errorCallback) => { m.callback = callback; m.errorCallback = errorCallback; return m.unsubscribe; },
  runTransaction: (...args) => m.runTransaction(...args), setDoc: m.setDoc,
}));
import { watchFamilyData } from '../src/firebaseRuntime';

const config = { apiKey: 'test', appId: 'test', projectId: 'test' };
const missing = { exists: () => false };
const present = data => ({ exists: () => true, data: () => ({ appData: data }) });
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
beforeEach(() => { vi.clearAllMocks(); m.callback = null; });

describe('cloud initialization', () => {
  it('creates a family only if the server transaction confirms it is absent', async () => {
    const transaction = { get: vi.fn().mockResolvedValue(missing), set: vi.fn() };
    m.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
    const onData = vi.fn().mockReturnValue(true), ready = vi.fn(), error = vi.fn();
    watchFamilyData(config, 'user', { version: 2 }, onData, ready, error);
    m.callback(missing);
    await tick();
    expect(transaction.get).toHaveBeenCalledWith('family');
    expect(transaction.set).toHaveBeenCalledWith('family', { appData: { version: 2 }, updatedAt: 'timestamp' });
    expect(onData).not.toHaveBeenCalled();
    expect(ready).toHaveBeenCalledOnce();
    expect(error).not.toHaveBeenCalled();
  });
  it('preserves a family created by another device after a missing cached snapshot', async () => {
    const transaction = { get: vi.fn().mockResolvedValue(present({ version: 2, family: 'remote' })), set: vi.fn() };
    m.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
    const onData = vi.fn().mockReturnValue(true), ready = vi.fn();
    watchFamilyData(config, 'user', { version: 2 }, onData, ready, vi.fn());
    m.callback(missing);
    await tick();
    expect(transaction.set).not.toHaveBeenCalled();
    expect(onData).toHaveBeenCalledWith({ version: 2, family: 'remote' });
    expect(ready).toHaveBeenCalledOnce();
  });
  it('does not mark rejected data as ready', () => {
    const onData = vi.fn().mockReturnValue(false), ready = vi.fn();
    watchFamilyData(config, 'user', { version: 2 }, onData, ready, vi.fn());
    m.callback(present({ version: 999 }));
    expect(onData).toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
  });
  it('does not deliver stale transaction results after a newer snapshot or unsubscribe', async () => {
    let resolve;
    m.runTransaction.mockReturnValue(new Promise(r => { resolve = r; }));
    const onData = vi.fn().mockReturnValue(true), ready = vi.fn();
    const unsubscribe = watchFamilyData(config, 'user', { version: 2 }, onData, ready, vi.fn());
    m.callback(missing);
    m.callback(present({ version: 2, family: 'newer' }));
    resolve({ created: false, cloudData: { version: 2, family: 'older' } });
    await tick();
    expect(onData).toHaveBeenCalledTimes(1);
    expect(onData).toHaveBeenCalledWith({ version: 2, family: 'newer' });
    unsubscribe();
    m.callback(present({ version: 2, family: 'late' }));
    expect(onData).toHaveBeenCalledTimes(1);
    expect(m.unsubscribe).toHaveBeenCalledOnce();
  });
});

describe('cloud compare-and-set writes', () => {
  it('writes only when the server still matches the baseline, ignoring map key order', async () => {
    const transaction = { get: vi.fn().mockResolvedValue(present({ children: [{ name: 'A', id: 'c' }], version: 2 })), set: vi.fn() };
    m.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
    const { writeFamilyData } = await import('../src/firebaseRuntime');
    const base = { version: 2, children: [{ id: 'c', name: 'A' }] };
    const changed = { ...base, children: [{ id: 'c', name: 'B' }] };
    await writeFamilyData(config, 'user', changed, base);
    expect(transaction.set).toHaveBeenCalledWith('family', { appData: changed, updatedAt: 'timestamp' });
  });
  it('rejects changed or missing remote data without writing', async () => {
    const { writeFamilyData } = await import('../src/firebaseRuntime');
    for (const snapshot of [present({ version: 3 }), missing]) {
      const transaction = { get: vi.fn().mockResolvedValue(snapshot), set: vi.fn() };
      m.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
      await expect(writeFamilyData(config, 'user', { version: 2 }, { version: 2 })).rejects.toMatchObject({ code: 'cloud-conflict' });
      expect(transaction.set).not.toHaveBeenCalled();
    }
  });
});

it('omits undefined optional fields from initial and subsequent Firestore writes', async () => {
  const transaction = { get: vi.fn().mockResolvedValue(missing), set: vi.fn() };
  m.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
  const data = { version: 2, children: [{ name: 'A', photo: undefined }], tasks: [{ routineId: undefined }] };
  watchFamilyData(config, 'user', data, vi.fn().mockReturnValue(true), vi.fn(), vi.fn());
  m.callback(missing); await tick();
  const clean = { version: 2, children: [{ name: 'A' }], tasks: [{}] };
  expect(transaction.set).toHaveBeenCalledWith('family', { appData: clean, updatedAt: 'timestamp' });
  transaction.get.mockResolvedValue(present(clean));
  const { writeFamilyData } = await import('../src/firebaseRuntime');
  await writeFamilyData(config, 'user', data, data);
  expect(transaction.set).toHaveBeenLastCalledWith('family', { appData: clean, updatedAt: 'timestamp' });
});
