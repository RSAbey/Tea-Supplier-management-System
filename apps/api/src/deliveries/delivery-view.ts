import type { Deduction, DeliveryView, Reconciliation, WeightBreakdown } from '@tea/shared';
import type { Actor } from '../auth/actor.ts';
import type { Delivery } from '../database/schemas.ts';

type Reading = { grossGrams: number; sackCount: number } | null | undefined;
const reading = (r: Reading) => (r ? { grossGrams: r.grossGrams, sackCount: r.sackCount } : null);

/**
 * Suppliers and collectors enter their weights without seeing each other's.
 * Otherwise they could copy the figure, and the comparison would prove nothing.
 */
export function deliveryView(
  delivery: Delivery,
  labels: Map<string, { name: string; memberNo: string }>,
  actor: Pick<Actor, 'role'>,
): DeliveryView {
  const label = labels.get(delivery.supplierId.toHexString());
  const showAll = delivery.status === 'CONFIRMED' || actor.role === 'ADMIN' || actor.role === 'FACTORY_STAFF';
  const factory = delivery.factoryReading;
  return {
    id: delivery._id.toHexString(),
    businessDate: delivery.businessDate,
    factoryId: delivery.factoryId.toHexString(),
    supplierId: delivery.supplierId.toHexString(),
    supplierName: label?.name ?? '',
    supplierMemberNo: label?.memberNo ?? '',
    collectorId: delivery.collectorId?.toHexString() ?? null,
    status: delivery.status,
    revision: delivery.revision,
    supplierReading: showAll || actor.role === 'SUPPLIER' ? reading(delivery.supplierReading) : null,
    collectorReading: showAll || actor.role === 'COLLECTOR' ? reading(delivery.collectorReading) : null,
    factoryReading:
      showAll && factory
        ? { ...reading(factory)!, water: factory.water as Deduction, unfit: factory.unfit as Deduction }
        : null,
    reconciliation: showAll ? ((delivery.reconciliation as Reconciliation | null) ?? null) : null,
    weights: (delivery.weights as WeightBreakdown | null) ?? null,
    centsPerKg: delivery.centsPerKg ?? null,
    // A collector carries leaf for many suppliers and does not need to know what each one earns.
    amountCents: actor.role === 'COLLECTOR' ? null : (delivery.amountCents ?? null),
    reason: showAll ? (delivery.reason ?? null) : null,
  };
}
