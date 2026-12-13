import { RoleLayout, type WorkspacePage } from './RoleLayout';

export const trainerPages: readonly WorkspacePage[] = [
  { path: '', label: 'Overview', title: 'Trainer dashboard' },
  { path: 'members', label: 'Members', title: 'Assigned members' },
  { path: 'classes', label: 'Classes', title: 'Classes' },
  { path: 'exercises', label: 'Exercises', title: 'Exercises' },
];

export function TrainerLayout() {
  return <RoleLayout basePath="/trainer" pages={trainerPages} />;
}
