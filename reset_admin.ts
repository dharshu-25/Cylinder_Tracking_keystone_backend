import 'dotenv/config';
import { getContext } from '@keystone-6/core/context';
import * as PrismaModule from '@prisma/client';
import config from './keystone';

async function main() {
  const ctx = getContext(config, PrismaModule).sudo();
  const existing = await ctx.query.User.findMany({
    where: { email: { equals: 'admin@cylinder.local' } },
    query: 'id',
  });
  if (existing.length) {
    await ctx.query.User.updateOne({
      where: { id: existing[0].id },
      data: { password: 'ChangeMe@12345', isActive: true, role: 'SUPER_ADMIN' },
    });
    console.log('Reset existing admin password to ChangeMe@12345');
  } else {
    await ctx.query.User.createOne({
      data: {
        name: 'Super Admin',
        email: 'admin@cylinder.local',
        password: 'ChangeMe@12345',
        role: 'SUPER_ADMIN',
      },
    });
    console.log('Created admin@cylinder.local / ChangeMe@12345');
  }
}

main().then(() => process.exit(0)).catch((e) => {
  console.error(e);
  process.exit(1);
});
