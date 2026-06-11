import type { Role } from '../types';

/**
 * Roles and their human labels (used by the User.role select field).
 */
export const ROLES: { value: Role; label: string }[] = [
  { value: 'SUPER_ADMIN', label: 'Super Admin' },
  { value: 'WAREHOUSE_MANAGER', label: 'Warehouse Manager' },
  { value: 'OUTLET_MANAGER', label: 'Outlet Manager' },
  { value: 'OPERATOR', label: 'Operator' },
  { value: 'VIEWER', label: 'Viewer' },
];

/**
 * Capabilities — fine-grained permissions referenced by access control.
 */
export type Capability =
  | 'manage_users'
  | 'manage_masters'      // brand, agency, weight config, warehouse, outlet
  | 'manage_cylinders'
  | 'op_agency_receipt'
  | 'op_distribution'
  | 'op_outlet_transfer'
  | 'op_return'
  | 'manage_issues'
  | 'resolve_issues'
  | 'view_reports'
  | 'view_dashboard'
  | 'read';               // baseline read of operational data

/**
 * Permission matrix — role → capabilities.
 * Mirrors the Cylinder Tracking System role design.
 */
const MATRIX: Record<Role, Capability[]> = {
  SUPER_ADMIN: [
    'manage_users', 'manage_masters', 'manage_cylinders',
    'op_agency_receipt', 'op_distribution', 'op_outlet_transfer', 'op_return',
    'manage_issues', 'resolve_issues', 'view_reports', 'view_dashboard', 'read',
  ],
  WAREHOUSE_MANAGER: [
    'manage_cylinders',
    'op_agency_receipt', 'op_distribution', 'op_return',
    'manage_issues', 'resolve_issues', 'view_reports', 'view_dashboard', 'read',
  ],
  OUTLET_MANAGER: [
    'op_distribution', 'op_outlet_transfer',
    'manage_issues', 'view_reports', 'view_dashboard', 'read',
  ],
  OPERATOR: [
    'op_agency_receipt', 'op_distribution', 'op_outlet_transfer', 'op_return',
    'manage_issues', 'read',
  ],
  VIEWER: [
    'view_reports', 'view_dashboard', 'read',
  ],
};

export function roleHas(role: Role | undefined, cap: Capability): boolean {
  if (!role) return false;
  return MATRIX[role]?.includes(cap) ?? false;
}

export function capabilitiesFor(role: Role): Capability[] {
  return MATRIX[role] ?? [];
}
