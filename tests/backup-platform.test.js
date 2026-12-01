// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ platform: 'android', save: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => mocks.platform }, registerPlugin: () => ({ save: mocks.save }) }));
import { saveBackup } from '../src/backup';
afterEach(() => { vi.restoreAllMocks(); mocks.save.mockReset(); mocks.platform = 'android'; });
it('distinguishes actual native save from cancellation and write failure', async () => {
  mocks.save.mockResolvedValueOnce({ saved: false }).mockResolvedValueOnce({ saved: true }).mockRejectedValueOnce(new Error('write failed'));
  expect(await saveBackup('setareh-backup.json','سلام')).toBe('cancelled');
  expect(await saveBackup('setareh-backup.json','سلام')).toBe('saved');
  await expect(saveBackup('setareh-backup.json','سلام')).rejects.toThrow('write failed');
  expect(mocks.save).toHaveBeenCalledWith({name:'setareh-backup.json',text:'سلام'});
});
it('does not claim the browser confirmed a download', async () => {
  mocks.platform = 'web';
  URL.createObjectURL = vi.fn(() => 'blob:example'); URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  expect(await saveBackup('setareh-backup.json','{}')).toBe('download-started');
});
