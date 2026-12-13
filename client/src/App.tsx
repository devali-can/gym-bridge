import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider';
import { RoleGuard } from './auth/RoleGuard';
import { AdminLayout, adminPages } from './layouts/AdminLayout';
import { MemberLayout } from './layouts/MemberLayout';
import type { WorkspacePage } from './layouts/RoleLayout';
import { TrainerLayout, trainerPages } from './layouts/TrainerLayout';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Classes } from './pages/admin/Classes';
import { Members } from './pages/admin/Members';
import { Memberships } from './pages/admin/Memberships';
import { LogWorkout } from './pages/member/LogWorkout';
import { MemberClasses, MyBookings } from './pages/member/MemberClasses';
import { MemberHome } from './pages/member/MemberHome';
import { MemberDetail } from './pages/trainer/MemberDetail';
import { MyMembers } from './pages/trainer/MyMembers';

function placeholderRoutes(pages: readonly WorkspacePage[]) {
  return pages.map(({ path, title }) => {
    const placeholder = <section className="workspace-card"><h1>{title}</h1></section>;
    return path
      ? <Route key={path} path={path} element={placeholder} />
      : <Route key="index" index element={placeholder} />;
  });
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route element={<RoleGuard role="GYM_ADMIN" />}>
            <Route path="/admin" element={<AdminLayout />}>
              {placeholderRoutes(adminPages.filter(({ path }) => path === '' || path === 'exercises'))}
              <Route path="users" element={<Members />} />
              <Route path="memberships" element={<Memberships />} />
              <Route path="classes" element={<Classes />} />
            </Route>
          </Route>
          <Route element={<RoleGuard role="TRAINER" />}>
            <Route path="/trainer" element={<TrainerLayout />}>
              {placeholderRoutes(trainerPages.filter(({ path }) => path !== 'members'))}
              <Route path="members" element={<MyMembers />} />
              <Route path="members/:memberId" element={<MemberDetail />} />
            </Route>
          </Route>
          <Route element={<RoleGuard role="MEMBER" />}>
            <Route path="/member" element={<MemberLayout />}>
              <Route index element={<MemberHome />} />
              <Route path="classes" element={<MemberClasses />} />
              <Route path="bookings" element={<MyBookings />} />
              <Route path="memberships" element={<MemberHome section="memberships" />} />
              <Route path="plans" element={<MemberHome section="plans" />} />
              <Route path="logs" element={<LogWorkout />} />
            </Route>
          </Route>
          <Route path="*" element={<RoleGuard />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
