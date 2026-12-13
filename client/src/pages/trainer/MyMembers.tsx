import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { TrainerLoadStatus } from './TrainerFeedback';
import { useTrainerData } from './trainerData';
import './trainer.css';

const loadMembers = async () => (await api.users.trainerMembers()).users;

export function MyMembers() {
  const { data: members, error, retry } = useTrainerData(loadMembers);

  return (
    <section className="trainer-page" aria-labelledby="my-members-heading">
      <h1 id="my-members-heading">My members</h1>
      <div className="trainer-panel">
        {!members ? <TrainerLoadStatus error={error} retry={retry} /> : (
          members.length === 0 ? <p className="trainer-empty">No members are assigned to you.</p> : (
            <ul className="trainer-member-list">
              {members.map((member) => (
                <li key={member.userId}>
                  <Link to={encodeURIComponent(member.userId)} className="trainer-member-link">
                    <span className="trainer-member-name">{member.name}</span>
                    <span className="trainer-muted">{member.email}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </section>
  );
}
