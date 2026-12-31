import { formatKg, formatMoney, type DeliveryView } from '@tea/shared';
import { useTranslation } from 'react-i18next';

/** Every step from the full weight to the money, so a supplier can check it. */
export function Breakdown({ delivery, showMoney = true }: { delivery: DeliveryView; showMoney?: boolean }) {
  const { t } = useTranslation();
  const { weights, centsPerKg, amountCents } = delivery;
  if (!weights) return null;
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-4 py-1.5 ${strong ? 'border-t border-line text-lg font-bold' : ''}`}>
      <dt>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl>
      {line(t('gross'), formatKg(weights.grossGrams))}
      {line(`${t('sackWeight')} (${weights.sackCount})`, `− ${formatKg(weights.sackTotalGrams)}`)}
      {line(t('water'), `− ${formatKg(weights.waterGrams)}`)}
      {line(t('unfit'), `− ${formatKg(weights.unfitGrams)}`)}
      {line(t('net'), formatKg(weights.netGrams), true)}
      {showMoney && centsPerKg !== null && line(t('price'), formatMoney(centsPerKg))}
      {showMoney && line(t('amount'), amountCents === null ? t('pricePending') : formatMoney(amountCents), true)}
    </dl>
  );
}
