import type { ReactNode } from 'react';
import { Count } from '../../vendor/palstack-motion-kit';

/** A figure that counts up on arrival: the shared motion kit's Count (final text reserved underneath, label = final value). */
export function CountUp({ value, format }: { value: number; format?: (n: number) => ReactNode }) {
  return <Count value={value} format={format} />;
}

export default CountUp;
