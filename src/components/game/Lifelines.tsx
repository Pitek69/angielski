import type { LifelineId } from '../../types';
import { LIFELINE_IDS } from '../../lib/config';
import { LIFELINE_HELP, LIFELINE_LABELS, lifelineApplicability } from '../../lib/lifelines';
import { lifelineContext, type SessionState } from '../../lib/session';

/** Lifeline buttons with remaining counts. Inapplicable ones are disabled with the reason as tooltip/description. */
export function Lifelines({ session, onUse }: { session: SessionState; onUse: (id: LifelineId) => void }) {
  if (!session.question || session.question.mode === 'pairs') return null;
  const ctx = lifelineContext(session);
  const disabled = LIFELINE_IDS.map((id) => ({ id, app: lifelineApplicability(id, { ...ctx, remaining: session.lifelines[id] }) })).filter((x) => !x.app.available);
  return (
    <div>
    <div aria-label="Koła ratunkowe" role="group" className="flex flex-wrap gap-2">
      {LIFELINE_IDS.map((id) => {
        const remaining = session.lifelines[id];
        const app = lifelineApplicability(id, { ...ctx, remaining });
        const descId = `ll-${id}`;
        return (
          <span key={id}>
            <button
              type="button"
              disabled={!app.available}
              onClick={() => onUse(id)}
              title={app.available ? LIFELINE_HELP[id] : app.reason}
              aria-describedby={descId}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {LIFELINE_LABELS[id]}
              <span className="rounded-md bg-surface-2 px-1.5 tabular-nums text-muted">{remaining}</span>
            </button>
            <span id={descId} className="sr-only">
              {app.available ? LIFELINE_HELP[id] : app.reason}
            </span>
          </span>
        );
      })}
    </div>
    {disabled.length > 0 && (
      <details className="mt-2 text-xs text-muted">
        <summary className="cursor-pointer select-none">Dlaczego niektóre koła są niedostępne?</summary>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {disabled.map(({ id, app }) => (
            <li key={id}>
              <span className="font-medium text-fg">{LIFELINE_LABELS[id]}</span>: {app.reason}
            </li>
          ))}
        </ul>
      </details>
    )}
    </div>
  );
}
