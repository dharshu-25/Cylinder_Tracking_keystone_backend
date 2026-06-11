import 'dotenv/config';
import { getContext } from '@keystone-6/core/context';
import * as PrismaModule from '@prisma/client';
import config from '../../keystone';

/**
 * Idempotent seed: creates the bootstrap admin, roles' users, masters and a
 * handful of cylinders. Run with:  npm run seed
 */
async function seed() {
  const context = getContext(config, PrismaModule).sudo();

  const upsert = async (listKey: string, where: any, data: any) => {
    const existing = await (context.query as any)[listKey].findMany({ where, query: 'id' });
    if (existing.length) return existing[0];
    return (context.query as any)[listKey].createOne({ data, query: 'id' });
  };

  console.log('Seeding users…');
  const adminPass = process.env.INIT_ADMIN_PASSWORD || 'ChangeMe@12345';
  const adminEmail = process.env.INIT_ADMIN_EMAIL || 'admin@cylinder.local';
  const users = [
    { name: 'Super Admin', email: adminEmail, role: 'SUPER_ADMIN', password: adminPass },
    { name: 'Wendy Warehouse', email: 'warehouse@cylinder.local', role: 'WAREHOUSE_MANAGER', password: 'Passw0rd@123' },
    { name: 'Oscar Outlet', email: 'outlet@cylinder.local', role: 'OUTLET_MANAGER', password: 'Passw0rd@123' },
    { name: 'Olivia Operator', email: 'operator@cylinder.local', role: 'OPERATOR', password: 'Passw0rd@123' },
    { name: 'Victor Viewer', email: 'viewer@cylinder.local', role: 'VIEWER', password: 'Passw0rd@123' },
  ];
  for (const u of users) await upsert('User', { email: { equals: u.email } }, u);

  console.log('Seeding brands…');
  const brandData = [
    { name: 'HP Gas', standardWeight: '19.00' },
    { name: 'Bharat Gas', standardWeight: '19.00' },
    { name: 'Indian Gas', standardWeight: '19.00' },
    { name: 'Total Gas', standardWeight: '21.00' },
  ];
  const brands: Record<string, any> = {};
  for (const b of brandData) brands[b.name] = await upsert('Brand', { name: { equals: b.name } }, b);

  console.log('Seeding weight configs…');
  for (const b of brandData) {
    const tare = b.name === 'Total Gas' ? '3.50' : '3.00';
    await upsert(
      'CylinderWeightConfig',
      { brand: { name: { equals: b.name } } },
      { brand: { connect: { id: brands[b.name].id } }, totalWeight: b.standardWeight, tareWeight: tare }
    );
  }

  console.log('Seeding agencies…');
  const agencyData = [
    { name: 'HP Agency North', brand: 'HP Gas', contactPerson: 'R. Kumar', phone: '+91 98400 11111', gstin: '33AAAAA1111A1Z1' },
    { name: 'Bharat Central', brand: 'Bharat Gas', contactPerson: 'A. Raman', phone: '+91 98400 44444', gstin: '33BBBBB2222B1Z2' },
    { name: 'Indian Prime', brand: 'Indian Gas', contactPerson: 'K. Selvam', phone: '+91 98400 66666', gstin: '33CCCCC3333C1Z3' },
    { name: 'Total Energy', brand: 'Total Gas', contactPerson: 'V. Joseph', phone: '+91 98400 77777', gstin: '33DDDDD4444D1Z4' },
  ];
  const agencies: Record<string, any> = {};
  for (const a of agencyData) {
    agencies[a.name] = await upsert(
      'PartnerAgency',
      { name: { equals: a.name } },
      { ...a, brand: { connect: { id: brands[a.brand].id } } }
    );
  }

  console.log('Seeding warehouse & outlets…');
  const warehouse = await upsert(
    'Warehouse',
    { code: { equals: 'WH-001' } },
    { name: 'Aaladipattiyan Central WH', code: 'WH-001', location: 'Aaladipattiyan', managerName: 'Suresh M.' }
  );
  const outlets: any[] = [];
  for (let i = 1; i <= 4; i++) {
    outlets.push(
      await upsert(
        'Outlet',
        { code: { equals: `OUT-0${i}` } },
        { name: `Outlet 0${i}`, code: `OUT-0${i}`, managerName: `Mgr ${i}`, warehouse: { connect: { id: warehouse.id } } }
      )
    );
  }

  console.log('Seeding cylinders…');
  const statuses = ['ASSIGNED', 'AT_OUTLET', 'AVAILABLE'];
  for (let i = 0; i < 12; i++) {
    const bName = brandData[i % 4].name;
    const tare = bName === 'Total Gas' ? 3.5 : 3;
    const std = bName === 'Total Gas' ? 21 : 19;
    const status = statuses[i % 3];
    const gas = status === 'AT_OUTLET' ? 3 : status === 'AVAILABLE' ? 0 : std - tare;
    await upsert(
      'Cylinder',
      { rfidNumber: { equals: `RF${100234 + i}` } },
      {
        rfidNumber: `RF${100234 + i}`,
        brand: { connect: { id: brands[bName].id } },
        agency: { connect: { id: agencies[agencyData[i % 4].name].id } },
        tareWeight: tare.toFixed(2),
        currentWeight: (tare + gas).toFixed(2),
        purchaseCost: (950 + (i % 5) * 25).toFixed(2),
        currentStatus: status,
        currentLocation: status === 'AT_OUTLET' ? outlets[i % 4].name : 'Aaladipattiyan Central WH',
        ...(status === 'AT_OUTLET'
          ? { currentOutlet: { connect: { id: outlets[i % 4].id } } }
          : status === 'ASSIGNED'
          ? { currentWarehouse: { connect: { id: warehouse.id } } }
          : {}),
      }
    );
  }

  console.log('✅ Seed complete.');
  console.log(`   Admin login → ${adminEmail} / ${adminPass}`);
}

seed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
