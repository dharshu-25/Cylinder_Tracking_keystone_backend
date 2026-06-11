import { graphql } from '@keystone-6/core';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { signToken } from '../auth/session';
import { logAudit } from '../hooks/audit';

/**
 * Custom authentication mutations:
 *   - login(email, password) → { token, user }
 *   - logout → Boolean (audit only; JWT is stateless, client discards token)
 *   - changePassword(currentPassword, newPassword)
 *   - requestPasswordReset(email) → Boolean (issues reset token)
 *   - resetPassword(token, newPassword)
 */

const AuthPayload = graphql.object<{
  token: string;
  id: string;
  name: string;
  email: string;
  role: string;
}>()({
  name: 'AuthPayload',
  fields: {
    token: graphql.field({ type: graphql.nonNull(graphql.String) }),
    id: graphql.field({ type: graphql.nonNull(graphql.ID) }),
    name: graphql.field({ type: graphql.nonNull(graphql.String) }),
    email: graphql.field({ type: graphql.nonNull(graphql.String) }),
    role: graphql.field({ type: graphql.nonNull(graphql.String) }),
  },
});

export const authMutations = {
  login: graphql.field({
    type: AuthPayload,
    args: {
      email: graphql.arg({ type: graphql.nonNull(graphql.String) }),
      password: graphql.arg({ type: graphql.nonNull(graphql.String) }),
    },
    resolve: async (_root, { email, password }, context) => {
      const sudo = context.sudo();
      // Read the raw row via Prisma to access the bcrypt password hash
      // (Keystone's db/query API does not expose the hash).
      const user = await context.prisma.user.findUnique({ where: { email } });
      if (!user) throw new Error('Invalid email or password.');
      if (!user.isActive || user.deletedAt) throw new Error('Account is inactive.');

      const ok = user.password ? await bcrypt.compare(password, user.password) : false;
      if (!ok) throw new Error('Invalid email or password.');

      await sudo.db.User.updateOne({ where: { id: String(user.id) }, data: { lastLogin: new Date().toISOString() } });
      await logAudit(context, { module: 'Auth', action: 'LOGIN', entityId: String(user.id), userId: String(user.id) });

      const token = signToken({ sub: String(user.id), role: user.role, email: user.email });
      return { token, id: String(user.id), name: user.name, email: user.email, role: user.role };
    },
  }),

  logout: graphql.field({
    type: graphql.Boolean,
    resolve: async (_root, _args, context) => {
      if (context.session?.itemId) {
        await logAudit(context, { module: 'Auth', action: 'LOGOUT', entityId: context.session.itemId });
      }
      return true;
    },
  }),

  changePassword: graphql.field({
    type: graphql.Boolean,
    args: {
      currentPassword: graphql.arg({ type: graphql.nonNull(graphql.String) }),
      newPassword: graphql.arg({ type: graphql.nonNull(graphql.String) }),
    },
    resolve: async (_root, { currentPassword, newPassword }, context) => {
      const userId = context.session?.itemId;
      if (!userId) throw new Error('Not authenticated.');
      if (newPassword.length < 8) throw new Error('New password must be at least 8 characters.');

      const sudo = context.sudo();
      const user = await context.prisma.user.findUnique({ where: { id: userId } });
      const ok = user?.password ? await bcrypt.compare(currentPassword, user.password) : false;
      if (!ok) throw new Error('Current password is incorrect.');

      await sudo.db.User.updateOne({ where: { id: userId }, data: { password: newPassword } });
      await logAudit(context, { module: 'Auth', action: 'PASSWORD_RESET', entityId: userId });
      return true;
    },
  }),

  requestPasswordReset: graphql.field({
    type: graphql.Boolean,
    args: { email: graphql.arg({ type: graphql.nonNull(graphql.String) }) },
    resolve: async (_root, { email }, context) => {
      const sudo = context.sudo();
      const user = await sudo.db.User.findOne({ where: { email } });
      // Always return true (do not leak which emails exist)
      if (!user) return true;

      const token = crypto.randomBytes(32).toString('hex');
      const expiry = new Date(Date.now() + 1000 * 60 * 60).toISOString(); // 1h
      await sudo.db.User.updateOne({
        where: { id: user.id },
        data: { resetToken: token, resetTokenExpiry: expiry },
      });
      // In production: email the token/link here.
      console.log(`[password-reset] token for ${email}: ${token}`);
      return true;
    },
  }),

  resetPassword: graphql.field({
    type: graphql.Boolean,
    args: {
      token: graphql.arg({ type: graphql.nonNull(graphql.String) }),
      newPassword: graphql.arg({ type: graphql.nonNull(graphql.String) }),
    },
    resolve: async (_root, { token, newPassword }, context) => {
      if (newPassword.length < 8) throw new Error('New password must be at least 8 characters.');
      const sudo = context.sudo();
      const users = await sudo.db.User.findMany({ where: { resetToken: { equals: token } } });
      const user = users[0];
      if (!user) throw new Error('Invalid or expired reset token.');

      const expiry = (user as any).resetTokenExpiry;
      if (!expiry || new Date(expiry).getTime() < Date.now()) {
        throw new Error('Reset token has expired.');
      }

      await sudo.db.User.updateOne({
        where: { id: user.id },
        data: { password: newPassword, resetToken: null, resetTokenExpiry: null },
      });
      await logAudit(context, { module: 'Auth', action: 'PASSWORD_RESET', entityId: user.id, userId: user.id });
      return true;
    },
  }),
};
