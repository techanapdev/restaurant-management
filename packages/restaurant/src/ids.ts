import { v7 } from 'uuid';

/**
 * Ids for orders, order items, bills and payments are created on the device
 * (UUIDv7: time-ordered, collision-free without a server), so an offline queue
 * can be replayed any number of times without creating duplicates.
 */
export const newId = (): string => v7();
