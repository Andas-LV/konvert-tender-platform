import type { ReactNode } from 'react';
import { PHASE, type Phase } from '@/lib/format';
import type { FileRow } from '@/lib/tenders';

export const Badge = ({ phase }: { phase: Phase }) => <span className={`badge ${phase}`}>{PHASE[phase]}</span>;

export function Envelope({ open = false, size = 72 }: { open?: boolean; size?: number }) {
  return (
    <svg className="envelope" width={size} height={size * 0.78} viewBox="0 0 100 78" aria-hidden="true">
      {open ? (
        <>
          <path d="M4 32 50 2l46 30v42H4z" fill="#b98d54" />
          <path d="M14 14h72v48H14z" fill="#fff" stroke="#c9d1dc" />
          <path d="M24 25h40M24 34h52" stroke="#9aa8bb" strokeWidth="3" />
          <path d="M4 32l46 26 46-26v42H4z" fill="#dcb880" />
          <path d="M4 74l38-20M96 74 58 54" stroke="#b98d54" strokeWidth="1.5" />
        </>
      ) : (
        <>
          <path d="M4 8h92v66H4z" fill="#dcb880" />
          <path d="M4 74l38-32M96 74 58 42" stroke="#b98d54" strokeWidth="1.5" />
          <path d="M4 8h92L50 48z" fill="#cda468" stroke="#b98d54" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="50" cy="45" r="11" fill="#a8261c" />
          <circle cx="50" cy="45" r="6.5" fill="none" stroke="#d96a5f" strokeWidth="1.5" />
        </>
      )}
    </svg>
  );
}

const STEPS: { label: string; phases: Phase[] }[] = [
  { label: 'Подготовка', phases: ['draft'] }, { label: 'Приём предложений', phases: ['published'] },
  { label: 'Оценка', phases: ['evaluation'] }, { label: 'Утверждение', phases: ['approval'] }, { label: 'Итог', phases: ['awarded', 'failed', 'cancelled'] },
];
export function Steps({ phase }: { phase: Phase }) {
  const now = STEPS.findIndex((s) => s.phases.includes(phase));
  const stopped = phase === 'failed' || phase === 'cancelled';
  return (
    <ol className="steps" aria-label="Этапы тендера">
      {STEPS.map((s, i) => (
        <li key={s.label} className={i === now ? (stopped ? 'now stopped' : 'now') : i < now && !stopped ? 'done' : ''} aria-current={i === now ? 'step' : undefined}>{s.label}</li>
      ))}
    </ol>
  );
}

export function Files({ files }: { files: FileRow[] }) {
  if (!files.length) return null;
  return (
    <ul className="files">
      {files.map((f) => <li key={f.id}><a href={`/files/${f.id}`}>{f.name}</a> <span className="muted">{Math.max(1, Math.round(f.size / 1024))} КБ</span></li>)}
    </ul>
  );
}

/** Раскрывающийся блок для действий с последствиями: одно нажатие ничего не отправляет */
export const More = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="more"><summary>{title}</summary><div>{children}</div></details>
);
