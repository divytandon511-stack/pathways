import React, { useState } from 'react';

export function Access({ api, onLogin, token }) {
  const [factor, challenge] = useState(false);
  const [verifying, verify] = useState(false);
  const [mode, setMode] = useState(token ? 'join' : 'login');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (verifying) fields.code = fields.code.trim();
      if (mode === 'join') fields.invitation = token;
      const user = await api('auth/' + (mode === 'login' ? 'login' : 'register'), 'POST', fields);
      history.replaceState(null, '', location.pathname);
      if (user.verificationRequired) {
        verify(true);
        return;
      }
      if (user.factorRequired) {
        challenge(true);
        return;
      }
      onLogin(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="gate">
      <div className="scene">
        <div className="brand">
          <span>✳</span> Pathways
        </div>
        <div>
          <h1>
            Find your
            <br />
            <em>next direction.</em>
          </h1>
          <p>Explore 60 careers, build your roadmap and meet a counselor at your school.</p>
        </div>
      </div>
      <main>
        <section className="sheet access">
          <small>PATHWAYS CAREER STUDIO</small>
          <h1>
            {mode === 'join'
              ? 'Join your school'
              : mode === 'create'
                ? 'Create a school workspace'
                : 'Welcome back'}
          </h1>
          <p>
            {mode === 'join'
              ? 'Use the email address on your invitation.'
              : mode === 'create'
                ? 'You will administer a new school workspace and invite its members.'
                : 'Sign in to your school workspace.'}
          </p>
          <form key={mode} onSubmit={submit}>
            {mode !== 'login' && (
              <label>
                Your name
                <input name="name" autoComplete="name" maxLength="100" required />
              </label>
            )}
            {mode === 'create' && (
              <label>
                School name
                <input name="schoolName" autoComplete="organization" maxLength="150" required />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                minLength={mode === 'login' ? 1 : 12}
                maxLength="256"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
              />
            </label>
            {factor && (
              <label>
                Authenticator or recovery code
                <input name="otp" autoComplete="one-time-code" maxLength="64" required />
                <small>
                  Use a fresh code. A recovery code disables the authenticator so you can set it up
                  again.
                </small>
              </label>
            )}
            {verifying && (
              <label>
                Email verification code
                <input name="code" autoComplete="one-time-code" required maxLength={40} />
                <small>Paste the code sent to your email. It expires in 15 minutes.</small>
              </label>
            )}
            {mode !== 'login' && <small>Use at least 12 characters.</small>}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {mode === 'login'
                ? 'Sign in'
                : mode === 'join'
                  ? 'Accept invitation'
                  : verifying
                    ? 'Verify and create school'
                    : 'Create school'}
            </button>
          </form>
          {mode === 'login' && (
            <p>
              <a href="#forgot">Forgot password?</a>
            </p>
          )}
          <button
            disabled={busy}
            onClick={() => {
              verify(false);
              challenge(false);
              setMode(mode === 'login' ? (token ? 'join' : 'create') : 'login');
              setError('');
            }}
          >
            {mode === 'login'
              ? token
                ? 'Accept invitation'
                : 'Create a school workspace'
              : 'Back to sign in'}
          </button>
        </section>
      </main>
    </div>
  );
}
export function Invitations({ api, onSent }) {
  const [sent, setSent] = useState(false);
  const [link, setLink] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setError('');
    setLink('');
    setSent(false);
    setBusy(true);
    try {
      const result = await api(
        'invitations',
        'POST',
        Object.fromEntries(new FormData(e.currentTarget)),
      );
      setSent(result.sent);
      onSent();
      if (result.token) setLink(location.origin + location.pathname + '#invite=' + result.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sheet">
      <h2>Invite a school member</h2>
      <form className="memberform" onSubmit={submit}>
        <label>
          Email
          <input type="email" name="email" required />
        </label>
        <label>
          Role
          <select name="role">
            <option value="STUDENT">Student</option>
            <option value="COUNSELOR">Counselor</option>
            <option value="SCHOOL_ADMIN">School admin</option>
          </select>
        </label>
        <button disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {sent && (
        <p role="status">
          Invitation sent. Ask the recipient to check their inbox and spam folder.
        </p>
      )}
      {link && (
        <label>
          <p role="status">Local development only. Share this link privately.</p>
          This single-use link expires in 48 hours.
          <input
            aria-label="Invitation link"
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </section>
  );
}

export function Recovery({ api, token }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      if (token) {
        const password = fields.get('password');
        if (password !== fields.get('confirm')) throw Error('The passwords must match.');
        await api('auth/reset', 'POST', { token, password });
        history.replaceState(null, '', location.pathname);
        setMessage('Password changed. Sign in again with your new password.');
      } else {
        await api('auth/forgot', 'POST', { email: fields.get('email') });
        setMessage(
          'If this address has a Pathways account, check your inbox and spam folder for a link. It expires in 30 minutes.',
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main>
      <section className="sheet access">
        <small>PATHWAYS CAREER STUDIO</small>
        <h1>{token ? 'Choose a new password' : 'Forgot your password?'}</h1>
        {message ? (
          <p role="status">{message}</p>
        ) : (
          <form onSubmit={submit}>
            {token ? (
              <>
                <label>
                  New password
                  <input
                    required
                    minLength={12}
                    maxLength={256}
                    type="password"
                    name="password"
                    autoComplete="new-password"
                  />
                </label>
                <small>Use at least 12 characters.</small>
                <label>
                  Confirm password
                  <input required type="password" name="confirm" autoComplete="new-password" />
                </label>
              </>
            ) : (
              <label>
                Account email
                <input
                  required
                  type="email"
                  name="email"
                  readOnly={verifying}
                  autoComplete="email"
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
              {token ? 'Change password' : 'Email reset link'}
            </button>
          </form>
        )}
        {token && error && <a href="#forgot">Request another link</a>}
        <p>
          <a href="/">Back to sign in</a>
        </p>
      </section>
    </main>
  );
}
