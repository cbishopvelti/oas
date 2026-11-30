import { useEffect, useRef, useState } from 'react';

// clawswap's branch menu for the dev environment (https://github.com/cbishopvelti/clawswap): a Branches
// button that opens clawswap's page in a dropdown, and a Pull button for the branch that's checked out.
// Only in `npm run start`: a production build renders nothing. The same file is in oas-web and
// oas-web-public, as create-react-app can't import from outside src.
//
// The project's page on the clawswap daemon: /p/<id>, its id being the name in clawswap.exs. Use localhost
// (not 127.0.0.1) so the framed page is same-site and keeps its cookie. Set REACT_APP_CLAWSWAP_URL in .env
// when clawswap.exs has another port or name.
const CLAWSWAP_URL = (process.env.REACT_APP_CLAWSWAP_URL || 'http://localhost:27390/p/oas').replace(/\/$/, '');

const buttonStyle = {
  font: '13px system-ui, sans-serif',
  color: '#1d2129',
  background: '#fff',
  border: '1px solid #c9ced6',
  borderRadius: 6,
  padding: '4px 10px',
  cursor: 'pointer',
  boxShadow: '0 1px 4px rgb(0 0 0 / 0.2)'
};
const barButtonStyle = {
  font: 'inherit', color: 'inherit', background: 'none', border: 0, padding: '0 6px', cursor: 'pointer',
  textDecoration: 'none'
};

const DevClawswapMenu = () => {
  const [open, setOpen] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  // null until clawswap answers: the buttons stay hidden when it isn't running.
  const [state, setState] = useState(null);
  const ref = useRef(null);

  // The project's state as a stream: once when it opens, then on every change, however a switch was
  // started (this menu, a Stream Deck key, the command line). A new switch.doneAt means a switch or pull
  // is done and the servers listen again, so reload; it goes away while one runs, which isn't a reason to.
  useEffect(() => {
    let doneAt;
    const source = new EventSource(`${CLAWSWAP_URL}/events`);
    source.onmessage = (e) => {
      const next = JSON.parse(e.data);
      const nextDoneAt = next.switch?.doneAt ?? null;
      if (doneAt !== undefined && nextDoneAt !== null && nextDoneAt !== doneAt) return window.location.reload();
      if (doneAt === undefined || nextDoneAt !== null) doneAt = nextDoneAt;
      setState(next);
    };
    return () => source.close();
  }, []);

  // A key pressed in the frame never reaches this page, so the framed page says Escape.
  useEffect(() => {
    const onMessage = (e) => {
      if (e.origin !== new URL(CLAWSWAP_URL).origin) return;
      if (e.data?.clawswap === 'escape') setOpen(false);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!open) return;
    // On window, in the capture phase, so nothing in the page can stop them.
    const onPointerDown = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKeyDown = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  // Leave it out of a Chrome that a walkthrough or a browser test drives.
  if (!state || navigator.webdriver) return null;

  const run = state.switch;
  const running = run?.phase === 'running';
  const behind = state.upstream?.behind;
  const pull = () => fetch(`${CLAWSWAP_URL}/pull`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
  }).catch(() => {});

  return <div ref={ref} data-clawswap-menu style={{
    position: 'fixed', right: 12, bottom: 12, zIndex: 2000, display: 'flex', gap: 6, alignItems: 'center'
  }}>
    <button
      style={{ ...buttonStyle, ...(behind ? { borderColor: '#2f74d0', color: '#2f74d0' } : {}), opacity: running ? 0.6 : 1 }}
      disabled={running}
      title="Pull the branch that's checked out"
      onClick={pull}
    >
      {running ? `${run.step || 'Switching'}…` : behind ? `↓ Pull ${behind} new` : '↓ Pull'}
    </button>
    <button
      style={{ ...buttonStyle, ...(open ? { borderColor: '#6d4aff', color: '#6d4aff' } : {}) }}
      aria-expanded={open}
      title="Switch branch (clawswap)"
      onClick={() => setOpen(!open)}
    >
      ⎇ {state.current?.branch || 'Branches'} ▴
    </button>
    {/* Loaded with the page and only hidden while closed, so it keeps following a switch, and tells
        clawswap when this tab comes into view. */}
    <div style={{
      display: open ? 'flex' : 'none', flexDirection: 'column',
      position: 'absolute', right: 0, bottom: 'calc(100% + 6px)',
      width: 'min(340px, calc(100vw - 24px))', height: 'min(440px, 70vh)',
      background: '#fff', border: '1px solid #c9ced6', borderRadius: 10, overflow: 'hidden',
      boxShadow: '0 8px 30px rgb(0 0 0 / 0.25)'
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 2, padding: '4px 6px 4px 10px',
        borderBottom: '1px solid #dde1e7', font: '12px system-ui, sans-serif', color: '#6a7280'
      }}>
        <span style={{ flex: 1 }}>clawswap</span>
        <button style={barButtonStyle} title="Reload the menu" onClick={() => setFrameKey((k) => k + 1)}>↻</button>
        <a style={barButtonStyle} href={CLAWSWAP_URL} target="_blank" rel="noreferrer" title="Open the full page">↗</a>
        <button style={barButtonStyle} title="Close" onClick={() => setOpen(false)}>✕</button>
      </div>
      <iframe key={frameKey} src={CLAWSWAP_URL} title="clawswap" style={{ flex: 1, width: '100%', border: 0 }} />
    </div>
  </div>;
};

export const ClawswapMenu = process.env.NODE_ENV === 'development' ? DevClawswapMenu : () => null;
