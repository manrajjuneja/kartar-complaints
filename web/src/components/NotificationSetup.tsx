import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePush } from '../hooks/usePush';
import { useInstallPrompt } from '../hooks/useInstallPrompt';
import { useToast } from '../hooks/useToast';
import { isIOS, isSafari } from '../services/platform';
import { Banner, Spinner } from './Ui';
import { BellIcon, CheckCircleIcon, ShareIcon } from './Icons';

/**
 * The iPhone instructions.
 *
 * Apple only exposes the Push API to web apps launched from the Home Screen,
 * and there is no API that can trigger the Share sheet, so this genuinely has
 * to be explained in words. Getting this screen right is the difference
 * between iPhone users receiving task alerts and not.
 */
function IosInstallGuide() {
  return (
    <Banner tone="warning" title="Add Kartar Complaints to your Home Screen first" icon={<ShareIcon size={20} />}>
      <p>
        Apple only allows notifications for apps saved to the Home Screen. It takes about fifteen
        seconds:
      </p>
      <ol className="install-steps">
        <li>
          Tap the <strong>Share</strong> button at the bottom of Safari (the square with an arrow
          pointing up).
        </li>
        <li>
          Scroll down and tap <strong>Add to Home Screen</strong>.
        </li>
        <li>
          Tap <strong>Add</strong> in the top right corner.
        </li>
        <li>
          Close Safari and open <strong>Kartar Complaints</strong> from the new icon on your Home Screen.
        </li>
        <li>Come back to this screen and turn on notifications.</li>
      </ol>
      {!isSafari() && (
        <p style={{ marginTop: 10 }}>
          <strong>Note:</strong> on iPhone this only works from Safari. If you are in Chrome, open
          the same link in Safari first.
        </p>
      )}
    </Banner>
  );
}

/**
 * The "are my notifications actually working?" panel.
 *
 * Deliberately blunt about the answer, including a real test message, because
 * "I never got the notification" is the failure that undermines the whole app.
 */
export function NotificationSetupCard() {
  const push = usePush();
  const install = useInstallPrompt();
  const { showToast, showError } = useToast();
  const [testing, setTesting] = useState(false);

  async function handleEnable() {
    const ok = await push.enable();
    if (ok) showToast('Notifications are on for this device.', 'success');
  }

  async function handleTest() {
    setTesting(true);
    try {
      const ok = await push.sendTest();
      if (ok) showToast('Test sent. It should appear on this device in a moment.', 'success');
      else showError(new Error(push.error || 'The test could not be sent.'));
    } finally {
      setTesting(false);
    }
  }

  if (push.loading) {
    return (
      <div className="card card--padded">
        <Spinner dark />
      </div>
    );
  }

  const working = push.subscribed && push.blocker === 'NONE';

  return (
    <div className="card">
      <div className="card__header">
        <span className="card__title">Notifications on this device</span>
        {working ? (
          <span className="badge badge--green badge--dot">Working</span>
        ) : (
          <span className="badge badge--amber badge--dot">Not set up</span>
        )}
      </div>

      <div className="card__body stack">
        {working && (
          <>
            <div className="row" style={{ gap: 10, color: 'var(--green-600)' }}>
              <CheckCircleIcon size={22} />
              <div>
                <div className="text-bold">You will be alerted here</div>
                <div className="text-small text-muted">
                  Registered on {push.deviceCount} device{push.deviceCount === 1 ? '' : 's'}.
                </div>
              </div>
            </div>

            <div className="button-row">
              <button
                type="button"
                className="button button--secondary button--small"
                onClick={handleTest}
                disabled={testing}
              >
                {testing ? <Spinner dark /> : null}
                Send a test notification
              </button>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => void push.disable()}
                disabled={push.busy}
              >
                Turn off on this device
              </button>
            </div>
          </>
        )}

        {!working && push.blocker === 'IOS_NEEDS_INSTALL' && <IosInstallGuide />}

        {!working && push.blocker === 'PERMISSION_DENIED' && (
          <Banner tone="danger" title="Notifications are blocked">
            You previously refused notifications for this app.
            {isIOS() ? (
              <> Open iPhone <strong>Settings, Notifications, Kartar Complaints</strong> and allow them.</>
            ) : (
              <> Tap the lock icon next to the address bar, then allow notifications and reload.</>
            )}
          </Banner>
        )}

        {!working && push.blocker === 'UNSUPPORTED' && (
          <Banner tone="warning" title="This browser cannot show notifications">
            Open the app in Chrome on Android, or Safari on iPhone.
          </Banner>
        )}

        {!working && push.blocker === 'SERVER_NOT_CONFIGURED' && (
          <Banner tone="warning" title="Not switched on yet">
            Push notifications have not been configured on the server. Ask your administrator to run
            the setup step.
          </Banner>
        )}

        {!working && push.blocker === 'NONE' && (
          <>
            <p className="text-small text-muted">
              Turn these on and your phone will alert you the moment a task is assigned to you or
              sent back for changes.
            </p>
            <button
              type="button"
              className="button button--primary button--block"
              onClick={handleEnable}
              disabled={push.busy}
            >
              {push.busy ? <Spinner /> : <BellIcon size={18} />}
              Turn on notifications
            </button>
          </>
        )}

        {push.error && push.blocker === 'NONE' && <div className="field__error">{push.error}</div>}

        {!install.installed && install.canPrompt && (
          <>
            <hr className="divider" />
            <div className="row row--between" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: '12rem' }}>
                <div className="text-bold text-small">Install the app</div>
                <div className="text-small text-muted">
                  Adds an icon to your home screen and opens without the browser bars.
                </div>
              </div>
              <button
                type="button"
                className="button button--secondary button--small"
                style={{ flexShrink: 0 }}
                onClick={() => void install.promptInstall()}
              >
                Install
              </button>
            </div>
          </>
        )}

        {push.whatsappFallback && !working && (
          <p className="text-small text-muted">
            In the meantime you will still receive task alerts on WhatsApp.
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A one-line nudge for the home screen. Stays out of the way once notifications
 * are working, and can be dismissed for the session by people who keep refusing.
 */
export function NotificationNudge() {
  const push = usePush();
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem('kartar_hide_push_nudge') === '1'
  );

  if (push.loading || dismissed) return null;
  if (push.subscribed && push.blocker === 'NONE') return null;
  if (push.blocker === 'SERVER_NOT_CONFIGURED' || push.blocker === 'UNSUPPORTED') return null;

  const message =
    push.blocker === 'IOS_NEEDS_INSTALL'
      ? 'Add this app to your Home Screen to get task alerts on your iPhone.'
      : push.blocker === 'PERMISSION_DENIED'
        ? 'Notifications are blocked, so you may miss new tasks.'
        : 'Turn on notifications so you know the moment a task is assigned to you.';

  return (
    <div style={{ marginBottom: 16 }}>
      <Banner
        tone="warning"
        title="You are not getting task alerts"
        icon={<BellIcon size={20} />}
        actions={
          <>
            <Link className="button button--secondary button--small" to="/profile">
              Set up notifications
            </Link>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => {
                sessionStorage.setItem('kartar_hide_push_nudge', '1');
                setDismissed(true);
              }}
            >
              Not now
            </button>
          </>
        }
      >
        {message}
      </Banner>
    </div>
  );
}
