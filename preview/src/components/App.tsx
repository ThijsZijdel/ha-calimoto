import { MapTrifoldIcon, MotorcycleIcon, UserIcon } from '@phosphor-icons/react';
import { Tabs, Tooltip } from 'radix-ui';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { formatDateTime } from '../lib/format';
import { useJson } from '../lib/useJson';
import { accountSchema, bikesSchema, ridesSchema, routesSchema, summarySchema } from '../types';
import { AccountPanel } from './AccountPanel';
import { BikeList } from './BikeCard';
import { Explorer } from './Explorer';
import { Resource } from './Resource';

const TABS = [
  { id: 'rides', label: 'Rides', Icon: MotorcycleIcon },
  { id: 'routes', label: 'Routes', Icon: MapTrifoldIcon },
  { id: 'account', label: 'Account', Icon: UserIcon },
] as const;

type TabId = (typeof TABS)[number]['id'];

const findTab = (id: string): TabId => TABS.find((tab) => tab.id === id)?.id ?? 'rides';
const tabFromHash = () => findTab(location.hash.slice(1));

export default function App() {
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const [showImagery, setShowImagery] = useState(false);
  const summary = useJson('/data/summary.json', summarySchema);
  const account = useJson('/data/account.json', accountSchema);
  const bikes = useJson('/data/bikes.json', bikesSchema);
  const rides = useJson('/data/rides.json', ridesSchema);
  const routes = useJson('/data/routes.json', routesSchema);

  useEffect(() => {
    const sync = () => setTab(tabFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const changeTab = (next: string) => {
    history.replaceState(null, '', `#${next}`);
    setTab(findTab(next));
  };

  return (
    <Tooltip.Provider delayDuration={400}>
      <Tabs.Root className="app" value={tab} onValueChange={changeTab}>
        <header className="topbar">
          <h1>Calimoto export</h1>
          <Tabs.List className="tabs" aria-label="Data sections">
            {TABS.map(({ id, label, Icon }) => (
              <Tabs.Trigger key={id} value={id}>
                <Icon weight={tab === id ? 'fill' : 'regular'} />
                {label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <label className="imagery-toggle">
            <input type="checkbox" checked={showImagery} onChange={(event) => setShowImagery(event.target.checked)} />
            Load online maps and bike photos
          </label>
          {summary.status === 'ready' && (
            <p className="muted topbar-date">{summary.data.account.display}, {formatDateTime(summary.data.exported_at)}</p>
          )}
        </header>

        {/* One panel for every tab, so the map, selection and sort survive tab changes. */}
        <Tabs.Content className="panel" value={tab} tabIndex={-1} asChild>
          <main>
            <div className="explorer" hidden={tab === 'account'}>
              <Explorer view={tab === 'routes' ? 'routes' : 'rides'} summary={summary} rides={rides} routes={routes} showImagery={showImagery} />
            </div>
            {tab === 'account' && (
              <div className="account">
                <Resource state={account} label="account">
                  {(data) => <AccountPanel account={data} />}
                </Resource>
                <Resource state={bikes} label="bikes">
                  {(data) => <BikeList bikes={data} showImagery={showImagery} />}
                </Resource>
              </div>
            )}
          </main>
        </Tabs.Content>
      </Tabs.Root>
      <Toaster className="toasts" theme="system" position="bottom-right" offset={20} />
    </Tooltip.Provider>
  );
}
