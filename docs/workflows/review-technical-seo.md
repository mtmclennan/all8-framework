# Workflow: technical SEO review

Automated on every build (postbuild): one H1 per page, title, description, canonical, og:image, valid JSON-LD, internal links, redirect targets, sitemap correctness, noindex outside production, duplicate titles.

Manual, before launch and quarterly:
1. Production robots.txt allows crawling and lists the sitemap; preview robots.txt disallows everything.
2. `curl -I` old URLs → one 301 hop to the right page; removed pages → 404/410, not the homepage.
3. Rich Results Test and Schema.org validator on home, one service, one article.
4. Search Console: coverage, sitemap status, Core Web Vitals (field data), manual actions.
5. Mobile spot-check on a mid-range phone over throttled 4G.
6. Lighthouse is a lab diagnostic only; judge performance by field data when it exists.
