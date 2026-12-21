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
const read=f=>fs.readFileSync(f,'utf8')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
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
 const html=marked.parse(match[2],{walkTokens(t){
  assert(!['html','image'].includes(t.type)&&!(t.type==='heading'&&t.depth===1),'Unsupported markup in '+f)
  if(t.type==='link')assert(/^https:\/\//.test(t.href)&&new URL(t.href).protocol==='https:',f)
 }})
 posts.push({...p,html:html+figure,date,minutes:Math.ceil(match[2].trim().split(/\s+/).length/220)})
}
posts.sort((a,b)=>b.date-a.date)
const write=(f,s)=>{const dest=path.join(out,f);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,s)}
fs.rmSync(out,{recursive:true,force:true})
fs.mkdirSync(out)
for(const f of ['fonts','img','stickers.js','robots.txt'])fs.cpSync(path.join(root,f),path.join(out,f),{recursive:true})
for(const f of ['index.html','privacy/index.html','terms/index.html','support/index.html']){
 let html=read(path.join(root,f)).replace(/<script defer src="\/_vercel\/[^"]+"><\/script>/g,'')
 if(f==='index.html'&&posts.length){
  assert(html.includes('<div class="footer-links">'))
  html=html.replace('<div class="footer-links">','$&<a href="blog/">Blog</a>')
 }
 write(f,html)
}
const urls=posts.length&&!preview?[base+'/blog/',...posts.map(p=>p.canonicalUrl)]:[]
write('sitemap.xml',read(path.join(root,'sitemap.xml')).replace('</urlset>',urls.map(u=>'<url><loc>'+u+'</loc></url>\n').join('')+'</urlset>'))
write('404.html','<!doctype html><html lang="en"><title>Page not found</title><h1>Page not found</h1><a href="/">Return to Pause</a></html>')
write('_headers','/fonts/*\n  Cache-Control: public, max-age=604800\n/img/*\n  Cache-Control: public, max-age=86400\n')
if(preview){
 write('robots.txt','User-agent: *\nDisallow: /\n')
 write('_headers','/*\n  X-Robots-Tag: noindex, nofollow\n')
}
function page(title,desc,url,content,post){
 const schema=post&&!preview?'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@type':'BlogPosting',headline:title,description:desc,datePublished:post.publishedAt,...(post.coverImage?{image:base+post.coverImage}:{}),author:{'@type':post.author==='Pause'?'Organization':'Person',name:post.author},mainEntityOfPage:url}).replaceAll('<','\\u003c')+'</script>':''
 return `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Pause</title><meta name="description" content="${esc(desc)}">
${preview?'<meta name="robots" content="noindex,nofollow">':'<link rel="canonical" href="'+url+'">'}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="${post?'article':'website'}"><meta property="og:image" content="${base}/img/icon.png">
<link rel="stylesheet" href="/blog/style.css">${schema}</head><body>
<nav><a href="/"><img width="36" height="36" src="/img/icon.png" alt="">Pause</a>${preview?'<small>Private draft</small>':''}<a href="/blog/">Blog</a></nav>
<main>${content}</main><footer><a href="/">Pause</a><a href="/privacy/">Privacy</a><a href="/support/">Support</a></footer></body></html>`
}
if(posts.length){
 write('blog/style.css',read(path.join(root,'publishing/style.css')))
 const list=posts.map((p,i)=>`<a class="entry" href="/blog/${p.slug}/"><div><small>${esc(p.category)} · ${p.minutes} min read</small><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p></div><img alt="" src="/img/${['phone','hourglass','air','tea','moon'][i%5]}.png"></a>`).join('')
 write('blog/index.html',page('The Pause blog','Practical ideas for spending less time on your phone, from iPhone settings to everyday habits.',base+'/blog/','<h1>The Pause blog</h1>'+list))
 for(const p of posts){
 const related=posts.filter(x=>p.relatedPosts?.includes(x.slug))
 const more=related.length?'<aside><h2>More from Pause</h2>'+related.map(x=>'<p><a href="/blog/'+x.slug+'/">'+esc(x.title)+'</a></p>').join('')+'</aside>':''
 write('blog/'+p.slug+'/index.html',page(p.title,p.description,p.canonicalUrl,`<article><small>${esc(p.category)} · ${p.minutes} min read</small><h1>${esc(p.title)}</h1>${preview?'':'<p>'+esc(p.author)+' · '+new Date(p.date).toISOString().slice(0,10)+'</p>'}${p.html}</article>${more}`,p))
 }
}
console.log(out,posts.length,'articles')
