import { createAuth } from '@keystone-6/auth';
import { statelessSessions } from '@keystone-6/core/session';
import { verifyToken } from './session';

/**
 * Authentication wiring.
 *
 *  - `createAuth` gives the Admin UI a sign-in page + the
 *    `authenticateUserWithPassword` mutation and `initFirstItem` flow.
 *  - The session below is a COMBINED strategy:
 *      1. If an `Authorization: Bearer <jwt>` header is present (React / mobile
 *         API clients), resolve the user from the JWT.
 *      2. Otherwise fall back to the encrypted cookie session (Admin UI).
 *    In both cases `withAuth` loads `sessionData` into `session.data`.
 */
const SESSION_SECRET =
  process.env.SESSION_SECRET || 'dev-session-secret-change-me-min-32-characters-long';
const SESSION_MAX_AGE = 60 * 60 * 8; // 8 hours

export const { withAuth } = createAuth({
  listKey: 'User',
  identityField: 'email',
  secretField: 'password',
  sessionData: 'id name email role isActive',
  initFirstItem: {
    // Shown by the Admin UI on first run when no users exist.
    fields: ['name', 'email', 'password'],
    itemData: { role: 'SUPER_ADMIN' },
    skipKeystoneWelcome: true,
  },
});

const cookieSession = statelessSessions({
  secret: SESSION_SECRET,
  maxAge: SESSION_MAX_AGE,
});

export const session = {
  async get({ context }: any) {
    const authHeader = context.req?.headers?.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const payload = verifyToken(authHeader.slice(7));
      if (payload?.sub) {
        // withAuth wraps this and loads `sessionData` for the itemId.
        return { listKey: 'User', itemId: payload.sub };
      }
    }
    return cookieSession.get({ context });
  },
  async start(args: any) {
    return cookieSession.start(args);
  },
  async end(args: any) {
    return cookieSession.end(args);
  },
};
