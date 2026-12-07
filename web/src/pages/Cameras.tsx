import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, ChevronRight, Plus } from 'lucide-react';
import { api } from '../api';
import type { Camera } from '../api';
import { Viewer } from '../rtc';
import { connectionText, displayLabel, displayText, isLive, kindText, microphoneText, powerText, stateText } from '../model';
import { Button, CameraTile, Dot, ErrorText, Field, FitName, KV, LinkField, LiveTag, SelectField, Switch, Tabs, cameraColor, cx, tint } from '../ui';
import { defaultAi } from '../ai/rules';
import type { AiSettings } from '../ai/rules';

type Props = {
  cameras: Camera[];
  manage: boolean;
  selected: Camera | null;
  adding: boolean;
  onSelect: (camera: Camera) => void;
  onAdd: () => void;
  onList: () => void;
  onRefresh: () => Promise<void>;
  onError: (message: string) => void;
};

/** 색 판 아래 한 줄: 기기 종류와, 기기가 알려 준 전원 상태만. */
const summary = (camera: Camera) =>
  [
    kindText(camera),
    camera.status.charging != null ? powerText(camera.status) : null,
    camera.status.battery != null ? `${camera.status.battery}%` : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** 꺼진 카메라의 한 줄: 끊겼으면 마지막 연결만, 지난 상태는 보여 주지 않는다. */
const offText = (camera: Camera) =>
  camera.online ? stateText(camera) : camera.lastSeen ? `${stateText(camera)} · ${connectionText(camera)}` : connectionText(camera);

export function Cameras({ cameras, manage, selected, adding, onSelect, onAdd, onList, onRefresh, onError }: Props) {
  const [watching, setWatching] = useState(false);
  const current = selected ? cameras.find((c) => c.id === selected.id) || selected : null;
  const indexOf = (camera: Camera) => Math.max(cameras.findIndex((c) => c.id === camera.id), 0);
  const mode = adding ? 'add' : current ? 'watch' : 'list';

  return (
    <div className="cams" data-mode={mode}>
      <nav className="rail" aria-label="우리 집 카메라">
        <h1 className="rail-title">우리 집 카메라</h1>
        <ul>
          {cameras.map((camera, index) => {
            const on = current?.id === camera.id;
            return (
              <li key={camera.id}>
                <button type="button" className={cx('ch', on && 'on')} aria-current={on ? 'true' : undefined} onClick={() => onSelect(camera)}>
                  <CameraTile camera={camera} index={index} size="sm" />
                  <span className="ch-text">
                    <b>
                      {camera.name}
                      {!!camera.alerts && <span className="ch-alert">AI 알림 {camera.alerts}</span>}
                    </b>
                    {isLive(camera) ? (
                      <span className="ch-live">
                        <Dot />
                        {on && watching ? '보는 중' : manage ? `${camera.viewers}명 시청 중` : stateText(camera)}
                      </span>
                    ) : (
                      <span>꺼짐 · {kindText(camera)}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {manage && (
          <Button className="rail-add" onClick={onAdd}>
            카메라 추가
          </Button>
        )}
      </nav>

      {mode === 'add' ? (
        <AddCamera slot={cameras.length} onCreated={() => void onRefresh()} onList={onList} />
      ) : current ? (
        <Watch
          key={current.id}
          camera={current}
          index={indexOf(current)}
          manage={manage}
          onRefresh={() => void onRefresh()}
          onList={onList}
          onWatching={setWatching}
        />
      ) : (
        <CameraList cameras={cameras} manage={manage} onSelect={onSelect} onAdd={onAdd} onRefresh={onRefresh} onError={onError} />
      )}
    </div>
  );
}

function CameraList({ cameras, manage, onSelect, onAdd, onRefresh, onError }: Pick<Props, 'cameras' | 'manage' | 'onSelect' | 'onAdd' | 'onRefresh' | 'onError'>) {
  const live = cameras.filter(isLive);
  const rest = cameras.filter((camera) => !isLive(camera));
  const requests = manage ? live.filter((camera) => camera.pending) : [];
  const indexOf = (camera: Camera) => cameras.indexOf(camera);

  async function approve(camera: Camera) {
    try {
      await api(`/pairings/${camera.pending!.id}/approve`, 'POST', {});
      await onRefresh();
    } catch (e) {
      onError((e as Error).message);
    }
  }

  const row = (camera: Camera) => {
    const request = manage && !!camera.pending;
    return (
      <li className="item" key={camera.id}>
        <button type="button" className="item-open" onClick={() => onSelect(camera)}>
          <CameraTile camera={camera} index={indexOf(camera)} pending={request} />
          <span className="item-text">
            <b>{camera.name}</b>
            {request ? (
              <>
                <span>새 기기의 연결 요청</span>
                <span>직접 연 기기인지 확인하고 승인해 주세요.</span>
              </>
            ) : (
              <span>{offText(camera)}</span>
            )}
          </span>
        </button>
        {request && (
          <Button variant="primary" small onClick={() => void approve(camera)}>
            연결 승인
          </Button>
        )}
      </li>
    );
  };

  return (
    <section className="cmain">
      <div className="page-head only-narrow">
        <h1>우리 집 카메라</h1>
        {manage && (
          <Button small className="only-narrow" onClick={onAdd}>
            <Plus />
            카메라 추가
          </Button>
        )}
      </div>

      {!cameras.length && (
        <div className="empty">
          <h2>첫 카메라를 연결해 볼까요?</h2>
          <p>{manage ? '집 PC에서 링크를 열거나, 남는 Android 폰을 카메라로 쓸 수 있어요.' : '관리자에게 카메라 접근 권한을 요청해 주세요.'}</p>
          {manage && (
            <Button variant="primary" onClick={onAdd}>
              카메라 연결하기
            </Button>
          )}
        </div>
      )}

      {live.length > 0 && (
        <>
          <h2 className="sec">
            라이브 <b>{live.length}</b>
          </h2>
          <ul className="plates" data-count={Math.min(live.length, 3)}>
            {live.map((camera) => (
              <li className="channel" key={camera.id}>
                <div className="plate" style={tint(cameraColor(indexOf(camera)))}>
                  <LiveTag />
                  {manage && (
                    <span className="viewers">
                      <Dot />
                      {camera.viewers}명 시청 중
                    </span>
                  )}
                  <FitName as="h3" className="plate-name" text={camera.name} max={live.length === 1 ? 120 : live.length === 2 ? 96 : 66} ratio={0.5} />
                </div>
                <p className="under">
                  <span>{summary(camera)}</span>
                  <span className="go" aria-hidden="true">
                    {camera.permissions.video ? '보기' : '듣기'}
                    <ChevronRight />
                  </span>
                </p>
                <button
                  type="button"
                  className="plate-hit"
                  aria-label={`${camera.name} ${camera.permissions.video ? '실시간 보기' : '소리 듣기'}`}
                  onClick={() => onSelect(camera)}
                />
              </li>
            ))}
          </ul>
          {requests.length > 0 && <ul className="items cam-items">{requests.map(row)}</ul>}
        </>
      )}

      {rest.length > 0 && (
        <>
          <h2 className="subsec">꺼진 카메라</h2>
          <ul className="items cam-items">{rest.map(row)}</ul>
        </>
      )}
    </section>
  );
}

const prompt = '시청을 시작해 주세요.';

function Watch({
  camera,
  index,
  manage,
  onRefresh,
  onList,
  onWatching,
}: {
  camera: Camera;
  index: number;
  manage: boolean;
  onRefresh: () => void;
  onList: () => void;
  onWatching: (watching: boolean) => void;
}) {
  const video = useRef<HTMLVideoElement>(null),
    viewer = useRef(new Viewer());
  const [state, setState] = useState(prompt),
    [error, setError] = useState(''),
    [playing, setPlaying] = useState(false),
    [muted, setMuted] = useState(false),
    [media, setMedia] = useState<'video' | 'audio' | null>(null),
    [ask, setAsk] = useState<number | null>(null);

  useEffect(() => {
    const v = viewer.current;
    v.onState = setState;
    v.onAsk = setAsk;
    v.onEnd = () => setPlaying(false);
    v.onStream = (stream) => {
      setMedia(stream ? (stream.getVideoTracks().length ? 'video' : 'audio') : null);
      if (video.current) {
        video.current.srcObject = stream;
        // 소리와 함께 자동으로 틀지 못하게 막힌 브라우저에서는 소리를 끄고 튼 뒤 알려 준다.
        if (stream)
          void video.current.play().catch((e: unknown) => {
            // 영상·소리 트랙이 차례로 도착하며 재생이 다시 시작되는 것(AbortError)은 막힌 것이 아니다.
            if ((e as { name?: string })?.name !== 'NotAllowedError' || !video.current) return;
            video.current.muted = true;
            setMuted(true);
            setState('소리가 꺼져 있어요. 소리 켜기를 눌러 주세요.');
            void video.current.play().catch(() => {});
          });
      }
    };
    return () => {
      v.onState = () => {};
      v.onAsk = () => {};
      v.onEnd = () => {};
      v.onStream = () => {};
      void v.stop();
    };
  }, [camera.id]);

  // 옆 목록의 `보는 중` 표시용.
  useEffect(() => {
    onWatching(playing);
    return () => onWatching(false);
  }, [playing]);

  async function start() {
    setError('');
    try {
      setPlaying(true);
      await viewer.current.start(camera.id);
    } catch (e) {
      setError((e as Error).message);
      setPlaying(false);
    }
  }

  const live = isLive(camera);
  const showing = playing && media === 'video';
  // 볼 수 없는 카메라에 `시청을 시작해 주세요.`라고 하지 않고, 왜 볼 수 없는지를 말한다.
  const word = !playing && !live && state === prompt ? stateText(camera) : state;
  const status = camera.status;

  return (
    <>
      <section className="cmain">
        <Button variant="text" className="back only-narrow" onClick={onList}>
          <ArrowLeft />
          목록으로
        </Button>

        <div className="stage" data-playing={playing || undefined} data-media={media ?? undefined}>
          {!showing && (
            <div className={cx('poster', !live && 'poster-off')} style={live ? tint(cameraColor(index)) : undefined}>
              {live && (
                <span className="poster-status">
                  <Dot />
                  {manage ? `${camera.viewers}명 시청 중` : stateText(camera)}
                </span>
              )}
              <FitName className="poster-name" text={camera.name} max={96} ratio={0.24} />
            </div>
          )}
          <video ref={video} autoPlay playsInline muted={muted || !camera.permissions.audio} aria-label="실시간 카메라 영상" />
          {showing && <LiveTag />}
          {playing && (
            <div className="stage-ctl">
              {camera.permissions.audio && camera.status.microphone === true && (
                <Button small aria-pressed={muted} onClick={() => setMuted(!muted)}>
                  {muted ? '소리 켜기' : '소리 끄기'}
                </Button>
              )}
              {media === 'video' && (
                <Button small onClick={() => void video.current?.requestFullscreen?.()}>
                  전체 화면
                </Button>
              )}
            </div>
          )}
        </div>

        {ask !== null && (
          <div className="ask" role="alert">
            <p>
              <strong>계속 볼까요?</strong> 답이 없으면 {ask}초 뒤에 시청을 끝내요.
            </p>
            <Button variant="primary" onClick={() => viewer.current.keep()}>
              계속 보기
            </Button>
          </div>
        )}

        <div className="wtitle">
          <CameraTile camera={camera} index={index} size="lg" />
          <div className="wtitle-text">
            <h1>{camera.name}</h1>
            <p aria-live="polite">
              {kindText(camera)} · {word}
            </p>
          </div>
          <div className="wtitle-acts">
            {!playing && (
              <Button variant="primary" disabled={!camera.online || !camera.status.capturing} onClick={() => void start()}>
                {camera.permissions.video ? '시청 시작' : '소리 듣기 시작'}
              </Button>
            )}
            {playing && (
              <>
                <Button onClick={() => void start()}>다시 연결</Button>
                <Button
                  onClick={async () => {
                    await viewer.current.stop();
                    setPlaying(false);
                    setState('시청을 종료했어요.');
                  }}
                >
                  시청 종료
                </Button>
              </>
            )}
            {camera.permissions.control && (
              <Button
                variant="stop"
                disabled={!camera.online}
                onClick={async () => {
                  try {
                    await api(`/cameras/${camera.id}/stop`, 'POST', {});
                    onRefresh();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                촬영 중지
              </Button>
            )}
          </div>
        </div>
        <ErrorText message={error} />
      </section>

      <aside className="panel">
        <section>
          <h2>기기 상태</h2>
          <KV
            rows={
              camera.online
                ? [
                    ['연결', connectionText(camera)],
                    ['전원', powerText(status) + (status.battery != null ? ` · ${status.battery}%` : '')],
                    [displayLabel(camera), displayText(status)],
                    ['마이크', microphoneText(status)],
                  ]
                : [['연결', connectionText(camera)]]
            }
          />
          {camera.online && (
            <p className="note">
              {camera.kind === 'web'
                ? '탭 상태는 모니터 전원 상태와 달라요. PC의 화면 전원은 브라우저에서 확인할 수 없어요.'
                : '전원·화면 상태는 카메라 기기에서 보내는 정보예요.'}
            </p>
          )}
        </section>
        <section>
          <h2>내 접근 범위</h2>
          <KV
            rows={(
              [
                ['영상 보기', camera.permissions.video],
                ['소리 듣기', camera.permissions.audio],
                ['촬영 중지', camera.permissions.control],
              ] as const
            ).map(([name, allowed]): [string, string, boolean] => [name, allowed ? '허용' : '제한', !allowed])}
          />
          <p className="note">영상과 소리는 허용된 범위에서 연결돼요.</p>
        </section>
        <AiPanel camera={camera} manage={manage} setError={setError} />
        {manage && <DeviceManagement camera={camera} setError={setError} />}
      </aside>
    </>
  );
}

const hours = Array.from({ length: 24 }, (_, h) => h);

/** 카메라별 AI 안전 감지. 가족은 보기만, 관리자는 바꾼다. 바꾸면 켜져 있는 카메라 기기에 바로 간다. */
function AiPanel({ camera, manage, setError }: { camera: Camera; manage: boolean; setError: (message: string) => void }) {
  const [ai, setAi] = useState<AiSettings>({ ...defaultAi, ...camera.ai });
  const [saving, setSaving] = useState(false);
  useEffect(() => setAi({ ...defaultAi, ...camera.ai }), [camera.id, JSON.stringify(camera.ai)]);
  async function save(part: Partial<AiSettings>) {
    const next = { ...ai, ...part };
    setAi(next);
    setSaving(true);
    try {
      setAi((await api<{ ai: AiSettings }>(`/cameras/${camera.id}/ai`, 'PATCH', part)).ai);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const items: [keyof AiSettings, string, string][] = [
    ['fall', '낙상 감지', '넘어진 뒤 누운 자세가 이어지면 긴급 알림'],
    ['inactivity', '장시간 움직임 없음', '정한 시간 동안 활동이 없으면 긴급 알림 (밤 제외)'],
    ['night', '야간 이상 활동', '밤 시간에 오래 움직이면 배회 의심 알림'],
    ['sound', '위험 소리', '비명·울음·유리 깨짐·지속 짖음 분류'],
    ['pet', '반려동물 이상행동', '서성임·장시간 무반응·지속 짖음'],
    ['describe', 'AI 상황 설명', '알림 때 사진 한 장으로 상황을 한 줄 설명 (저장 안 함)'],
  ];
  return (
    <section className="ai-panel">
      <h2>AI 안전 감지</h2>
      {manage ? (
        <>
          <Switch label="AI 감지 사용" checked={ai.enabled} disabled={saving} onChange={(e) => void save({ enabled: e.target.checked })} />
          {ai.enabled && (
            <div className="ai-items">
              {items.map(([key, label, hint]) => (
                <div key={key}>
                  <Switch label={label} checked={!!ai[key]} disabled={saving} onChange={(e) => void save({ [key]: e.target.checked })} />
                  <p className="note">{hint}</p>
                </div>
              ))}
              {ai.inactivity && (
                <SelectField label="움직임 없음 기준" value={ai.inactivityMin} disabled={saving} onChange={(e) => void save({ inactivityMin: Number(e.target.value) })}>
                  {[1, 10, 30, 60, 120, 240, 480].map((m) => (
                    <option key={m} value={m}>
                      {m < 60 ? `${m}분` : `${m / 60}시간`}
                      {m === 1 ? ' (시연용)' : ''}
                    </option>
                  ))}
                </SelectField>
              )}
              {ai.night && (
                <div className="ai-hours">
                  <SelectField label="야간 시작" value={ai.nightStart} disabled={saving} onChange={(e) => void save({ nightStart: Number(e.target.value) })}>
                    {hours.map((h) => <option key={h} value={h}>{h}시</option>)}
                  </SelectField>
                  <SelectField label="야간 끝" value={ai.nightEnd} disabled={saving} onChange={(e) => void save({ nightEnd: Number(e.target.value) })}>
                    {hours.map((h) => <option key={h} value={h}>{h}시</option>)}
                  </SelectField>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <KV
          rows={[
            ['AI 감지', ai.enabled ? '사용 중' : '꺼짐', !ai.enabled],
            ['감지 항목', [ai.fall && '낙상', ai.inactivity && '무동작', ai.night && '야간', ai.sound && '소리', ai.pet && '반려동물'].filter(Boolean).join(' · ') || '없음'],
          ]}
        />
      )}
      <p className="note">AI는 카메라 기기 안에서 돌아요. 영상은 서버로 보내지 않아요.</p>
    </section>
  );
}

function DeviceManagement({ camera, setError }: { camera: Camera; setError: (message: string) => void }) {
  const [link, setLink] = useState(''),
    [confirm, setConfirm] = useState(false);
  return (
    <section>
      <h2>기기 관리</h2>
      <Button
        wide
        onClick={async () => {
          try {
            setLink((await api(`/cameras/${camera.id}/pairing`, 'POST', {})).url);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        새 연결 링크 만들기
      </Button>
      {link && <LinkField label="새 카메라 연결 링크" copyLabel="새 링크 복사" value={link} />}
      {confirm ? (
        <div className="confirm">
          <p>이 카메라의 연결과 가족 접근을 해제할까요?</p>
          <div>
            <Button
              variant="stop"
              small
              onClick={async () => {
                try {
                  await api(`/cameras/${camera.id}`, 'DELETE');
                  location.href = '/';
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              연결 해제
            </Button>
            <Button variant="text" small onClick={() => setConfirm(false)}>
              취소
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="danger" wide onClick={() => setConfirm(true)}>
          카메라 연결 해제
        </Button>
      )}
    </section>
  );
}

function AddCamera({ slot, onCreated, onList }: { slot: number; onCreated: () => void; onList: () => void }) {
  const [name, setName] = useState('거실'),
    [kind, setKind] = useState<'web' | 'android'>('web'),
    [link, setLink] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  // 새 카메라가 받을 색. 만든 뒤 목록이 늘어도 바뀌지 않게 처음 값을 붙잡아 둔다.
  const [color] = useState(() => cameraColor(slot));

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await api('/cameras', 'POST', { name, kind });
      setLink(result.url);
      onCreated();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cmain">
      <Button variant="text" className="back" onClick={onList}>
        <ArrowLeft />
        목록으로
      </Button>
      <div className="add">
        <div className="add-head">
          <h1>카메라 연결하기</h1>
          <p className="lede">카메라로 사용할 기기를 내 집에 연결해 주세요.</p>
        </div>

        {/* 이름을 적는 대로 목록에 걸릴 색 판을 미리 보여 준다. 폼과 같은 내용이라 읽지 않는다. */}
        <div className="add-preview" aria-hidden="true">
          <div className="plate" style={tint(color)}>
            <FitName className="plate-name" text={name} max={66} ratio={0.5} />
          </div>
          <p className="under">
            <span>{kind === 'web' ? 'PC · 노트북' : 'Android 폰'}</span>
          </p>
        </div>

        {!link ? (
          <form onSubmit={create}>
            <div className="field">
              <span className="label">어떤 기기를 사용할까요?</span>
              <Tabs
                fill
                label="어떤 기기를 사용할까요?"
                items={[
                  { id: 'web', label: 'PC · 노트북' },
                  { id: 'android', label: '공기계' },
                ]}
                value={kind}
                onChange={setKind}
              />
              <p className="hint">{kind === 'web' ? 'PC·노트북은 링크를 열고 카메라를 선택해요.' : '공기계는 Android 앱의 카메라 모드를 사용해요.'}</p>
            </div>
            <Field label="카메라 이름" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
            <ErrorText message={error} />
            <Button variant="primary" type="submit" wide disabled={busy}>
              {busy ? '만드는 중…' : '연결 링크 만들기'}
            </Button>
            <p className="note">링크는 10분 동안 한 번 사용할 수 있어요. 연결 요청은 관리자가 승인해야 해요.</p>
          </form>
        ) : (
          <div className="result">
            <h2>연결 링크가 준비됐어요.</h2>
            <p>{kind === 'web' ? '카메라로 쓸 PC에서 이 링크를 열어 주세요.' : 'Android 앱에서 이 링크를 붙여 넣어 카메라를 연결해 주세요.'}</p>
            <LinkField label="카메라 연결 링크" copyLabel="연결 링크 복사" value={link} />
            {kind === 'web' && (
              <a className="btn btn-line btn-wide" href={link} target="_blank" rel="noreferrer">
                이 PC에서 열기
              </a>
            )}
            <p className="note">기기에서 연결한 뒤 카메라 목록의 ‘연결 승인’을 눌러 주세요.</p>
          </div>
        )}
      </div>
    </section>
  );
}
