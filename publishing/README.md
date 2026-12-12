# Pause static publishing

Node 22+. From the repository root install with `npm ci --prefix publishing --ignore-scripts --no-audit --no-fund`. Build with `node publishing/build.mjs`. Only dist is public. Preview privately with `node publishing/build.mjs --preview /absolute/path/to/drafts` and serve local-preview on loopback only. Never deploy the preview folder.

After author approval copy only release-ready Markdown to publishing/posts/<slug>.md. Use YAML title, description, slug, locale en-US, category, canonicalUrl https://www.pauseadhd.app/blog/<slug>/, author (person), status published, reviewStatus approved and publishedAt (quoted ISO timestamp with timezone). Optional relatedPosts is a list of slugs. Keep confidential and embargoed text outside Git. Future dates need a fresh build when due. Batch articles in a single commit. Revert the release commit to roll back.

Cloudflare Pages Free, framework None, project root repository root, output dist. Build command

    npm ci --prefix publishing --ignore-scripts --no-audit --no-fund && node publishing/build.mjs

    Use a staging branch until the existing domain and analytics migration are approved. Vercel remains on the original static files. Do not point DNS at staging.
    
