import { withTransaction } from '../../config/db';
import { conflict, notFound } from '../../errors';
import type { GroupClass } from '../../types';
import { countConfirmed, findClassesWithCounts, lockClass } from '../bookings/repository';
import { insertClass, updateClass } from './repository';

export async function listClasses(gymId: string) {
  return withTransaction(async (client) => ({
    classes: await findClassesWithCounts(gymId, client),
  }));
}

export async function createClass(
  gymId: string,
  input: Pick<GroupClass, 'trainerId' | 'name' | 'startTime' | 'capacity'>,
) {
  const groupClass = await insertClass(gymId, { ...input, startTime: new Date(input.startTime) });
  if (!groupClass) throw notFound();
  return { class: groupClass };
}

export async function patchClass(
  gymId: string,
  classId: string,
  changes: Partial<Pick<GroupClass, 'name' | 'startTime' | 'capacity' | 'status'>>,
) {
  return withTransaction(async (client) => {
    const current = await lockClass(gymId, classId, client);
    if (!current) throw notFound();
    if (changes.capacity !== undefined && changes.capacity < await countConfirmed(gymId, classId, client)) {
      throw conflict('Capacity cannot be below the number of confirmed bookings');
    }

    const updated = await updateClass(gymId, classId, {
      ...changes,
      startTime: changes.startTime === undefined ? undefined : new Date(changes.startTime),
    }, client);
    return { class: updated };
  });
}
