/**
 * Document number generator.
 * Produces sequential, human-readable numbers per document type and day, e.g.:
 *   AGR-20260608-0001  (Agency Receipt)
 *   DST-20260608-0007  (Distribution)
 *
 * Uses a count of same-prefix docs for the day + 1. For very high concurrency,
 * replace with a dedicated Postgres sequence; this is safe for typical volumes.
 */
const PREFIX = {
  AgencyReceipt: 'AGR',
  Distribution: 'DST',
  OutletTransfer: 'TRF',
  Return: 'RET',
  CylinderMovement: 'MOV',
  Issue: 'ISS',
} as const;

export type DocType = keyof typeof PREFIX;

function yyyymmdd(d = new Date()): string {
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

export async function generateDocNumber(
  context: any,
  docType: DocType,
  field = 'docNumber'
): Promise<string> {
  const prefix = PREFIX[docType];
  const datePart = yyyymmdd();
  const like = `${prefix}-${datePart}-`;

  // Count existing documents for today to derive the next sequence.
  const sudo = context.sudo();
  const count: number = await (sudo.db as any)[docType].count({
    where: { [field]: { startsWith: like } },
  });

  const seq = String(count + 1).padStart(4, '0');
  return `${like}${seq}`;
}
