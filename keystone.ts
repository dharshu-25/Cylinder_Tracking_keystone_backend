import 'dotenv/config';
import { config } from '@keystone-6/core';

import type { TypeInfo } from '.keystone/types';
import { lists, extendGraphqlSchema } from './schema';
import { withAuth, session } from './src/auth';

const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5432/cylinder_tracking?schema=public';

const PORT = Number(process.env.PORT || 3000);

// Allowed browser origins (web app + Admin UI). Comma-separated in production, e.g.
// CORS_ORIGINS="https://cylindertracking.com,https://admin.cylindertracking.com"
const CORS_ORIGINS = (
  process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:3000'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export default withAuth(config<TypeInfo>({
  db: {
    provider: 'postgresql',
    url: DATABASE_URL,
    enableLogging: process.env.NODE_ENV !== 'production',
  },

  server: {
    port: PORT,
    cors: { origin: CORS_ORIGINS, credentials: true },
  },

  // Combined session: cookie (Admin UI) + Bearer JWT (API clients).
  session: session as any,

  // File/image storage (local disk; swap to S3 in production).
  storage: {
    local_images: {
      kind: 'local',
      type: 'image',
      generateUrl: (path) => `${process.env.ASSET_BASE_URL || `http://localhost:${PORT}`}/images${path}`,
      serverRoute: { path: '/images' },
      storagePath: 'public/images',
    },
    local_files: {
      kind: 'local',
      type: 'file',
      generateUrl: (path) => `${process.env.ASSET_BASE_URL || `http://localhost:${PORT}`}/files${path}`,
      serverRoute: { path: '/files' },
      storagePath: 'public/files',
    },
  },

  lists,

  // Custom queries & mutations (dashboard, reports, auth).
  graphql: {
    extendGraphqlSchema,
  },

  ui: {
    // The Admin UI is for staff; gate it to signed-in users.
    // (createAuth also allows the initFirstItem + sign-in pages through.)
    isAccessAllowed: ({ session }: any) => !!session?.data?.isActive,
  },
}));
