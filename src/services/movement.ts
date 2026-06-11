import { generateDocNumber } from './numbering';

export type MovementType =
  | 'AGENCY_RECEIPT'
  | 'DISTRIBUTION'
  | 'OUTLET_TRANSFER'
  | 'RETURN'
  | 'DAMAGE'
  | 'STATUS_CHANGE';

export interface MovementInput {
  cylinderId: string;
  rfidNumber: string;
  fromLocation?: string | null;
  toLocation?: string | null;
  movementType: MovementType;
  notes?: string | null;
}

/**
 * Append an entry to the Cylinder Movement Ledger.
 * Always run with sudo so it succeeds inside any operation's transaction,
 * regardless of the acting user's create permission on the ledger.
 */
export async function recordMovement(
  context: any,
  input: MovementInput
): Promise<void> {
  const sudo = context.sudo();
  const movementNumber = await generateDocNumber(sudo, 'CylinderMovement', 'movementNumber');
  const userId = context.session?.itemId ?? null;

  await sudo.db.CylinderMovement.createOne({
    data: {
      movementNumber,
      movementType: input.movementType,
      // These are non-nullable text fields (default ''); never pass null.
      rfidNumber: input.rfidNumber ?? '',
      fromLocation: input.fromLocation ?? '',
      toLocation: input.toLocation ?? '',
      notes: input.notes ?? '',
      cylinder: { connect: { id: input.cylinderId } },
      ...(userId ? { user: { connect: { id: userId } } } : {}),
    },
  });
}

/**
 * Update a cylinder's status + current location and write a STATUS_CHANGE /
 * typed movement entry in one shot. Used by all operation hooks.
 */
export async function moveCylinder(
  context: any,
  params: {
    cylinderId: string;
    rfidNumber: string;
    newStatus: 'ASSIGNED' | 'AT_OUTLET' | 'AVAILABLE';
    toLocation: string;
    fromLocation?: string | null;
    movementType: MovementType;
    warehouseId?: string | null;
    outletId?: string | null;
  }
): Promise<void> {
  const sudo = context.sudo();

  await sudo.db.Cylinder.updateOne({
    where: { id: params.cylinderId },
    data: {
      currentStatus: params.newStatus,
      currentLocation: params.toLocation,
      ...(params.warehouseId !== undefined
        ? { currentWarehouse: params.warehouseId ? { connect: { id: params.warehouseId } } : { disconnect: true } }
        : {}),
      ...(params.outletId !== undefined
        ? { currentOutlet: params.outletId ? { connect: { id: params.outletId } } : { disconnect: true } }
        : {}),
    },
  });

  await recordMovement(context, {
    cylinderId: params.cylinderId,
    rfidNumber: params.rfidNumber,
    fromLocation: params.fromLocation ?? null,
    toLocation: params.toLocation,
    movementType: params.movementType,
  });
}
