import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, type To } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useRefresh } from '../hooks/useRefresh';
import { api } from '../services/api';
import { firstName } from '../services/format';
import { LegalNotice } from './Ui';
import {
  BellIcon,
  ChartIcon,
  ChevronLeftIcon,
  HomeIcon,
  ListIcon,
  PlusIcon,
  RefreshIcon,
  UserIcon,
} from './Icons';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  exact?: boolean;
}

/**
 * `up` is the screen that sits above this one. The back button prefers real
 * history, and falls back to `up` when there is none to pop.
 */
const TITLES: { match: RegExp; title: string; up?: To }[] = [
  { match: /^\/complaints\/new$/, title: 'New complaint', up: '/complaints' },
  { match: /^\/complaints\/\d+$/, title: 'Complaint', up: '/complaints' },
  { match: /^\/complaints$/, title: 'Complaints', up: '/' },
  { match: /^\/notifications$/, title: 'Notifications', up: '/' },
  { match: /^\/profile$/, title: 'My account', up: '/' },
  { match: /^\/admin\/reports$/, title: 'Reports', up: '/admin' },
  { match: /^\/admin\/people$/, title: 'People', up: '/admin' },
  { match: /^\/admin\/catalogs$/, title: 'Catalogs', up: '/admin' },
  { match: /^\/admin$/, title: 'Dashboard', up: '/' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { refresh, refreshing } = useRefresh();
  const location = useLocation();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);

  const canCreate = Boolean(user?.canCreateComplaints);
  const isAdmin = Boolean(user?.isAdmin);

  const navItems: NavItem[] = isAdmin
    ? [
        { to: '/', label: 'Home', icon: <HomeIcon />, exact: true },
        { to: '/complaints', label: 'Complaints', icon: <ListIcon /> },
        ...(canCreate ? [{ to: '/complaints/new', label: 'New', icon: <PlusIcon /> }] : []),
        { to: '/admin', label: 'Reports', icon: <ChartIcon /> },
        { to: '/profile', label: 'Account', icon: <UserIcon /> },
      ]
    : canCreate
      ? [
          { to: '/', label: 'Home', icon: <HomeIcon />, exact: true },
          { to: '/complaints', label: 'Complaints', icon: <ListIcon /> },
          { to: '/complaints/new', label: 'New', icon: <PlusIcon /> },
          { to: '/notifications', label: 'Alerts', icon: <BellIcon /> },
          { to: '/profile', label: 'Account', icon: <UserIcon /> },
        ]
      : [
          { to: '/', label: 'Home', icon: <HomeIcon />, exact: true },
          { to: '/complaints', label: 'Complaints', icon: <ListIcon /> },
          { to: '/notifications', label: 'Alerts', icon: <BellIcon /> },
          { to: '/profile', label: 'Account', icon: <UserIcon /> },
        ];

  const refreshUnread = useCallback(async () => {
    try {
      const { unreadCount } = await api.unreadCount();
      setUnread(unreadCount);
    } catch {
      /* the badge is not worth surfacing an error for */
    }
  }, []);

  useEffect(() => {
    void refreshUnread();
    const timer = window.setInterval(refreshUnread, 60_000);

    // Coming back to the app is the moment the badge is most likely stale.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshUnread();
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refreshUnread, location.pathname]);

  // Tapping a push notification asks the already-open app to move, rather than
  // opening a second copy.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;

    const onMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NAVIGATE' && typeof event.data.url === 'string') {
        navigate(event.data.url);
        void refreshUnread();
      }
    };

    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate, refreshUnread]);

  const route = TITLES.find((entry) => entry.match.test(location.pathname));
  const isHome = location.pathname === '/';
  const title = isHome ? `Hello, ${firstName(user?.fullName) || 'there'}` : route?.title || 'Kartar Complaints';
  const up = route?.up ?? '/';

  const goBack = useCallback(() => {
    // Opening a task straight from a push notification leaves nothing in the
    // app's own history, and popping that entry would throw the person out of
    // the app entirely. React Router stamps each entry it creates with an
    // index, which is how we tell a deep link apart from real navigation.
    const index = (window.history.state as { idx?: number } | null)?.idx;

    if (typeof index === 'number' && index > 0) navigate(-1);
    else navigate(up, { replace: true });
  }, [navigate, up]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header__bar">
          <div className="app-header__left">
            {!isHome && (
              <button type="button" className="icon-button" aria-label="Go back" onClick={goBack}>
                <ChevronLeftIcon />
              </button>
            )}

            <div className="app-header__title">
              {title}
              {isHome && (
                <span className="app-header__subtitle">
                  {user?.isSuperAdmin
                    ? 'Super administrator'
                    : user?.isAdmin
                      ? 'Administrator'
                      : user?.designation || 'Kartar Valves'}
                </span>
              )}
            </div>
          </div>

          <Link to="/" className="app-header__brandmark">
            <img src="/brand-logo.jpg" alt="Kartar Valves" />
          </Link>

          <div className="app-header__actions">
            <button
              type="button"
              className="icon-button"
              aria-label="Refresh this page"
              onClick={() => {
                refresh();
                void refreshUnread();
              }}
            >
              <RefreshIcon className={refreshing ? 'is-spinning' : undefined} />
            </button>

            <NavLink to="/notifications" className="icon-button" aria-label="Notifications">
              <BellIcon />
              {unread > 0 && (
                <span className="icon-button__badge">{unread > 99 ? '99+' : unread}</span>
              )}
            </NavLink>
          </div>
        </div>
      </header>

      <main className="app-main">
        {children}
        <LegalNotice />
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.exact}
            className={({ isActive }) => `bottom-nav__item${isActive ? ' is-active' : ''}`}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.to === '/notifications' && unread > 0 && <span className="bottom-nav__dot" />}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
