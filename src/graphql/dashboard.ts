import { graphql } from '@keystone-6/core';
import { roleHas } from '../access/roles';

function requireDashboard(context: any) {
  const role = context.session?.data?.role;
  if (!roleHas(role, 'view_dashboard')) throw new Error('Not authorized to view the dashboard.');
}

const activeWhere = { deletedAt: { equals: null } };

// ---- Output types ----
const DashboardStats = graphql.object<{
  totalCylinders: number; filledCylinders: number; emptyCylinders: number;
  warehouseStock: number; outletStock: number; inTransit: number;
  damagedCylinders: number; leakageCount: number; lowWeightCount: number; openIssues: number;
}>()({
  name: 'DashboardStats',
  fields: {
    totalCylinders: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    filledCylinders: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    emptyCylinders: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    warehouseStock: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    outletStock: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    inTransit: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    damagedCylinders: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    leakageCount: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    lowWeightCount: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    openIssues: graphql.field({ type: graphql.nonNull(graphql.Int) }),
  },
});

const BrandDistribution = graphql.object<{ brand: string; count: number; assigned: number; atOutlet: number; available: number }>()({
  name: 'BrandDistribution',
  fields: {
    brand: graphql.field({ type: graphql.nonNull(graphql.String) }),
    count: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    assigned: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    atOutlet: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    available: graphql.field({ type: graphql.nonNull(graphql.Int) }),
  },
});

const DailyMovement = graphql.object<{ date: string; agencyReceipt: number; distribution: number; outletTransfer: number; returned: number }>()({
  name: 'DailyMovement',
  fields: {
    date: graphql.field({ type: graphql.nonNull(graphql.String) }),
    agencyReceipt: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    distribution: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    outletTransfer: graphql.field({ type: graphql.nonNull(graphql.Int) }),
    returned: graphql.field({ type: graphql.nonNull(graphql.Int) }),
  },
});

const StockAnalysis = graphql.object<{ location: string; type: string; stock: number }>()({
  name: 'StockAnalysis',
  fields: {
    location: graphql.field({ type: graphql.nonNull(graphql.String) }),
    type: graphql.field({ type: graphql.nonNull(graphql.String) }),
    stock: graphql.field({ type: graphql.nonNull(graphql.Int) }),
  },
});

export const dashboardQueries = {
  dashboardStats: graphql.field({
    type: DashboardStats,
    resolve: async (_r, _a, context) => {
      requireDashboard(context);
      const db = context.sudo();
      const C = db.db.Cylinder;
      const I = db.db.Issue;

      const [
        totalCylinders, assigned, atOutlet, available, inTransit,
        damaged, leakage, lowWeight, openIssues,
      ] = await Promise.all([
        C.count({ where: activeWhere }),
        C.count({ where: { ...activeWhere, currentStatus: { equals: 'ASSIGNED' } } }),
        C.count({ where: { ...activeWhere, currentStatus: { equals: 'AT_OUTLET' } } }),
        C.count({ where: { ...activeWhere, currentStatus: { equals: 'AVAILABLE' } } }),
        C.count({ where: { ...activeWhere, currentWarehouse: null, currentOutlet: null, currentStatus: { not: { equals: 'AVAILABLE' } } } }),
        I.count({ where: { issueType: { equals: 'DAMAGE' }, status: { not: { equals: 'RESOLVED' } } } }),
        I.count({ where: { issueType: { equals: 'LEAKAGE' }, status: { not: { equals: 'RESOLVED' } } } }),
        I.count({ where: { issueType: { equals: 'LOW_WEIGHT' }, status: { not: { equals: 'RESOLVED' } } } }),
        I.count({ where: { status: { equals: 'OPEN' } } }),
      ]);

      return {
        totalCylinders,
        filledCylinders: assigned + atOutlet, // hold gas
        emptyCylinders: available,            // tare only
        warehouseStock: assigned,
        outletStock: atOutlet,
        inTransit,
        damagedCylinders: damaged,
        leakageCount: leakage,
        lowWeightCount: lowWeight,
        openIssues,
      };
    },
  }),

  brandWiseDistribution: graphql.field({
    type: graphql.list(graphql.nonNull(BrandDistribution)),
    resolve: async (_r, _a, context) => {
      requireDashboard(context);
      const db = context.sudo();
      const brands = await db.db.Brand.findMany({ where: activeWhere });
      return Promise.all(
        brands.map(async (b: any) => {
          const base = { brand: { id: { equals: b.id } }, ...activeWhere };
          const [count, assigned, atOutlet, available] = await Promise.all([
            db.db.Cylinder.count({ where: base }),
            db.db.Cylinder.count({ where: { ...base, currentStatus: { equals: 'ASSIGNED' } } }),
            db.db.Cylinder.count({ where: { ...base, currentStatus: { equals: 'AT_OUTLET' } } }),
            db.db.Cylinder.count({ where: { ...base, currentStatus: { equals: 'AVAILABLE' } } }),
          ]);
          return { brand: b.name, count, assigned, atOutlet, available };
        })
      );
    },
  }),

  dailyMovementStats: graphql.field({
    type: graphql.list(graphql.nonNull(DailyMovement)),
    args: { days: graphql.arg({ type: graphql.Int, defaultValue: 7 }) },
    resolve: async (_r, { days }, context) => {
      requireDashboard(context);
      const db = context.sudo();
      const span = days ?? 7;
      const since = new Date(Date.now() - span * 24 * 60 * 60 * 1000);
      const moves = await db.db.CylinderMovement.findMany({
        where: { createdAt: { gte: since.toISOString() } },
      });

      const buckets: Record<string, any> = {};
      for (let i = span - 1; i >= 0; i--) {
        const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        buckets[d] = { date: d, agencyReceipt: 0, distribution: 0, outletTransfer: 0, returned: 0 };
      }
      for (const m of moves as any[]) {
        const d = new Date(m.createdAt).toISOString().slice(0, 10);
        if (!buckets[d]) continue;
        if (m.movementType === 'AGENCY_RECEIPT') buckets[d].agencyReceipt++;
        else if (m.movementType === 'DISTRIBUTION') buckets[d].distribution++;
        else if (m.movementType === 'OUTLET_TRANSFER') buckets[d].outletTransfer++;
        else if (m.movementType === 'RETURN') buckets[d].returned++;
      }
      return Object.values(buckets);
    },
  }),

  stockAnalysis: graphql.field({
    type: graphql.list(graphql.nonNull(StockAnalysis)),
    resolve: async (_r, _a, context) => {
      requireDashboard(context);
      const db = context.sudo();
      const [warehouses, outlets] = await Promise.all([
        db.db.Warehouse.findMany({ where: activeWhere }),
        db.db.Outlet.findMany({ where: activeWhere }),
      ]);
      const wh = await Promise.all(
        warehouses.map(async (w: any) => ({
          location: w.name, type: 'WAREHOUSE',
          stock: await db.db.Cylinder.count({ where: { ...activeWhere, currentWarehouse: { id: { equals: w.id } }, currentStatus: { equals: 'ASSIGNED' } } }),
        }))
      );
      const out = await Promise.all(
        outlets.map(async (o: any) => ({
          location: o.name, type: 'OUTLET',
          stock: await db.db.Cylinder.count({ where: { ...activeWhere, currentOutlet: { id: { equals: o.id } }, currentStatus: { equals: 'AT_OUTLET' } } }),
        }))
      );
      return [...wh, ...out];
    },
  }),
};
