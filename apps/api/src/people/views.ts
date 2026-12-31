import type { CollectorView, PersonView, SupplierView, UserView } from '@tea/shared';
import { fromGeoJson } from '../database/geo-json.ts';
import type { Collector, Supplier, User } from '../database/schemas.ts';

const mask = (value: string) => '•'.repeat(Math.max(0, value.length - 4)) + value.slice(-4);

export const userView = (user: User): UserView => ({
  id: user._id.toHexString(),
  role: user.role,
  name: user.name,
  mobile: user.mobile,
  memberNo: user.memberNo ?? null,
  factoryIds: user.factoryIds.map((id) => id.toHexString()),
  mustChangePassword: user.mustChangePassword,
});

export const personView = (user: User): PersonView => ({
  ...userView(user),
  nic: mask(user.nic),
  active: user.active,
});

export const supplierView = (user: User, supplier: Supplier): SupplierView => ({
  ...personView(user),
  location: fromGeoJson(supplier.location),
  collectorId: supplier.collectorId?.toHexString() ?? null,
});

export const collectorView = (user: User, collector: Collector): CollectorView => ({
  ...personView(user),
  vehicle: { number: collector.vehicle!.number, capacityGrams: collector.vehicle!.capacityGrams },
  bank: {
    bankName: collector.bank!.bankName,
    branch: collector.bank!.branch,
    accountName: collector.bank!.accountName,
    accountNumber: mask(collector.bank!.accountNumber),
  },
  route: collector.route.map((stop) => ({ name: stop.name, location: fromGeoJson(stop.location) })),
});
