// Shared TypeScript types

export type Role =
  | 'SUPER_ADMIN'
  | 'WAREHOUSE_MANAGER'
  | 'OUTLET_MANAGER'
  | 'OPERATOR'
  | 'VIEWER';

export interface SessionData {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  warehouseId?: string | null;
  outletId?: string | null;
}

// Keystone session injected into context.session
export interface Session {
  itemId: string;
  data: SessionData;
}

// Convenience type for hook/access args
export type ListAccessArgs = {
  session?: Session;
  context: any;
};
