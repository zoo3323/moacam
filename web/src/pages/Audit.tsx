import { useEffect, useState } from 'react';
import { api } from '../api';
import { auditLabel, clock } from '../model';

type Entry = { time: number; event: string; detail: string; actor: string | null };

export function Audit() {
  const [events, setEvents] = useState<Entry[]>([]);
  useEffect(() => {
    void api<Entry[]>('/audit').then(setEvents);
  }, []);

  return (
    <div className="page">
      <header className="page-intro">
        <h1>접속 기록</h1>
        <p>누가 카메라를 보거나 접근 범위를 바꿨는지 확인해요.</p>
      </header>
      <div className="page-body">
        {events.length ? (
          <ul className="log">
            {events.map((entry, index) => (
              <li key={index}>
                <time dateTime={new Date(entry.time).toISOString()}>{clock(entry.time)}</time>
                <b>{auditLabel(entry.event)}</b>
                <span className="log-detail">{entry.detail}</span>
                <span className="log-actor">{entry.actor || '구성원'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="notice">아직 기록이 없어요.</p>
        )}
      </div>
    </div>
  );
}
