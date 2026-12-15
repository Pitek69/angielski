// App shell: bottom nav on mobile, compact side rail on desktop.
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useStore } from '../state/store';
import { useTheme } from './theme';
import { Button, Notice } from './ui';

const NAV = [
  { to: '/', label: 'Start', icon: '⌂' },
  { to: '/setup', label: 'Graj', icon: '▶' },
  { to: '/words', label: 'Słówka', icon: '≡' },
  { to: '/stats', label: 'Statystyki', icon: '▤' },
  { to: '/settings', label: 'Ustawienia', icon: '⚙' },
];

export function Layout() {
  const { loadMessage, dismissLoadMessage, saveFailed } = useStore();
  const { dark, toggle } = useTheme();
  const location = useLocation();
  const inGame = location.pathname === '/game';
  return (
    <div className="min-h-dvh md:pl-20">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Przejdź do treści
      </a>
      <nav aria-label="Główna nawigacja" className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col items-center gap-1 border-r border-border bg-surface py-4 md:flex">
        <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-sm font-bold text-primary-fg" aria-hidden>
          Sł
        </div>
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex w-16 flex-col items-center rounded-xl px-1 py-2 text-[11px] font-medium ${isActive ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-surface-2 hover:text-fg'}`
            }
          >
            <span className="text-lg leading-none" aria-hidden>
              {n.icon}
            </span>
            <span className="mt-1">{n.label}</span>
          </NavLink>
        ))}
        <div className="mt-auto">
          <Button variant="ghost" size="sm" onClick={toggle} aria-label={dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'} title={dark ? 'Jasny motyw' : 'Ciemny motyw'}>
            {dark ? '☀' : '☾'}
          </Button>
        </div>
      </nav>

      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-surface/95 px-4 py-2 backdrop-blur md:hidden">
        <span className="font-bold text-primary">Słówka</span>
        <Button variant="ghost" size="sm" onClick={toggle} aria-label={dark ? 'Włącz jasny motyw' : 'Włącz ciemny motyw'}>
          {dark ? '☀' : '☾'}
        </Button>
      </div>

      <main id="main" className={`mx-auto max-w-5xl px-4 pt-5 sm:px-6 ${inGame ? 'pb-8' : 'pb-28 md:pb-10'}`}>
        {(loadMessage || saveFailed) && (
          <div className="mb-4 space-y-2">
            {loadMessage && (
              <Notice tone="warning" action={<Button size="sm" onClick={dismissLoadMessage}>OK</Button>}>
                {loadMessage}
              </Notice>
            )}
            {saveFailed && <Notice tone="danger">Nie udało się zapisać postępu w pamięci przeglądarki (brak miejsca lub zablokowany dostęp). Wyeksportuj kopię w Ustawieniach.</Notice>}
          </div>
        )}
        <Outlet />
      </main>

      {!inGame && (
        <nav aria-label="Główna nawigacja" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) => `flex flex-1 flex-col items-center py-2 text-[11px] font-medium ${isActive ? 'text-primary' : 'text-muted'}`}
            >
              <span className="text-lg leading-none" aria-hidden>
                {n.icon}
              </span>
              <span className="mt-0.5">{n.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
