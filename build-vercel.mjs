import fs from 'node:fs'
import assert from 'node:assert/strict'
import './publishing/build.mjs'

// Pages and Vercel share a static renderer. Only Vercel serves these analytics endpoints.
const insights = fs.readFileSync('index.html', 'utf8').match(/<script defer src="\/_vercel\/[^"]+"><\/script>/g)
assert(insights?.length, 'Missing Vercel analytics tags')
for (const file of fs.readdirSync('dist', { recursive: true })) {
  if (!file.endsWith('index.html')) continue
  const target = 'dist/' + file
  const html = fs.readFileSync(target, 'utf8')
  assert(html.includes('</body>') && !html.includes('src="/_vercel/'), target)
  fs.writeFileSync(target, html.replace('</body>', insights.join('\n') + '\n</body>'))
}
fs.rmSync('dist/_headers', { force: true })
assert(fs.existsSync('dist/blog/index.html'), 'No articles found. Check .vercelignore and publishing/posts.')
