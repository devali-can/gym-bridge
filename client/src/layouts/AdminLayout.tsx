import { RoleLayout, type WorkspacePage } from './RoleLayout';

export const adminPages: readonly WorkspacePage[] = [
  { path: '', label: 'Overview', title: 'Admin dashboard' },
  { path: 'users', label: 'Members', title: 'Members' },
  { path: 'memberships', label: 'Memberships', title: 'Memberships' },
  { path: 'classes', label: 'Classes', title: 'Classes' },
  { path: 'exercises', label: 'Exercises', title: 'Exercises' },
];

export function AdminLayout() {
  return <RoleLayout basePath="/admin" pages={adminPages} />;
}
