import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { SessionProvider } from './state/session';
import { SpeechProvider } from './state/speech';
import { StoreProvider } from './state/store';
import { GameScreen } from './screens/Game';
import { HomeScreen } from './screens/Home';
import { SettingsScreen } from './screens/Settings';
import { SetupScreen } from './screens/Setup';
import { StatsScreen } from './screens/Stats';
import { SummaryScreen } from './screens/Summary';
import { WordsScreen } from './screens/Words';

export function App() {
  return (
    <StoreProvider>
      <SpeechProvider>
        <SessionProvider>
          <HashRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<HomeScreen />} />
                <Route path="setup" element={<SetupScreen />} />
                <Route path="game" element={<GameScreen />} />
                <Route path="summary" element={<SummaryScreen />} />
                <Route path="words" element={<WordsScreen />} />
                <Route path="stats" element={<StatsScreen />} />
                <Route path="settings" element={<SettingsScreen />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </HashRouter>
        </SessionProvider>
      </SpeechProvider>
    </StoreProvider>
  );
}
