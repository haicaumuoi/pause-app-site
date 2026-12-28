import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {load,JSON_SCHEMA} from 'js-yaml'
import {marked} from 'marked'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../',import.meta.url))
const preview=process.argv[2]==='--preview'
assert(preview ? process.argv.length===4 : process.argv.length===2,'Usage: node publishing/build.mjs [--preview /path/to/drafts]')
const source=preview?path.resolve(process.argv[3]):path.join(root,'publishing/posts')
const out=path.join(root,preview?'local-preview':'dist')
const base='https://www.pauseadhd.app'
const appStoreUrl='https://apps.apple.com/us/app/pause-adhd-screen-time/id6829446555'
const read=f=>fs.readFileSync(f,'utf8')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const plainMd=s=>s.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_`~]/g,'').replace(/\s+/g,' ').trim()

function extractFaqs(mdBody){
 const sec=mdBody.match(/^##\s+(?:Common questions|Frequently asked questions|FAQ)\s*$/im)
 if(!sec)return []
 const after=mdBody.slice(sec.index+sec[0].length)
 const nextH2=after.search(/^##\s+/m)
 const block=nextH2===-1?after:after.slice(0,nextH2)
 const faqs=[]
 const parts=block.split(/^###\s+(.+)$/m)
 for(let i=1;i<parts.length;i+=2){
  const q=plainMd(parts[i])
  const a=plainMd((parts[i+1]||'').split(/\r?\n\r?\n/).filter(p=>p.trim()&&!p.trim().startsWith('|')).join(' '))
  if(q.endsWith('?')&&a.length>=20)faqs.push({q,a})
 }
 return faqs
}

const posts=[]
const now=Date.now()
if(!preview)fs.mkdirSync(source,{recursive:true})
for(const f of fs.readdirSync(source).sort().filter(f=>f.endsWith('.md'))){
 const match=read(path.join(source,f)).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/)
 assert(match,'Missing front matter in '+f)
 const p=load(match[1],{schema:JSON_SCHEMA})
 const date=Date.parse(p.publishedAt)
 if(!preview){
  assert(p.status==='published' && p.reviewStatus==='approved' && typeof p.author==='string' && p.author.trim() && Number.isFinite(date),'Only approved, dated and attributed articles belong in posts: '+f)
  if(date>now)continue
 }
 assert(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug)&&f===p.slug+'.md',f)
 assert(p.canonicalUrl===base+'/blog/'+p.slug+'/' && p.locale==='en-US',f)
 for(const k of ['title','description','category'])assert(typeof p[k]==='string'&&p[k].trim(),k+' in '+f)
 assert(!posts.some(x=>x.title===p.title||x.description===p.description),f)
 let figure=''
 if(p.coverImage){
  assert(['/img/product-choose-apps.png','/img/product-sigh-break.png'].includes(p.coverImage),f)
  assert(typeof p.coverImageAlt==='string' && p.coverImageAlt.trim(),f)
  assert(fs.existsSync(path.join(root,p.coverImage)),f)
  figure=`<figure><img src="${p.coverImage}" alt="${esc(p.coverImageAlt)}" width="393" height="852" loading="lazy"></figure>`
 }
 const rawBody=match[2]
 const html=marked.parse(rawBody,{walkTokens(t){
  assert(!['html','image'].includes(t.type)&&!(t.type==='heading'&&t.depth===1),'Unsupported markup in '+f)
  if(t.type==='link')assert(/^https:\/\//.test(t.href)&&new URL(t.href).protocol==='https:',f)
 }})
 const pubIso=new Date(date).toISOString().slice(0,10)
 const modDate=p.updatedAt&&Number.isFinite(Date.parse(p.updatedAt))?Date.parse(p.updatedAt):date
 const modIso=new Date(modDate).toISOString().slice(0,10)
 const faqs=extractFaqs(rawBody)
 posts.push({...p,noindex:Boolean(p.noindex),html:html+figure,date,modDate,pubIso,modIso,faqs,minutes:Math.ceil(rawBody.trim().split(/\s+/).length/220)})
}
posts.sort((a,b)=>b.modDate-a.modDate||b.date-a.date)
const indexedPosts=posts.filter(p=>!p.noindex)

const write=(f,s)=>{const dest=path.join(out,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,s)}
fs.rmSync(out,{recursive:true,force:true})
fs.mkdirSync(out)
for(const f of ['fonts','img','pins','stickers.js','robots.txt'])if(fs.existsSync(path.join(root,f)))fs.cpSync(path.join(root,f),path.join(out,f),{recursive:true})
for(const f of ['index.html','privacy/index.html','terms/index.html','support/index.html']){
 let html=read(path.join(root,f)).replace(/<script defer src="\/_vercel\/[^"]+"><\/script>/g,'')
 if(f==='index.html'&&indexedPosts.length&&!html.includes('href="blog/"')){
  assert(html.includes('<div class="footer-links">'))
  html=html.replace('<div class="footer-links">','$&<a href="blog/">Blog</a>')
 }
 write(f,html)
}

const latestBlogMod=indexedPosts.reduce((m,p)=>p.modIso>m?p.modIso:m,'2026-12-28')
const blogUrls=indexedPosts.length&&!preview?[
 `<url><loc>${base}/blog/</loc><lastmod>${latestBlogMod}</lastmod></url>`,
 ...indexedPosts.map(p=>`<url><loc>${p.canonicalUrl}</loc><lastmod>${p.modIso}</lastmod></url>`)
]:[]
const rootSitemap=read(path.join(root,'sitemap.xml')).replace(
 /<url><loc>([^<]+)<\/loc><\/url>/g,
 (_,u)=>`<url><loc>${u}</loc><lastmod>${u===base+'/'?latestBlogMod:'2026-11-29'}</lastmod></url>`
)
write('sitemap.xml',rootSitemap.replace('</urlset>',blogUrls.map(u=>u+'\n').join('')+'</urlset>'))
write('404.html','<!doctype html><html lang="en"><title>Page not found</title><h1>Page not found</h1><a href="/">Return to Pause</a></html>')
write('_headers','/fonts/*\n  Cache-Control: public, max-age=604800\n/img/*\n  Cache-Control: public, max-age=86400\n')
if(preview){
 write('robots.txt','User-agent: *\nDisallow: /\n')
 write('_headers','/*\n  X-Robots-Tag: noindex, nofollow\n')
}

const jsonLd=obj=>'<script type="application/ld+json">'+JSON.stringify(obj).replaceAll('<','\\u003c')+'</script>'

function buildSchemas(title,desc,url,post){
 if(preview)return ''
 const blocks=[]
 blocks.push(jsonLd({
  '@context':'https://schema.org',
  '@type':'BreadcrumbList',
  itemListElement:post?[
   {'@type':'ListItem',position:1,name:'Pause',item:base+'/'},
   {'@type':'ListItem',position:2,name:'Guides',item:base+'/blog/'},
   {'@type':'ListItem',position:3,name:title,item:url}
  ]:[
   {'@type':'ListItem',position:1,name:'Pause',item:base+'/'},
   {'@type':'ListItem',position:2,name:'Guides',item:base+'/blog/'}
  ]
 }))
 if(post){
  blocks.push(jsonLd({
   '@context':'https://schema.org',
   '@type':'BlogPosting',
   headline:title,
   description:desc,
   datePublished:post.publishedAt,
   dateModified:post.updatedAt||post.publishedAt,
   image:base+(post.coverImage||'/img/product-choose-apps.png'),
   author:{'@type':post.author==='Pause'?'Organization':'Person',name:post.author,url:base+'/'},
   publisher:{'@type':'Organization',name:'Pause',url:base+'/',logo:{'@type':'ImageObject',url:base+'/img/icon.png'}},
   mainEntityOfPage:url
  }))
  if(post.faqs?.length>=2){
   blocks.push(jsonLd({
    '@context':'https://schema.org',
    '@type':'FAQPage',
    mainEntity:post.faqs.map(f=>({'@type':'Question',name:f.q,acceptedAnswer:{'@type':'Answer',text:f.a}}))
   }))
  }
 }
 return blocks.join('')
}

function page(title,desc,url,content,post){
 const robotsMeta=preview?'<meta name="robots" content="noindex,nofollow">'
  :post?.noindex?`<meta name="robots" content="noindex,follow"><link rel="canonical" href="${url}">`
  :`<link rel="canonical" href="${url}">`
 const ogImg=base+(post?.coverImage||'/img/product-choose-apps.png')
 const schemas=buildSchemas(title,desc,url,post)
 return `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Pause</title><meta name="description" content="${esc(desc)}">
${robotsMeta}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="${post?'article':'website'}"><meta property="og:image" content="${ogImg}">
<meta name="twitter:card" content="summary_large_image"><meta name="apple-itunes-app" content="app-id=6829446555">
<link rel="icon" href="/img/icon.png"><link rel="stylesheet" href="/blog/style.css">${schemas}</head><body>
<nav><a href="/"><img width="36" height="36" src="/img/icon.png" alt="">Pause</a>${preview?'<small>Private draft</small>':''}<a href="/blog/">Guides</a><a class="nav-cta" href="${appStoreUrl}">Get the app</a></nav>
<main>${content}</main><footer><a href="/">Pause</a><a href="/blog/">Guides</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/support/">Support</a></footer>
<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)};document.addEventListener('click',e=>{const a=e.target.closest('a[href*="apps.apple.com"]');if(a)window.va('event',{name:'App Store click',detail:location.pathname})});</script></body></html>`
}

const FEATURED_SLUGS=[
 'adhd-app-blockers',
 'screen-time-app-women-adhd',
 'pause-vs-one-sec',
 'pause-vs-opal',
 'stop-doomscrolling-adhd',
 'phone-checking'
]

function appCta(post){
 const secondary=post.slug==='adhd-app-blockers'
  ?'<a class="cta-link" href="/blog/pause-vs-one-sec/">Compare Pause vs one sec</a>'
  :'<a class="cta-link" href="/blog/adhd-app-blockers/">Compare 7 ADHD app blockers</a>'
 return `<section class="app-cta" aria-label="Try Pause on iPhone">
  <div class="app-cta-head"><img width="48" height="48" src="/img/icon.png" alt=""><div><strong>Put a gentle pause before the scroll</strong><span>Free for iPhone &amp; Apple Watch · built for women with ADHD</span></div></div>
  <p>Pause asks for one slow breath, a short walk or a focus timer before distracting apps open — then gives you 15 minutes and leaves you alone. Streak freezes keep one messy day from wiping out a good week.</p>
  <div class="app-cta-actions"><a class="cta-btn" href="${appStoreUrl}">Get Pause free on the App Store</a>${secondary}</div>
 </section>`
}

if(posts.length){
 write('blog/style.css',read(path.join(root,'publishing/style.css')))
 const featured=FEATURED_SLUGS.map(s=>indexedPosts.find(p=>p.slug===s)).filter(Boolean)
 const rest=indexedPosts.filter(p=>!featured.includes(p))
 const renderCard=(p,i)=>`<a class="entry" href="/blog/${p.slug}/"><div><small>${esc(p.category)} · ${p.minutes} min read</small><h3>${esc(p.title)}</h3><p>${esc(p.description)}</p></div><img alt="" src="/img/${['phone','hourglass','air','tea','moon'][i%5]}.png" loading="lazy"></a>`
 const hubIntro='<p class="hub-lead">Honest comparisons, behavioral research and gentle iPhone setups for women with ADHD who lose hours to automatic phone checking.</p>'
 const featBlock=featured.length?`<section class="hub-featured"><h2>Start here: ADHD app blockers &amp; core guides</h2>${featured.map(renderCard).join('')}</section>`:''
 const restBlock=rest.length?`<section class="hub-all"><h2>iPhone screen time setups &amp; research reviews</h2>${rest.map((p,i)=>renderCard(p,i+featured.length)).join('')}</section>`:''
 write('blog/index.html',page(
  'ADHD Screen Time & App Blocker Guides',
  'Compare gentle and strict iPhone app blockers for ADHD, read what screen-time studies actually measured, and set up low-friction phone boundaries.',
  base+'/blog/',
  '<h1>ADHD Screen Time &amp; Focus Guides</h1>'+hubIntro+featBlock+restBlock
 ))
 const fallbackPillars=FEATURED_SLUGS.map(s=>indexedPosts.find(p=>p.slug===s)).filter(Boolean)
 for(const p of posts){
  const explicit=(p.relatedPosts||[]).map(s=>indexedPosts.find(x=>x.slug===s)).filter(x=>x&&x.slug!==p.slug)
  const related=[...explicit]
  for(const cand of fallbackPillars){
   if(related.length>=4)break
   if(cand.slug!==p.slug&&!related.some(x=>x.slug===cand.slug))related.push(cand)
  }
  const more=related.length?'<aside class="related"><h2>More from Pause</h2><ul>'+related.map(x=>`<li><a href="/blog/${x.slug}/">${esc(x.title)}</a><span>${esc(x.category)} · ${x.minutes} min read</span></li>`).join('')+'</ul></aside>':''
  const dateLine=p.modIso!==p.pubIso?`Updated ${p.modIso} · Published ${p.pubIso}`:p.pubIso
  const crumb=`<p class="crumb"><a href="/">Pause</a> <span>/</span> <a href="/blog/">Guides</a></p>`
  write('blog/'+p.slug+'/index.html',page(
   p.title,
   p.description,
   p.canonicalUrl,
   `<article>${crumb}<small>${esc(p.category)} · ${p.minutes} min read</small><h1>${esc(p.title)}</h1>${preview?'':`<p class="byline">By ${esc(p.author)} · ${dateLine}</p>`}${p.html}${appCta(p)}</article>${more}`,
   p
  ))
 }
}
console.log(out,indexedPosts.length,'indexed /',posts.length,'total articles')
