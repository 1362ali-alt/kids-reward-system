export const MAX_EVIDENCE_PHOTO_LENGTH = 80_000;
export const MAX_EVIDENCE_PHOTOS_TOTAL = 450_000;
export const MAX_EVIDENCE_TEXT_LENGTH = 1000;

/** Downsize without cropping; return a compact JPEG data URL suitable for JSON backup. */
export async function prepareEvidencePhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) throw new Error('invalid-photo');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('invalid-photo')); image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('invalid-photo');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d'); if (!context) throw new Error('photo-unavailable');
    context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.7, 0.5, 0.3, 0.15]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (!blob || blob.type !== 'image/jpeg') throw new Error('photo-unavailable');
      const encoded = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('photo-unavailable')); reader.onerror = () => reject(new Error('photo-unavailable')); reader.readAsDataURL(blob); });
      if (encoded.length <= MAX_EVIDENCE_PHOTO_LENGTH) return encoded;
    }
    throw new Error('photo-too-large');
  } finally { URL.revokeObjectURL(url); }
}
export function isEvidencePhoto(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_EVIDENCE_PHOTO_LENGTH && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}
