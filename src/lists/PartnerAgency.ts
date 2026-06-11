import { list } from '@keystone-6/core';
import { text, relationship } from '@keystone-6/core/fields';
import { trackingFields } from '../utils/commonFields';
import { masterAccess } from '../access';
import { withAudit } from '../hooks/audit';
import { restrictDelete } from '../hooks/restrictDelete';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PartnerAgency = list({
  access: masterAccess('manage_masters'),
  ui: {
    labelField: 'name',
    listView: { initialColumns: ['name', 'brand', 'contactPerson', 'phone', 'isActive'] },
  },
  fields: {
    name: text({ validation: { isRequired: true }, label: 'Agency Name' }),
    brand: relationship({
      ref: 'Brand.agencies',
      many: false,
      ui: { displayMode: 'select' },
    }),
    contactPerson: text(),
    phone: text(),
    email: text(),
    address: text({ ui: { displayMode: 'textarea' } }),
    // GSTIN is optional; not uniqueness-constrained (many agencies may have none).
    gstin: text({ label: 'GSTIN', isIndexed: true }),

    // Reverse relations
    receipts: relationship({ ref: 'AgencyReceipt.agency', many: true }),
    cylinders: relationship({ ref: 'Cylinder.agency', many: true }),

    ...trackingFields,
  },
  hooks: {
    validateInput: async ({ resolvedData, addValidationError }) => {
      if (resolvedData.email && !EMAIL_REGEX.test(resolvedData.email)) {
        addValidationError('Invalid email address.');
      }
      if (resolvedData.gstin && !GSTIN_REGEX.test(resolvedData.gstin)) {
        addValidationError('Invalid GSTIN format.');
      }
    },
    ...withAudit('PartnerAgency'),
    ...restrictDelete([
      { list: 'AgencyReceipt', field: 'agency', label: 'agency receipt' },
      { list: 'Cylinder', field: 'agency', label: 'cylinder' },
    ]),
  },
});
