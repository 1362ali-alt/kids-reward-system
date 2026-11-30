// Firestore maps do not guarantee key order. Compare JSON values recursively,
// retaining array order while ignoring only object-key ordering.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function sameSerializedJson(first: string, second: string): boolean {
  if (first === second) return true;
  try { return canonicalJson(JSON.parse(first)) === canonicalJson(JSON.parse(second)); }
  catch { return false; }
}
