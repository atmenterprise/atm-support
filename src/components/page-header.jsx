import { Fragment, useEffect } from 'react';
import { Link } from '@/lib/router';

// crumbs: [{ label, to? }]. The last crumb is the current page.
export function PageHeader({ crumbs = [], title, description, actions, documentTitle }) {
  useEffect(() => {
    document.title = `${documentTitle ?? title} | Apps That Matter Support`;
  }, [documentTitle, title]);

  return (
    <div className="flex flex-col gap-4 py-10 sm:flex-row sm:items-end sm:justify-between sm:py-14">
      <div className="min-w-0">
        {crumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-3 text-sm text-muted-foreground">
            {crumbs.map((crumb, index) => (
              <Fragment key={crumb.label}>
                {index > 0 && <span className="mx-1.5 text-border" aria-hidden="true">/</span>}
                {crumb.to
                  ? <Link to={crumb.to} className="hover:text-foreground">{crumb.label}</Link>
                  : <span className="text-foreground" aria-current="page">{crumb.label}</span>}
              </Fragment>
            ))}
          </nav>
        )}
        <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}
