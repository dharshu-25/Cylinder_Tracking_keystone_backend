import { graphql } from '@keystone-6/core';
import { moveCylinder } from '../services/movement';

/**
 * Custom operation mutations.
 *
 * confirmOutletReceipt — the Outlet Receipt step. Distribution merely DISPATCHES
 * a cylinder (it stays ASSIGNED until received); the cylinder only becomes
 * AT_OUTLET when the outlet confirms receipt here.
 */
export const operationMutations = {
  confirmOutletReceipt: graphql.field({
    type: graphql.Boolean,
    args: {
      rfid: graphql.arg({ type: graphql.nonNull(graphql.String) }),
      outletId: graphql.arg({ type: graphql.nonNull(graphql.ID) }),
    },
    resolve: async (_root, { rfid, outletId }, context) => {
      if (!(context as any).session?.data?.isActive) throw new Error('Not authenticated.');
      const sudo = context.sudo();

      const found = await sudo.query.Cylinder.findMany({
        where: { rfidNumber: { equals: rfid } },
        take: 1,
        query: 'id',
      });
      const cyl = found[0];
      if (!cyl) throw new Error(`Cylinder ${rfid} not found.`);

      const outlet = await sudo.query.Outlet.findOne({
        where: { id: outletId },
        query: 'id name',
      });
      if (!outlet) throw new Error('Outlet not found.');

      await moveCylinder(context, {
        cylinderId: cyl.id,
        rfidNumber: rfid,
        newStatus: 'AT_OUTLET',
        toLocation: outlet.name ?? 'Outlet',
        fromLocation: 'Warehouse',
        movementType: 'DISTRIBUTION',
        warehouseId: null, // disconnect from warehouse
        outletId: outlet.id,
      });
      return true;
    },
  }),
};
