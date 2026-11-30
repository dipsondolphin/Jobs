# SEO and search-engine surfaces

The public site is designed to be crawled as a set of real business tools, not placeholders.

## Metadata contract

Every indexable page returns:

- a unique title and description;
- an absolute canonical URL via `lib/seo.ts` (`pageMetadata`);
- OpenGraph and Twitter card metadata with a 1200x630 image;
- a robots directive (index/follow by default, noindex for private tools such as job comparison);
- optional `hreflang` for locale variants (jobs, country pages).

## Structured data

| Surface | Schema |
| --- | --- |
| Home | WebSite + SearchAction |
| Job search | ItemList |
| Job detail | JobPosting + BreadcrumbList |
| Company directory/detail | ItemList / Organization + BreadcrumbList |
| University directory/detail | ItemList / CollegeOrUniversity + BreadcrumbList |
| Salary tool | Dataset + WebPage + FAQPage + BreadcrumbList |
| Events list/detail | BreadcrumbList / Event with offers and location |
| Journal/blog | CollectionPage / Article |
| Help centre | FAQPage |
| Pricing, students, legal, CMS pages | WebPage |

## Sitemap

`/sitemap.xml` is generated from live data and revalidates hourly:

- jobs (up to 500 most recent);
- companies and their career sites;
- universities, events and CMS journal posts;
- the six country homepages, core tool pages and curated editorial pages;
- salary pages only when the benchmark has at least five verified submissions; sparse programmatic salary pages still render with an `Add a salary` call to action but are marked `noindex` so they cannot create thin-content debt.

`/robots.txt` disallows authenticated dashboards and API routes and points at the sitemap.

## Dynamic social images

`/api/og/default`, `/api/og/company/[slug]`, `/api/og/job/[id]`, `/api/og/university/[slug]`, `/api/og/event/[slug]` and `/api/og/salary/[country]/[title]` render branded PNGs with `sharp` and are cached for one hour.

## Verification

```bash
node scripts/seo.mjs          # metadata/structured-data assertions
node var/seo-check.mjs        # rendered tags per public route (local)
node var/sitemap-check2.mjs   # sitemap URL health (local)
```

## Known limitations

- Salary pages are only included in the sitemap when data clears the privacy threshold; the tool remains usable otherwise.
- Comparisons (`/jobs/compare`) are intentionally `noindex`.
- Social images are generated at request time; a CDN in front of the web app is recommended in production.
