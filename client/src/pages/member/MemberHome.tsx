import { useCallback } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import type { MembershipStatus } from '../../types';
import { MemberLoadStatus } from './MemberFeedback';
import { useMemberData } from './memberData';
import './member.css';

const membershipStatuses: Record<MembershipStatus, string> = {
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  SUSPENDED: 'Suspended',
};

const loadMemberships = async () => (await api.memberships.list()).memberships;

function Memberships({ heading }: { heading: boolean }) {
  const { data: memberships, error, refresh } = useMemberData(loadMemberships);

  return (
    <section className="member-panel" aria-label="My memberships">
      {heading && <h2>My memberships</h2>}
      {!memberships ? <MemberLoadStatus error={error} refresh={refresh} /> : (
        memberships.length === 0 ? <p className="member-muted">No memberships yet.</p> : (
          <ul className="member-list">
            {memberships.map((membership) => (
              <li className="member-list-item" key={membership.membershipId}>
                <div className="member-heading">
                  <h3>{membership.package}</h3>
                  <span className="member-status" data-status={membership.status}>{membershipStatuses[membership.status]}</span>
                </div>
                <dl className="member-dates">
                  <div><dt>Start date</dt><dd><time dateTime={membership.startDate}>{membership.startDate}</time></dd></div>
                  <div><dt>End date</dt><dd><time dateTime={membership.endDate}>{membership.endDate}</time></dd></div>
                </dl>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}

function CurrentPlan({ memberId, heading }: { memberId: string; heading: boolean }) {
  const load = useCallback(async () => (await api.plans.list(memberId)).plans, [memberId]);
  const { data: plans, error, refresh } = useMemberData(load);
  const plan = plans?.find(({ isCurrent }) => isCurrent);

  return (
    <section className="member-panel" aria-label="Current plan">
      {heading && <h2>Current plan</h2>}
      {!plans ? <MemberLoadStatus error={error} refresh={refresh} /> : (
        !plan ? <p className="member-muted">No current plan yet.</p> : (
          <>
            <p className="member-muted">Version {plan.version} · Starts <time dateTime={plan.startDate}>{plan.startDate}</time></p>
            <div className="table-scroll" role="region" aria-label="Current plan exercises" tabIndex={0}>
              <table>
                <thead><tr>
                  <th scope="col">Exercise</th><th scope="col">Position</th><th scope="col">Sets</th><th scope="col">Reps</th>
                </tr></thead>
                <tbody>
                  {plan.exercises.map((exercise) => (
                    <tr key={exercise.position}>
                      <th scope="row">{exercise.exerciseName}</th>
                      <td>{exercise.position}</td><td>{exercise.targetSets}</td><td>{exercise.targetReps}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      )}
    </section>
  );
}

export function MemberHome({ section = 'home' }: { section?: 'home' | 'memberships' | 'plans' }) {
  const { user } = useAuth();
  const titles = { home: 'Member dashboard', memberships: 'My memberships', plans: 'Current plan' };

  return (
    <div className="member-page">
      <h1>{titles[section]}</h1>
      <div className={section === 'home' ? 'member-home-panels' : undefined}>
        {section !== 'plans' && <Memberships heading={section === 'home'} />}
        {section !== 'memberships' && user && (
          <CurrentPlan key={user.userId} memberId={user.userId} heading={section === 'home'} />
        )}
      </div>
    </div>
  );
}
