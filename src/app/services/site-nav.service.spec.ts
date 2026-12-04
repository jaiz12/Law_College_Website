import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { SiteNavService } from './site-nav.service';
import { SiteNavItem, flattenSiteNav } from './site-links';
import { CMS_PAGES, cmsHasContent } from './cms-pages';
import { TEST_API_URL, provideTestConfig, provideTestHttp } from '../testing/test-providers';

describe('SiteNavService nav$', () => {
  let http: HttpTestingController;
  let latest: SiteNavItem[] = [];

  /** Answers every pending request: the given body, or one record by default. */
  function answerAll(bodies: Record<string, { body?: unknown; status?: number }>): void {
    for (const req of http.match(() => true)) {
      const path = decodeURIComponent(req.request.url.replace(`${TEST_API_URL}/`, ''));
      const answer = bodies[path];
      if (answer?.status) {
        req.flush('error', { status: answer.status, statusText: 'Error' });
      } else {
        req.flush((answer?.body ?? [{ id: 1, title: 'Record', description: '<p>Text</p>', count: '10' }]) as any);
      }
    }
  }

  const paths = () => flattenSiteNav(latest).map(item => item.path);

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestConfig(), ...provideTestHttp()] });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(SiteNavService).nav$.subscribe(nav => latest = nav);
  });

  it('starts with the full menu, then hides pages the CMS has no content for', () => {
    expect(paths()).toContain('about/general-overview');

    answerAll({
      'AboutUs/0/General Overview': { body: [] },
      'FeeStructure': { status: 404 },
      'Library': { body: [] }
    });

    expect(paths()).not.toContain('about/general-overview');
    expect(paths()).not.toContain('admissions/fee-structure');
    expect(paths()).not.toContain('student-life/library');
    expect(paths()).toContain('about/vision-mission');
    expect(paths()).toContain('alumni/register-join');
  });

  it('keeps a page when the API fails for another reason than 404', () => {
    answerAll({ 'AboutUs/0/General Overview': { status: 500 } });
    expect(paths()).toContain('about/general-overview');
  });

  it('hides a whole section once none of its pages has content', () => {
    answerAll({
      'ComplianceOrDisclosures/NIRF': { body: [] },
      'ComplianceOrDisclosures/AISHE': { body: [] }
    });
    expect(latest.map(item => item.path)).not.toContain('compliance');
  });
});

describe('cmsHasContent', () => {
  it('needs text, an image or a file for a content page', () => {
    const page = CMS_PAGES['about/general-overview'];
    expect(cmsHasContent(page, [{ id: 1, description: '<p>&nbsp;</p>' }])).toBeFalse();
    expect(cmsHasContent(page, [{ id: 1, description: '<p>Hello</p>' }])).toBeTrue();
  });

  it('only counts the matching Our Program entry for a programme page', () => {
    const llm = CMS_PAGES['academics/llm'];
    expect(cmsHasContent(llm, [{ id: 1, title: '5-Year Integrated BA LLB', description: '<p>x</p>' }])).toBeFalse();
    expect(cmsHasContent(llm, [{ id: 2, title: '2-Year LLM', description: '<p>x</p>' }])).toBeTrue();
  });
});
