import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { Capture } from '../rtc';
import { Busy, Button, Dot, ErrorText, LiveTag, Logo, SelectField, Switch, Waiting } from '../ui';

/** `/camera`: 이 기기를 카메라로 쓰는 촬영 페이지. */
export function CapturePage() {
  const capture = useRef(new Capture()),
    video = useRef<HTMLVideoElement>(null),
    initialized = useRef(false);
  const [device, setDevice] = useState<{ name?: string } | null>(null),
    [phase, setPhase] = useState('loading'),
    [error, setError] = useState(''),
    [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [deviceId, setDeviceId] = useState(''),
    [microphone, setMicrophone] = useState(false),
    [, redraw] = useState(0),
    [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = capture.current;
    c.onChange = () => redraw((v) => v + 1);
    c.onError = setError;
    const visibility = () => void c.report();
    document.addEventListener('visibilitychange', visibility);
    if (!initialized.current) {
      initialized.current = true;
      void (async () => {
        try {
          const pair = new URLSearchParams(location.hash.slice(1)).get('pair');
          if (pair) {
            await api('/device/claim', 'POST', { token: pair });
            history.replaceState(null, '', '/camera');
            setPhase('claimed');
          } else {
            try {
              setDevice(await api('/device/me'));
              setPhase('ready');
            } catch (e) {
              await api('/device/claim');
              setPhase('claimed');
            }
          }
        } catch (e) {
          // 잘린 링크처럼 형식이 틀린 경우 서버는 `입력한 내용을…`이라고만 답한다. 여기서는 입력한 것이 없다.
          setError(e instanceof ApiError && e.status === 400 ? '연결 링크가 올바르지 않아요.' : (e as Error).message);
          setPhase('error');
        }
      })();
    }
    return () => {
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    if (phase !== 'claimed') return;
    let active = true;
    const timer = setInterval(
      () =>
        void (async () => {
          try {
            const response = await api('/device/claim');
            if (response.phase === 'approved') {
              clearInterval(timer);
              await api('/device/activate', 'POST', {});
              const d = await api('/device/me');
              if (active) {
                setDevice(d);
                setPhase('ready');
              }
            }
          } catch (e) {
            if (active) {
              setError((e as Error).message);
              setPhase('error');
            }
          }
        })(),
      1500,
    );
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'ready' || !navigator.mediaDevices) return;
    let active = true;
    const list = async () => {
      try {
        const items = await navigator.mediaDevices.enumerateDevices();
        if (active) setDevices(items.filter((d) => d.kind === 'videoinput'));
      } catch {
        /* prepare button reports permission failures */
      }
    };
    void list();
    navigator.mediaDevices.addEventListener('devicechange', list);
    return () => {
      active = false;
      navigator.mediaDevices.removeEventListener('devicechange', list);
    };
  }, [phase]);

  async function prepare() {
    setBusy(true);
    setError('');
    let temporary: MediaStream | null = null;
    try {
      temporary = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      temporary?.getTracks().forEach((track) => track.stop());
      setBusy(false);
    }
  }
  async function start() {
    setBusy(true);
    setError('');
    try {
      await capture.current.start(deviceId, microphone);
      if (video.current) video.current.srcObject = capture.current.stream;
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    } catch (e) {
      setError((e as Error).message);
      await capture.current.stop();
    } finally {
      setBusy(false);
    }
  }

  const c = capture.current;

  return (
    <div className="capture-shell">
      <header className="masthead masthead-simple">
        <Logo />
        <a className="btn btn-text capture-home" href="/">
          내 카메라 관리
        </a>
      </header>

      <main>
        {phase === 'loading' ? (
          <Busy />
        ) : phase === 'claimed' ? (
          <div className="capture">
            <section className="plate say-plate">
              <h1>
                내 기기가 맞는지
                <br />
                확인해 주세요.
              </h1>
            </section>
            <section className="capture-side">
              <h2 className="waiting" role="status">
                승인 기다리는 중
                <Waiting />
              </h2>
              <p>휴대폰의 카메라 목록에서 이 기기의 ‘연결 승인’을 눌러 주세요.</p>
            </section>
          </div>
        ) : phase === 'error' ? (
          <div className="capture">
            <section className="plate say-plate say-off">
              <h1>
                새 연결 링크가
                <br />
                필요해요.
              </h1>
            </section>
            <section className="capture-side">
              <ErrorText message={error} />
              <p>휴대폰 앱에서 카메라 연결 링크를 다시 만들어 주세요.</p>
            </section>
          </div>
        ) : (
          <div className="capture">
            <section className="booth">
              <div className="booth-screen">
                <video ref={video} autoPlay muted playsInline aria-label="카메라 미리보기" />
                {c.running && <LiveTag />}
                {!c.stream && (
                  <div className="booth-empty">
                    <b>카메라를 시작해 주세요.</b>
                    <span>직접 시작하기 전에는 촬영하지 않아요.</span>
                  </div>
                )}
              </div>
              <div className="booth-say">
                <strong className="booth-word">{c.running ? '촬영 중' : '촬영 준비'}</strong>
                <div className="booth-name">
                  <h1>{device?.name || '내 카메라'}</h1>
                  <p>이 기기를 우리 집 카메라로 사용해요.</p>
                </div>
                <p className="booth-caption">
                  {c.running && <Dot />}
                  {c.running ? `${c.peers.size}명 시청 중 · 이 기기를 켜둬 주세요.` : '촬영 기기에서 언제든 중지할 수 있어요.'}
                </p>
              </div>
            </section>

            <section className="capture-side">
              <h2>카메라 준비</h2>
              <SelectField label="카메라 선택" value={deviceId} disabled={c.running} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">기본 카메라</option>
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || '연결된 카메라'}
                  </option>
                ))}
              </SelectField>
              {!c.running && (
                <>
                  <Button wide disabled={busy} onClick={() => void prepare()}>
                    카메라 목록 확인
                  </Button>
                  <p className="note">권한을 허용하면 카메라를 잠깐 사용해 장치를 확인해요. 확인 후에는 카메라를 끄고, ‘카메라 시작’을 눌러야 송출해요.</p>
                </>
              )}
              <div className="switches">
                <Switch label="소리 함께 보내기" checked={microphone} disabled={c.running} onChange={(e) => setMicrophone(e.target.checked)} />
                <p className="note">소리 듣기 권한이 있는 가족에게만 전달돼요.</p>
              </div>
              <ErrorText message={error} />
              {c.running ? (
                <Button variant="stopfill" wide onClick={() => void c.stop()}>
                  촬영 중지
                </Button>
              ) : (
                <Button variant="primary" wide disabled={busy} onClick={() => void start()}>
                  {busy ? '카메라 준비 중…' : '카메라 시작'}
                </Button>
              )}

              <h2>오래 켜두려면</h2>
              <ul className="plain">
                <li>전원 어댑터를 연결해 주세요.</li>
                <li>PC 절전과 뚜껑 닫힘을 피해주세요.</li>
                <li>이 브라우저 탭을 유지해 주세요.</li>
              </ul>
              <Button wide disabled={!c.running || !!c.wake} onClick={() => void c.keepScreen().catch((e) => setError(e.message))}>
                {c.wake ? '화면 켜짐 유지 요청됨' : '화면 켜짐 유지 요청'}
              </Button>
              <p className="note">이 기능은 화면 유지 요청이에요. 시스템 절전이나 전원 종료를 막지는 못해요.</p>
            </section>
          </div>
        )}
      </main>

      <footer>모아캠 · 영상은 서버에 보관하지 않아요.</footer>
    </div>
  );
}
