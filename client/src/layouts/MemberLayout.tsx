import { RoleLayout, type WorkspacePage } from './RoleLayout';

export const memberPages: readonly WorkspacePage[] = [
  { path: '', label: 'Overview', title: 'Member dashboard' },
  { path: 'classes', label: 'Classes', title: 'Classes' },
  { path: 'bookings', label: 'My bookings', title: 'My bookings' },
  { path: 'memberships', label: 'Memberships', title: 'My memberships' },
  { path: 'plans', label: 'Training plans', title: 'Training plans' },
  { path: 'logs', label: 'Workout logs', title: 'Workout logs' },
];

export function MemberLayout() {
  return <RoleLayout basePath="/member" pages={memberPages} />;
}
