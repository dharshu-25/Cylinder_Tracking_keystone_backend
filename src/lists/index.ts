import type { Lists } from '.keystone/types';

import { User } from './User';
import { Brand } from './Brand';
import { PartnerAgency } from './PartnerAgency';
import { CylinderWeightConfig } from './CylinderWeightConfig';
import { Warehouse } from './Warehouse';
import { Outlet } from './Outlet';
import { Cylinder } from './Cylinder';
import { AgencyReceipt, AgencyReceiptItem } from './AgencyReceipt';
import { Distribution, DistributionItem } from './Distribution';
import { OutletTransfer } from './OutletTransfer';
import { Return, ReturnItem } from './Return';
import { CylinderMovement } from './CylinderMovement';
import { Issue } from './Issue';
import { AuditLog } from './AuditLog';

// `as unknown as Lists`: Keystone's per-list TypeInfo generics are invariant on
// field-access args, so a heterogeneous list map built from `list()` (which uses
// BaseListTypeInfo) cannot be directly annotated `: Lists`. The runtime shape is
// validated by Keystone at build (`keystone postinstall`).
export const lists = {
  // Auth & identity
  User,
  // Masters
  Brand,
  PartnerAgency,
  CylinderWeightConfig,
  Warehouse,
  Outlet,
  Cylinder,
  // Operations
  AgencyReceipt,
  AgencyReceiptItem,
  Distribution,
  DistributionItem,
  OutletTransfer,
  Return,
  ReturnItem,
  // Ledger & tracking
  CylinderMovement,
  Issue,
  AuditLog,
} as unknown as Lists;
