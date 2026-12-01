import { Capacitor, registerPlugin } from '@capacitor/core';

interface FamilyBackupPlugin {
  save(options: { name: string; text: string }): Promise<{ saved: boolean }>;
}
const FamilyBackup = registerPlugin<FamilyBackupPlugin>('FamilyBackup');

/** Returns saved only after Android confirms a completed write; web download cannot be verified. */
export async function saveBackup(name: string, text: string): Promise<'saved' | 'cancelled' | 'download-started'> {
  if (Capacitor.getPlatform() === 'android') {
    const result = await FamilyBackup.save({ name, text });
    return result.saved ? 'saved' : 'cancelled';
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  try {
    const link = document.createElement('a');
    link.href = url; link.download = name; link.click();
  } finally { window.setTimeout(() => URL.revokeObjectURL(url), 60_000); }
  return 'download-started';
}
