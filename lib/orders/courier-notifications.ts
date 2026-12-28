import "server-only";

// Wake only this buyer's open tabs. The signal carries no parcel data and the
// next render rechecks ownership. Polling also covers multiple server processes.
type Wake = () => void;
const registry = globalThis as typeof globalThis & { senCourierUpdates?: Map<string, Set<Wake>> };
const listeners = registry.senCourierUpdates ??= new Map<string, Set<Wake>>();

export function watchCourier(customer: string, wake: Wake) {
  const group = listeners.get(customer) ?? new Set<Wake>();
  group.add(wake);
  listeners.set(customer, group);
  return () => {
    group.delete(wake);
    if (!group.size) listeners.delete(customer);
  };
}

export function notifyCourier(customer: string) {
  listeners.get(customer)?.forEach(wake => wake());
}

export function hasCourierListeners() {
  return listeners.size > 0;
}
