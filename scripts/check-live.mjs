// Read-only deployment check. No affiliate redirects, analytics calls or logins.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const production='https://aminoauditor.com';
const origin=process.argv[2]||production;
assert(origin===production||/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin),'Choose production or a local preview');
const local=path=>readFileSync(new URL('../AminoAuditor-Draft-10'+path,import.meta.url),'utf8').replaceAll('\r\n','\n');
const get=async path=>{
  assert(/^\/(?:[a-z0-9_./-]+)?(?:\?v=[a-f0-9]+)?$/i.test(path)&&!path.includes('..')&&!path.startsWith('//'));
  const r=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,200,path+' HTTP '+r.status);
  return (await r.text()).replaceAll('\r\n','\n');
};
const paths=Array.from(local('/sitemap.xml').matchAll(/<loc>https:\/\/aminoauditor\.com(.*?)<\/loc>/g),m=>m[1]);
assert(paths.includes('/calculator/'));
assert.equal((await get('/sitemap.xml')).trim(),local('/sitemap.xml').trim(),'Sitemap differs from this build');
const assets=new Set(),failures=[];
for(const route of [...paths,'/privacy/']){
  try{
    const body=await get(route),expected=local(route+'index.html');
    assert(body.includes('rel="canonical" href="'+production+route+'"'),'Check canonical');
    if(route==='/privacy/') assert(body.includes('noindex'));
    else assert(body.includes('href="/calculator/"'),'Calculator navigation missing');
    if(route==='/')assert(body.includes(JSON.parse(readFileSync(new URL('config.json',import.meta.url))).googleVerification),'Verification changed');
    if(route==='/calculator/')assert(body.includes('lab-mass')&&body.includes('lab-volume'));
    if(['/methodology/','/articles/'].includes(route))assert(body.includes('GTM-W7R888RC'),'Missing container');
    for(const [,file] of expected.matchAll(/(?:src|href)="\/?(assets\/[a-z0-9-]+\.(?:js|css)\?v=[0-9a-f]+)"/g)){
      assert(body.includes(file),'Stale asset reference '+file);
      assets.add('/'+file);
    }
  }catch(e){failures.push(route+' '+e.message)}
}
for(const f of assets)try{assert((await get(f))===local(f.split('?')[0]),'Static file differs from this release')}catch(e){failures.push(f+' '+e.message)}
if(failures.length){console.error(failures.join('\n'));process.exitCode=1}
else console.log('Matched '+paths.length+' sitemap pages, privacy and '+assets.size+' versioned assets at '+origin);
