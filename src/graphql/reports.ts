import { graphql } from '@keystone-6/core';
import { roleHas } from '../access/roles';
import { exportRows } from '../utils/export';

function requireReports(context: any) {
  if (!roleHas(context.session?.data?.role, 'view_reports')) {
    throw new Error('Not authorized to view reports.');
  }
}

// ---- Filter input ----
const ReportFilter = graphql.inputObject({
  name: 'ReportFilter',
  fields: {
    brandId: graphql.arg({ type: graphql.ID }),
    warehouseId: graphql.arg({ type: graphql.ID }),
    outletId: graphql.arg({ type: graphql.ID }),
    dateFrom: graphql.arg({ type: graphql.String }),
    dateTo: graphql.arg({ type: graphql.String }),
    status: graphql.arg({ type: graphql.String }),
    movementType: graphql.arg({ type: graphql.String }),
  },
});

const ReportType = graphql.enum({
  name: 'ReportType',
  values: graphql.enumValues(['CYLINDER_MOVEMENT', 'STOCK', 'DAMAGE', 'COST_ANALYSIS']),
});

const ExportFormat = graphql.enum({
  name: 'ExportFormat',
  values: graphql.enumValues(['JSON', 'CSV', 'EXCEL', 'PDF']),
});

const ReportFile = graphql.object<{ filename: string; mimeType: string; base64: string }>()({
  name: 'ReportFile',
  fields: {
    filename: graphql.field({ type: graphql.nonNull(graphql.String) }),
    mimeType: graphql.field({ type: graphql.nonNull(graphql.String) }),
    base64: graphql.field({ type: graphql.nonNull(graphql.String) }),
  },
});

const ReportResult = graphql.object<{ rows: any[]; file: any }>()({
  name: 'ReportResult',
  fields: {
    rowCount: graphql.field({ type: graphql.nonNull(graphql.Int), resolve: (s) => s.rows.length }),
    // JSON rows for on-screen tables
    rows: graphql.field({
      type: graphql.list(graphql.nonNull(graphql.JSON)),
      resolve: (s) => s.rows,
    }),
    // populated only when a binary export format is requested
    file: graphql.field({ type: ReportFile, resolve: (s) => s.file }),
  },
});

// ---- helpers to build where clauses from filters ----
function dateWhere(f: any, field = 'createdAt') {
  const w: any = {};
  if (f?.dateFrom) w.gte = new Date(f.dateFrom).toISOString();
  if (f?.dateTo) w.lte = new Date(f.dateTo).toISOString();
  return Object.keys(w).length ? { [field]: w } : {};
}

async function buildRows(context: any, type: string, f: any): Promise<Record<string, any>[]> {
  const db = context.sudo();

  if (type === 'CYLINDER_MOVEMENT') {
    const moves = await db.query.CylinderMovement.findMany({
      where: {
        ...dateWhere(f),
        ...(f?.movementType ? { movementType: { equals: f.movementType } } : {}),
      },
      query: 'movementNumber movementType rfidNumber fromLocation toLocation createdAt cylinder { brand { name } } user { name }',
      orderBy: { createdAt: 'desc' },
    });
    return moves
      .filter((m: any) => !f?.brandId || m.cylinder?.brand?.name)
      .map((m: any) => ({
        movementNumber: m.movementNumber,
        type: m.movementType,
        rfid: m.rfidNumber,
        brand: m.cylinder?.brand?.name ?? '',
        from: m.fromLocation ?? '',
        to: m.toLocation ?? '',
        user: m.user?.name ?? '',
        date: m.createdAt,
      }));
  }

  if (type === 'STOCK') {
    const where: any = { deletedAt: { equals: null } };
    if (f?.brandId) where.brand = { id: { equals: f.brandId } };
    if (f?.warehouseId) where.currentWarehouse = { id: { equals: f.warehouseId } };
    if (f?.outletId) where.currentOutlet = { id: { equals: f.outletId } };
    if (f?.status) where.currentStatus = { equals: f.status };
    const cyls = await db.query.Cylinder.findMany({
      where,
      query: 'rfidNumber currentStatus currentLocation tareWeight currentWeight remainingGas brand { name } agency { name }',
    });
    return cyls.map((c: any) => ({
      rfid: c.rfidNumber, brand: c.brand?.name ?? '', agency: c.agency?.name ?? '',
      status: c.currentStatus, location: c.currentLocation ?? '',
      tare: c.tareWeight, current: c.currentWeight, remainingGas: c.remainingGas,
    }));
  }

  if (type === 'DAMAGE') {
    const where: any = { ...dateWhere(f, 'reportDate') };
    if (f?.brandId) where.brand = { id: { equals: f.brandId } };
    if (f?.status) where.status = { equals: f.status };
    const issues = await db.query.Issue.findMany({
      where,
      query: 'issueNumber issueType status rfidNumber currentLocation reportDate remarks brand { name } reportedBy { name }',
      orderBy: { reportDate: 'desc' },
    });
    return issues.map((i: any) => ({
      issueNumber: i.issueNumber, type: i.issueType, status: i.status,
      rfid: i.rfidNumber, brand: i.brand?.name ?? '', location: i.currentLocation ?? '',
      reportedBy: i.reportedBy?.name ?? '', date: i.reportDate, remarks: i.remarks ?? '',
    }));
  }

  if (type === 'COST_ANALYSIS') {
    const where: any = { deletedAt: { equals: null } };
    if (f?.brandId) where.brand = { id: { equals: f.brandId } };
    const cyls = await db.query.Cylinder.findMany({
      where,
      query: 'rfidNumber purchaseCost purchaseDate brand { name } agency { name }',
    });
    // aggregate per brand
    const byBrand: Record<string, { brand: string; count: number; totalCost: number }> = {};
    for (const c of cyls as any[]) {
      const b = c.brand?.name ?? 'Unknown';
      byBrand[b] ??= { brand: b, count: 0, totalCost: 0 };
      byBrand[b].count++;
      byBrand[b].totalCost += Number(c.purchaseCost ?? 0);
    }
    return Object.values(byBrand).map((r) => ({
      brand: r.brand, cylinders: r.count,
      totalCost: r.totalCost.toFixed(2),
      avgCost: (r.totalCost / Math.max(1, r.count)).toFixed(2),
    }));
  }

  return [];
}

export const reportQueries = {
  generateReport: graphql.field({
    type: ReportResult,
    args: {
      reportType: graphql.arg({ type: graphql.nonNull(ReportType) }),
      format: graphql.arg({ type: ExportFormat, defaultValue: 'JSON' }),
      filter: graphql.arg({ type: ReportFilter }),
    },
    resolve: async (_r, { reportType, format, filter }, context) => {
      requireReports(context);
      const rows = await buildRows(context, reportType, filter);
      let file = null;
      if (format && format !== 'JSON') {
        file = await exportRows(rows, `${reportType}_report`, format as 'CSV' | 'EXCEL' | 'PDF');
      }
      return { rows, file };
    },
  }),
};
