import { useTranslation } from 'react-i18next';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

/** What a page that failed to render shows instead, with the app still around it. */
export function RouteError() {
  const { t } = useTranslation();
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : String(error);
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-3 p-6" role="alert" data-testid="route-error">
      <section className="rounded-panel border border-line bg-surface-1 p-5">
        <h1 className="text-lg font-bold text-ink-1">
          {t(notFound ? 'errorPage.notFound' : 'errorPage.title')}
        </h1>
        {notFound ? null : <p className="mt-1 text-sm text-ink-2">{t('errorPage.body')}</p>}
        <pre className="scroll-thin mt-3 overflow-auto rounded-md bg-surface-2 px-3 py-2 text-xs text-ink-3">
          {message}
        </pre>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-md bg-ink-1 px-3 py-1.5 text-sm text-page"
            onClick={() => window.location.reload()}
          >
            {t('errorPage.reload')}
          </button>
          <Link
            to="/home"
            reloadDocument
            className="rounded-md border border-line px-3 py-1.5 text-sm text-ink-1"
          >
            {t('errorPage.home')}
          </Link>
        </div>
      </section>
    </div>
  );
}
