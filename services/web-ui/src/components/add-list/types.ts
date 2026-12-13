import type { ScannedItem } from '../../types';

export interface ReviewItem extends ScannedItem {
  action: 'add' | 'merge';
  deleted: boolean;
}
