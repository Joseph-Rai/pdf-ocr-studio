import { useState, type FormEvent } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useLogout } from '../hooks/useAuth';
import {
  useCreateSample,
  useDeleteSample,
  useSamples,
  useUpdateSample,
} from '../hooks/useSamples';
import type { AuthOutletContext } from '../layouts/AuthLayout';
import { useTranslation } from 'react-i18next';

export default function SamplePage() {
  const { t } = useTranslation();
  const { user } = useOutletContext<AuthOutletContext>();
  const navigate = useNavigate();

  const logout = useLogout();
  const samples = useSamples();
  const createSample = useCreateSample();
  const updateSample = useUpdateSample();
  const deleteSample = useDeleteSample();

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const items = samples.data?.pages.flatMap((page) => page.content) ?? [];
  const isMutating = createSample.isPending || updateSample.isPending;

  const handleError = (error: unknown) => {
    setErrorMessage(error instanceof ApiError ? error.message : t('sample.error'));
  };

  const resetForm = () => {
    setTitle('');
    setContent('');
    setEditingId(null);
    setErrorMessage(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const payload = { title: title.trim(), content: content.trim() || undefined };

    if (editingId == null) {
      createSample.mutate(payload, { onSuccess: resetForm, onError: handleError });
    } else {
      updateSample.mutate({ id: editingId, payload }, { onSuccess: resetForm, onError: handleError });
    }
  };

  const handleEdit = (id: number, nextTitle: string, nextContent: string | null) => {
    setEditingId(id);
    setTitle(nextTitle);
    setContent(nextContent ?? '');
    setErrorMessage(null);
  };

  const handleDelete = (id: number) => {
    if (!window.confirm(t('sample.deleteConfirm'))) {
      return;
    }
    deleteSample.mutate(id, { onError: handleError });
  };

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSettled: () => navigate('/login', { replace: true }),
    });
  };

  return (
    <div className="app-shell legacy-scope">
      <header className="topbar">
        <h1>Spring Boot + React Starter</h1>
        <div className="topbar-user">
          <span>
            {user.name} ({user.username})
          </span>
          <button
            type="button"
            className="secondary"
            onClick={handleLogout}
            disabled={logout.isPending}
          >
            {t('sample.logout')}
          </button>
        </div>
      </header>

      <main className="content">
        <section className="card">
          <h2>
            {editingId == null ? t('sample.create') : t('sample.editTitle', { 0: editingId })}
          </h2>
          <form className="sample-form" onSubmit={handleSubmit}>
            <input
              placeholder={t('sample.titlePlaceholder')}
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              required
            />
            <textarea
              placeholder={t('sample.contentPlaceholder')}
              value={content}
              maxLength={2000}
              rows={3}
              onChange={(event) => setContent(event.target.value)}
            />
            <div className="form-actions">
              <button type="submit" disabled={isMutating}>
                {editingId == null ? t('sample.submitCreate') : t('sample.submitEdit')}
              </button>
              {editingId != null && (
                <button type="button" className="secondary" onClick={resetForm}>
                  {t('action.cancel')}
                </button>
              )}
            </div>
          </form>
          {errorMessage && (
            <p className="error" role="alert">
              {errorMessage}
            </p>
          )}
        </section>

        <section className="card">
          <h2>{t('sample.listTitle')}</h2>
          {samples.isLoading ? (
            <p className="muted">{t('sample.loading')}</p>
          ) : samples.isError ? (
            <p className="error">{t('sample.loadFailed')}</p>
          ) : items.length === 0 ? (
            <p className="muted">{t('sample.empty')}</p>
          ) : (
            <ul className="sample-list">
              {items.map((sample) => (
                <li key={sample.id}>
                  <div>
                    <strong>{sample.title}</strong>
                    {sample.content && <p>{sample.content}</p>}
                    <small className="muted">
                      #{sample.id} · {new Date(sample.inputDt).toLocaleString('ko-KR')}
                    </small>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => handleEdit(sample.id, sample.title, sample.content)}
                    >
                      {t('sample.edit')}
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => handleDelete(sample.id)}
                      disabled={deleteSample.isPending}
                    >
                      {t('sample.delete')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {samples.hasNextPage && (
            <button
              type="button"
              className="load-more"
              onClick={() => samples.fetchNextPage()}
              disabled={samples.isFetchingNextPage}
            >
              {samples.isFetchingNextPage ? t('sample.loading') : t('sample.more')}
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
