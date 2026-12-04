import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, shareReplay, startWith } from 'rxjs';
import { ApiService } from './api.service';
import { AnnouncementWithTags, mapAnnouncements } from './announcement.model';
import { HttpErrorResponse } from '@angular/common/http';
import { CMS_ITEM_PAGES, CMS_PAGES, CmsPageConfig, cmsHasContent, itemSlug } from './cms-pages';
import { toCmsRow, newestFirst } from './cms-row';
import { SITE_NAV, SITE_PATHS, SiteNavItem } from './site-links';

/**
 * Nav pages that are not CMS_PAGES but still list one CMS module: shown
 * only while that module has records. (Alumni Register / Join is a form and
 * always shown.)
 */
const MODULE_PAGES: Record<string, string> = {
  [SITE_PATHS.academicCalendar]: 'AcademicCalendar',
  [SITE_PATHS.library]: 'Library',
  [SITE_PATHS.announcements]: 'Announcements',
  [SITE_PATHS.mediaGallery]: 'Album'
};

/**
 * Data the site chrome needs on every page, fetched once per app load
 * (each page renders its own header, so caching here avoids a request per
 * navigation):
 * - `nav$`: SITE_NAV plus the CMS-driven third level (CMS_ITEM_PAGES),
 *   minus every page the CMS has no content for yet (and any section left
 *   with no pages); starts as the static nav so the menu never waits on
 *   the API.
 * - `announcements$`: active announcements for the header ticker and Home.
 */
@Injectable({ providedIn: 'root' })
export class SiteNavService {
  private readonly apiService = inject(ApiService);

  /** One request per API path, shared by every page that reads it. */
  private readonly rowsByApi = new Map<string, Observable<any[]>>();

  private readonly thirdLevel$ = combineLatest(
    Object.entries(CMS_ITEM_PAGES).map(([parentPath, api]) =>
      this.rows(api).pipe(
        map(rows => ({ parentPath, children: this.toChildren(parentPath, rows) })),
        catchError(() => of({ parentPath, children: [] as SiteNavItem[] }))
      ))
  ).pipe(map(groups => new Map(groups.map(group => [group.parentPath, group.children]))));

  /** Nav paths with nothing to show yet. */
  private readonly emptyPaths$: Observable<Set<string>> = combineLatest([
    ...Object.entries(CMS_PAGES).map(([path, config]) => this.isEmpty(path, config)),
    ...Object.entries(MODULE_PAGES).map(([path, api]) =>
      this.isEmpty(path, { kind: 'list', api }))
  ]).pipe(map(results => new Set(results.filter((path): path is string => !!path))));

  readonly nav$: Observable<SiteNavItem[]> = combineLatest([this.thirdLevel$, this.emptyPaths$]).pipe(
    map(([childrenByPath, emptyPaths]) =>
      this.withoutEmpty(this.withChildren(SITE_NAV, childrenByPath), emptyPaths)),
    startWith(SITE_NAV),
    shareReplay({ bufferSize: 1, refCount: false })
  );

  readonly announcements$: Observable<AnnouncementWithTags[]> = this.apiService
    .GetRequestRows('Announcements')
    .pipe(
      map(rows => mapAnnouncements(rows, this.apiService.IMAGE_API_URL)),
      catchError(err => {
        console.error('Announcements Error:', err);
        return of([] as AnnouncementWithTags[]);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );

  private rows(api: string): Observable<any[]> {
    let rows = this.rowsByApi.get(api);
    if (!rows) {
      rows = this.apiService.GetRequestRows(api).pipe(shareReplay({ bufferSize: 1, refCount: false }));
      this.rowsByApi.set(api, rows);
    }
    return rows;
  }

  /**
   * The path when the page has no content: no records, or no API for it yet
   * (404). Any other failure (API down, network) keeps the entry, so a
   * hiccup never empties the whole menu.
   */
  private isEmpty(path: string, config: CmsPageConfig): Observable<string | null> {
    return this.rows(config.api).pipe(
      map(rows => cmsHasContent(config, rows) ? null : path),
      catchError((err: unknown) => of(err instanceof HttpErrorResponse && err.status === 404 ? path : null))
    );
  }

  /** Drops empty pages, then sections that are left with no pages. */
  private withoutEmpty(items: SiteNavItem[], emptyPaths: Set<string>): SiteNavItem[] {
    return items.flatMap(item => {
      if (!item.children?.length) {
        return emptyPaths.has(item.path) ? [] : [item];
      }
      const children = this.withoutEmpty(item.children, emptyPaths);
      return children.length ? [{ ...item, children }] : [];
    });
  }

  /** Oldest first, so bodies keep the order they were added in. */
  private toChildren(parentPath: string, rows: any[]): SiteNavItem[] {
    const seen = new Set<string>();
    return rows
      .map(toCmsRow)
      .sort((a, b) => -newestFirst(a, b))
      .map(row => ({ label: row.title, slug: itemSlug(row.title) }))
      .filter(item => item.slug && !seen.has(item.slug) && seen.add(item.slug))
      .map(item => ({ label: item.label, path: `${parentPath}/${item.slug}` }));
  }

  private withChildren(items: SiteNavItem[], childrenByPath: Map<string, SiteNavItem[]>): SiteNavItem[] {
    return items.map(item => {
      const dynamic = childrenByPath.get(item.path);
      if (dynamic?.length) {
        return { ...item, children: dynamic };
      }
      return item.children ? { ...item, children: this.withChildren(item.children, childrenByPath) } : item;
    });
  }
}
