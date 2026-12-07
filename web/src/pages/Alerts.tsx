import { useState } from 'react';
import { api } from '../api';
import type { Alert } from '../api';
import { clock } from '../model';
import { Button, cx } from '../ui';

const levelName = { critical: '긴급', warning: '주의', info: '안내' } as const;

/** AI 안전 알림: 카메라 기기의 AI가 감지한 일. 확인하면 누가 확인했는지 가족 모두에게 보인다. */
export function Alerts({ alerts, onAck }: { alerts: Alert[]; onAck: (alert: Alert) => void }) {
  const [error, setError] = useState('');
  const open = alerts.filter((a) => !a.ackAt).length;
  return (
    <div className="page">
      <header className="page-intro">
        <h1>AI 안전 알림</h1>
        <p>카메라 기기 안의 AI가 낙상, 장시간 무동작, 위험한 소리, 반려동물 이상행동을 감지하면 바로 알려요. 영상은 서버에 저장하지 않아요.</p>
      </header>
      <div className="page-body">
        {'Notification' in window && Notification.permission === 'default' && (
          <p className="alert-permit">
            <Button small onClick={() => void Notification.requestPermission().then(() => setError(''))}>
              브라우저 알림 켜기
            </Button>
            <span>창을 내려 둔 동안에도 알림을 받아요.</span>
          </p>
        )}
        {open > 0 && <p className="alert-open">확인하지 않은 알림 {open}건</p>}
        {error && <p className="error">{error}</p>}
        {alerts.length ? (
          <ul className="alerts">
            {alerts.map((a) => (
              <li key={a.id} className={cx('alert', `alert-${a.level}`, !!a.ackAt && 'alert-done')}>
                <div className="alert-head">
                  <span className="alert-level">{levelName[a.level]}</span>
                  <b>{a.label}</b>
                  <span className="alert-cam">{a.cameraName}</span>
                  <time dateTime={new Date(a.time).toISOString()}>{clock(a.time)}</time>
                </div>
                {a.summary && <p className="alert-summary">AI 상황 설명 · {a.summary}</p>}
                <p className="alert-detail">
                  {a.detail} <span>· 신뢰도 {Math.round(a.confidence * 100)}%</span>
                </p>
                <div className="alert-foot">
                  {a.ackAt ? (
                    <span>{a.ackName}님이 {clock(a.ackAt)}에 확인했어요.</span>
                  ) : (
                    <Button
                      small
                      variant={a.level === 'critical' ? 'stopfill' : 'primary'}
                      onClick={async () => {
                        try {
                          onAck(await api<Alert>(`/alerts/${a.id}/ack`, 'POST', {}));
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      확인했어요
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="notice">아직 감지된 일이 없어요. 카메라 기기에서 ‘감지 시험 알림 보내기’로 알림을 시험해 볼 수 있어요.</p>
        )}
      </div>
    </div>
  );
}
