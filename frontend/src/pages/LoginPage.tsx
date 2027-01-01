import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { useLogin, useMe } from '../hooks/useAuth';

interface LocationState {
  from?: { pathname?: string };
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const location = useLocation();
  const { data: me } = useMe();
  const login = useLogin();

  const [username, setUsername] = useState('demo');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const from = (location.state as LocationState | null)?.from?.pathname ?? '/samples';

  // 이미 로그인된 상태로 /login 에 오면 원래 경로로 보낸다.
  if (me) {
    return <Navigate to={from} replace />;
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    login.mutate(
      { username, password },
      {
        onSuccess: () => navigate(from, { replace: true }),
        onError: (error) => {
          setErrorMessage(error instanceof ApiError ? error.message : t('login.failed'));
        },
      },
    );
  };

  return (
    <main className="login-page legacy-scope">
      <form className="card login-card" onSubmit={handleSubmit}>
        <h1>{t('login.title')}</h1>
        <p className="muted">{t('login.demoAccount')}</p>

        <label htmlFor="username">{t('login.username')}</label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
        />

        <label htmlFor="password">{t('login.password')}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        {errorMessage && (
          <p className="error" role="alert">
            {errorMessage}
          </p>
        )}

        <button type="submit" disabled={login.isPending}>
          {login.isPending ? t('login.pending') : t('login.submit')}
        </button>
      </form>
    </main>
  );
}
