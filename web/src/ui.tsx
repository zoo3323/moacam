// 「라이브」 화면의 공통 부품. 색·치수는 style.css 의 변수와 클래스가 정한다.
import { createElement, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Camera } from './api';
import { initial, isLive } from './model';

export const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** 카메라 색: 목록 순서대로 여섯 색을 돌려 쓴다. */
export const cameraColor = (index: number) => `var(--cam-${(Math.max(index, 0) % 6) + 1})`;
export const tint = (color: string) => ({ '--c': color }) as CSSProperties;

export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function Logo() {
  return (
    <a className="logo" href="/" aria-label="모아캠 홈">
      모아캠
    </a>
  );
}

export function Dot() {
  return <i className="dot" aria-hidden="true" />;
}

export function LiveTag() {
  return <span className="live">LIVE</span>;
}

type TileTone = 'on' | 'off' | 'pending' | 'person';
type TileSize = 'xs' | 'sm' | 'lg';

/** 글자 칸: 이름 첫 글자를 담은 둥근 사각. 이름은 옆에 글로 따로 있으므로 읽지 않는다. */
export function Tile({ name, tone, color, size }: { name: string; tone: TileTone; color?: string; size?: TileSize }) {
  return (
    <span className={cx('tile', `tile-${tone}`, size && `tile-${size}`)} style={tone === 'on' && color ? tint(color) : undefined} aria-hidden="true">
      {initial(name)}
    </span>
  );
}

export function CameraTile({ camera, index, size, pending }: { camera: Camera; index: number; size?: TileSize; pending?: boolean }) {
  return <Tile name={camera.name} tone={pending ? 'pending' : isLive(camera) ? 'on' : 'off'} color={cameraColor(index)} size={size} />;
}

/**
 * 한 줄에 맞춰 줄어드는 큰 이름. 가장 큰 크기(max, 그리고 판 높이의 ratio)에서 시작해
 * 폭이 모자라면 그만큼 글자를 줄인다.
 */
export function FitName({
  text,
  max,
  ratio,
  min = 20,
  as = 'strong',
  className,
}: {
  text: string;
  max: number;
  ratio?: number;
  min?: number;
  as?: 'strong' | 'h1' | 'h3';
  className?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const box = el.parentElement;
    const fit = () => {
      const cap = ratio && box ? Math.min(max, Math.round(box.clientHeight * ratio)) : max;
      el.style.fontSize = `${cap}px`;
      const room = el.clientWidth;
      const need = el.scrollWidth;
      if (room > 0 && need > room) el.style.fontSize = `${Math.max(min, Math.floor((cap * room) / need))}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box ?? el);
    void document.fonts?.ready.then(fit);
    return () => observer.disconnect();
  }, [text, max, ratio, min]);
  return createElement(as, { ref, className: cx('fit-name', className) }, text);
}

type Variant = 'primary' | 'line' | 'stop' | 'stopfill' | 'text' | 'danger';

export function Button({
  variant = 'line',
  small,
  wide,
  className,
  type = 'button',
  ...rest
}: { variant?: Variant; small?: boolean; wide?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look = variant === 'danger' ? 'btn-text btn-danger' : `btn-${variant}`;
  return <button type={type} className={cx('btn', look, small && 'btn-sm', wide && 'btn-wide', className)} {...rest} />;
}

/**
 * 탭 줄: 글자만 있고, 고른 것 아래에 노란 줄이 붙는다.
 * nav 는 화면을 바꾸는 주 메뉴, 아니면 둘 중 하나를 고르는 칸.
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  nav,
  fill,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
  nav?: boolean;
  fill?: boolean;
}) {
  const buttons = items.map((item) => {
    const on = item.id === value;
    return (
      <button
        type="button"
        key={item.id}
        className={cx('tab', on && 'on')}
        {...(nav ? { 'aria-current': on ? ('page' as const) : undefined } : { 'aria-pressed': on })}
        onClick={() => onChange(item.id)}
      >
        <span>{item.label}</span>
        {/* 굵기가 바뀌어도 옆 탭이 밀리지 않게 굵은 글자의 폭을 미리 잡아 둔다. */}
        <span className="tab-ghost" aria-hidden="true">
          {item.label}
        </span>
      </button>
    );
  });
  return nav ? (
    <nav className="tabs" aria-label={label}>
      {buttons}
    </nav>
  ) : (
    <div className={cx('tabs', fill && 'tabs-fill')} role="group" aria-label={label}>
      {buttons}
    </div>
  );
}

/** 값 줄: 왼쪽 항목, 오른쪽 값. */
export function KV({ rows }: { rows: [string, ReactNode, boolean?][] }) {
  return (
    <dl className="kv">
      {rows.map(([name, value, quiet]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd className={quiet ? 'quiet' : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Field({ label, hint, id, ...rest }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className="field">
      <label htmlFor={fieldId}>{label}</label>
      <input id={fieldId} aria-describedby={hint ? `${fieldId}-hint` : undefined} {...rest} />
      {hint && (
        <p className="hint" id={`${fieldId}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function SelectField({ label, id, children, ...rest }: { label: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  const auto = useId();
  const fieldId = id ?? auto;
  return (
    <div className="field">
      <label htmlFor={fieldId}>{label}</label>
      <select id={fieldId} {...rest}>
        {children}
      </select>
    </div>
  );
}

/** 스위치 모양의 체크박스. 줄 전체가 라벨이다. */
export function Switch({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="switch-row">
      <span>{label}</span>
      <input type="checkbox" className="switch" {...rest} />
    </label>
  );
}

/** 체크 칸. 누르는 곳은 44px, 보이는 칸은 24px. */
export function CheckCell({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="check-cell">
      <input type="checkbox" className="check" aria-label={label} {...rest} />
    </label>
  );
}

/** 만든 링크를 보여 주고 복사하는 칸. */
export function LinkField({ label, copyLabel, value }: { label: string; copyLabel: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="linkfield">
      <input aria-label={label} readOnly value={value} onFocus={(event) => event.target.select()} />
      <Button aria-label={copyLabel} onClick={async () => setCopied(await copy(value))}>
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

export function ErrorText({ message }: { message: string }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null;
}

export function Busy() {
  return (
    <p className="busy" role="status">
      연결을 확인하고 있어요.
    </p>
  );
}

/** 기다리는 중임을 알리는 세 점. 글은 옆에 따로 둔다. */
export function Waiting() {
  return (
    <span className="waiting-dots" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
