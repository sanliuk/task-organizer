import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { Credit } from './AppFooter';

export default function Auth() {
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (provider: 'google' | 'email', email?: string, password?: string) => {
    setError(null);
    if (provider === 'google') {
      await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { 
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account'
          }
        }
      });
    } else if (provider === 'email' && email && password) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    }
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      width: '100%',
      padding: '20px',
      boxSizing: 'border-box',
      background: 'var(--bg)'
    }}>
      <div style={{
        maxWidth: 340,
        width: '100%',
        margin: 'auto',
        padding: '32px 24px',
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        color: 'var(--text)',
        textAlign: 'center',
        fontFamily: 'inherit',
        boxSizing: 'border-box'
      }}>
        <h1 style={{ marginBottom: 8, fontWeight: 700, fontSize: 28, letterSpacing: '-0.02em', wordBreak: 'break-word' }}>Hej Liuk ;)</h1>
        <p style={{ marginBottom: 24, color: 'var(--text-secondary)', fontSize: 16, wordBreak: 'break-word' }}>
          Sign in to manage your tasks securely and efficiently.
        </p>
        <button
          className="btn btn-secondary"
          onClick={() => handleLogin('google')}
          style={{
            fontSize: 16,
            gap: 10,
            margin: '0 auto 8px',
            width: '100%',
            maxWidth: '100%',
            boxSizing: 'border-box'
          }}
        >
          <svg width="20" height="20" viewBox="0 0 48 48" style={{ display: 'inline', verticalAlign: 'middle', flexShrink: 0 }}><g><path fill="#4285F4" d="M43.611 20.083H42V20H24v8h11.303C33.972 32.833 29.418 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c2.803 0 5.377.99 7.413 2.626l6.293-6.293C34.583 6.053 29.555 4 24 4 12.954 4 4 12.954 4 24s8.954 20 20 20c11.046 0 20-8.954 20-20 0-1.341-.138-2.651-.389-3.917z"/><path fill="#34A853" d="M6.306 14.691l6.571 4.819C14.655 16.108 19.001 13 24 13c2.803 0 5.377.99 7.413 2.626l6.293-6.293C34.583 6.053 29.555 4 24 4c-7.732 0-14.37 4.388-17.694 10.691z"/><path fill="#FBBC05" d="M24 44c5.304 0 10.13-1.818 13.857-4.924l-6.414-5.264C29.418 36 24 36 24 36c-5.418 0-9.972-3.167-11.303-8.083l-6.57 5.081C9.63 39.612 16.268 44 24 44z"/><path fill="#EA4335" d="M43.611 20.083H42V20H24v8h11.303C34.62 32.833 29.418 36 24 36c-5.418 0-9.972-3.167-11.303-8.083l-6.57 5.081C9.63 39.612 16.268 44 24 44c5.304 0 10.13-1.818 13.857-4.924l-6.414-5.264C29.418 36 24 36 24 36c-5.418 0-9.972-3.167-11.303-8.083l-6.57 5.081C9.63 39.612 16.268 44 24 44z"/></g></svg>
          <span>Sign in with Google</span>
        </button>
        {error && <div style={{ color: 'var(--danger-text)', marginTop: 12, wordBreak: 'break-word' }}>{error}</div>}
      </div>
      <p className="auth-credit"><Credit /></p>
    </div>
  );
} 