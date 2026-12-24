import {snapshot as couponVendors} from './catalog-data.js';
import {deskPanels,deskCSS,deskClient} from './desk.js';
import {manager,saveDraft} from './vendor-manager.js';
import {finance} from './ledger.js';
// Exact domains, canonical catalog slugs and display names. This list does not publish offers.
const partners = [
  ['arcticlabsupply.com', 'arctic-lab-supply', 'Arctic Lab Supply'],
  ['arizenbiolabs.com', 'arizen-bio-labs', 'Arizen Bio Labs'],
  ['benchgradepeptides.com', 'bench-grade-peptides', 'Bench Grade Peptides'],
  ['biolinxlabs.com', 'biolinx-labs', 'BioLinx Labs'],
  ['gigacompounds.com', 'giga-compounds', 'Giga Compounds'],
  ['ignitepeptides.com', 'ignite-peptides', 'Ignite Peptides'],
  ['nexalabs.shop', 'nexa-labs', 'Nexa Labs'],
  ['nurapeptide.com', 'nura-peptide', 'Nura Peptide'],
  ['oneaminos.com', 'one-aminos', 'One Aminos'],
  ['originlabsresearch.com', 'origin-research', 'Origin Research'],
  ['ouralus.com', 'ouralus', 'Ouralus'],
  ['peepsandpeps.com', 'peeps-and-peps', 'Peeps & Peps'],
  ['peptide.express', 'peptide-express', 'Peptide Express'],
  ['peptriva.com', 'peptriva', 'Peptriva'],
  ['validatedpeptides.com', 'validated-peptides', 'Validated Peptides'],
  ['veratisbio.com', 'veratis-bio', 'Veratis Bio'],
  ['vnglabs.com', 'vng-labs', 'VNG Labs'],
  ['voidresearch.shop', 'void-research', 'Void Research'],
  ['zovalabs.co', 'zova-labs', 'Zova Labs']
];
const methods = ['Zelle', 'Bank', 'Venmo', 'Cash App', 'Crypto', 'Store Credit'];
const normalize = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const partnerKeys = new Map();
const hosts = new Map();
for (const [host, slug, name] of partners) {
  hosts.set(host, slug);
  hosts.set('www.' + host, slug);
  for (const key of [host, 'www.' + host, slug, name]) partnerKeys.set(normalize(key), slug);
}
const privateHeaders = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY'
};
const reply = (body, status = 200, extra = {}) =>
  new Response(body, { status, headers: { ...privateHeaders, ...extra } });
const json = (body, status = 200) =>
  reply(JSON.stringify(body), status, { 'Content-Type': 'application/json; charset=utf-8' });
const wrongMethod = allow => reply('Method not allowed', 405, { Allow: allow });
class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const trim = (s, n) => (s || '').trim().slice(0, n);
function referrer(request) {
  try {
    const url = new URL(request.headers.get('Referer'));
    if (['http:', 'https:'].includes(url.protocol)) return trim(url.origin, 255);
  } catch { /* noreferrer links usually omit the header. */ }
  return '';
}

function optedIn(request) {
  return request.headers.get('Sec-GPC') !== '1' &&
    /(?:^|;\s*)aa_measure=on(?:;|$)/.test(request.headers.get('Cookie') || '');
}
function campaignLabel(value) {
  return /^[a-z0-9][a-z0-9_-]{0,47}$/i.test(value || '') ? value.toLowerCase() : '';
}
// Only a partner-confirmed parameter may receive a new reference. Never replace referral codes.
function subIdParam(env, vendor, target) {
  let key;
  try {
    const mapping=typeof env.PARTNER_SUBIDS==='string' ? JSON.parse(env.PARTNER_SUBIDS) : env.PARTNER_SUBIDS;
    key=mapping?.[vendor];
  } catch { return ''; }
  if (typeof key!=='string' || !/^(?:sub_?id[1-5]?|click_?id|aff_sub[1-5]?|sid)$/i.test(key)) return '';
  return [...target.searchParams.keys()].some(k=>k.toLowerCase()===key.toLowerCase()) ? '' : key;
}
const eventNames = new Set(['page_view','article_read','catalog_search','dossier_open','manifest_add','code_copy']);
// Voluntary, aggregate store feedback. Never used to verify an offer or book a sale.
async function couponFeedback(request,env) {
  if(request.method!=='POST')return wrongMethod('POST');
  if(request.headers.get('Origin')!==new URL(request.url).origin)return reply(null,403);
  if(request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return reply(null,415);
  const key='feedback:'+(request.headers.get('CF-Connecting-IP')||'local');
  if(env.ACTION_LIMIT&&!(await env.ACTION_LIMIT.limit({key})).success)return reply(null,429);
  let body;
  try{body=JSON.parse(await readBody(request,200))}
  catch(err){if(err instanceof InputError)throw err;return reply(null,400)}
  if(!body||typeof body!=='object'||Object.keys(body).sort().join(',')!=='code,result,store'||
     !['worked','failed'].includes(body.result)||
     !couponVendors.some(v=>v.status==='live'&&v.slug===body.store&&v.code===body.code))return reply(null,400);
  await env.DB.prepare(`INSERT INTO coupon_feedback(day,vendor,code,result) VALUES (?,?,?,?)
    ON CONFLICT(day,vendor,code,result) DO UPDATE SET total=total+1`)
    .bind(new Date().toISOString().slice(0,10),body.store,body.code,body.result).run();
  return reply(null,204);
}

async function activity(request,env,ctx) {
  if(request.method!=='POST')return wrongMethod('POST');
  if(request.headers.get('Origin')!==new URL(request.url).origin || !optedIn(request)) return reply(null,403);
  const action=await readBody(request,40);
  if(!eventNames.has(action))return reply(null,400);
  if (env.ACTION_LIMIT && !(await env.ACTION_LIMIT.limit({key:request.headers.get('CF-Connecting-IP')||'unknown'})).success)
    return reply(null,429);
  const day=new Date().toISOString().slice(0,10);
  ctx.waitUntil(env.DB.prepare(`INSERT INTO daily_actions(day,action) VALUES (?,?)
    ON CONFLICT(day,action) DO UPDATE SET total=total+1`).bind(day,action).run()
    .catch(()=>console.error({event:'activity_write_failed'})));
  return reply(null,204);
}

// The marker is the same date for every opted-in browser. No individual identifier.
function classifyClick(request, now) {
  const h=request.headers;
  if (/prefetch|prerender|preview/i.test([h.get('Purpose'),h.get('Sec-Purpose'),h.get('X-Purpose')].join(' ')) ||
      /bot\b|bot[-\/_]|spider|crawler|facebookexternalhit|meta-external|whatsapp|slack-imgproxy|linkpreview|headlesschrome|skypeuripreview|googleother|google-inspectiontool/i.test(h.get('User-Agent')||''))
    return {kind:'automated'};
  if (!optedIn(request)) return {kind:'unmeasured'};
  const day=now.slice(0,10);
  if ((h.get('Cookie')||'').split(';').some(pair=>pair.trim()==='aa_counted='+day))
    return {kind:'repeat_today'};
  const expiry=new Date(Date.parse(day)+86400000).toUTCString();
  return {kind:'first_today',marker:'aa_counted='+day+'; Expires='+expiry+'; Path=/go; Secure; SameSite=Lax'};
}
const placements=new Set(['cards','compare','dossier','manifest','partner']);
function redirect(request, env, ctx, query) {
  if (request.method !== 'GET') return wrongMethod('GET');
  const raw = query.get('u');
  const invalid = () => reply('Invalid vendor or destination', 400);
  if (!raw || raw.length > 4096 || query.getAll('u').length !== 1 ||
      !/^https:\/\/[^/\\?#\s]+/i.test(raw) || /[\\\u0000-\u001f\u007f]/.test(raw)) return invalid();
  let target;
  try { target = new URL(raw); } catch { return invalid(); }
  const vendor = hosts.get(target.hostname);
  if (!vendor || target.protocol !== 'https:' || target.port || target.username || target.password ||
      partnerKeys.get(normalize(query.get('v'))) !== vendor || query.getAll('v').length !== 1) return invalid();
  const device = /Mobile|Android|iPhone|iPad|iPod|IEMobile|Silk|Tablet/i.test(request.headers.get('User-Agent')) ||
    request.headers.get('Sec-CH-UA-Mobile') === '?1' ? 'mobile' : 'desktop';
  const now=new Date().toISOString();
  const {kind,marker}=classifyClick(request,now);
  const consent=kind==='first_today'||kind==='repeat_today';
  const placement=consent && placements.has(query.get('via')) ? query.get('via') : '';
  const param=consent && subIdParam(env,vendor,target);
  const ref=param ? crypto.randomUUID() : '';
  const params = [
    now, vendor,
    consent ? trim(query.get('p'),120) : '', consent ? trim(query.get('s'),60) : '',
    target.origin+(consent?target.pathname:''), consent ? referrer(request) : '',
    ...['utm_source','utm_medium','utm_campaign'].map(k => consent ? campaignLabel(query.get(k)) : ''),
    consent ? trim(request.cf?.country,2) : '', device
  ];
  if(ref)target.searchParams.set(param,ref);
  ctx.waitUntil(Promise.resolve().then(() => {
    const save=env.DB.prepare(`INSERT INTO clicks (created_at,vendor,peptide,size,target_url,referrer,utm_source,
      utm_medium,utm_campaign,country,device_type) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(...params);
    // Each child uses the click ID as its INTEGER PRIMARY KEY (rowid). A batch is atomic.
    const records=[save,env.DB.prepare(
      'INSERT INTO click_quality(click_id,kind,placement) VALUES (last_insert_rowid(),?,?)').bind(kind,placement)];
    if(ref)records.push(env.DB.prepare(
      'INSERT INTO click_refs(click_id,ref) VALUES (last_insert_rowid(),?)').bind(ref));
    return env.DB.batch(records).catch(error=>{
      if (!/no such table: (?:main\.)?click_quality\b/i.test(error.message)) throw error;
      // D1 rolls back the batch. Preserve the raw event during a schema rollout.
      console.error({ event:'click_schema_outdated' });
      return save.run();
    });
  }).catch(() => console.error({ event: 'click_write_failed', vendor })));
  return reply(null, 302, { Location: target.href, 'Referrer-Policy': 'no-referrer',
    ...(marker ? {'Set-Cookie':marker} : {}) });
}

const bytes = new TextEncoder();
const cookieName = '__Host-aa_session';
const lifetime = 8 * 3600;
const seconds = () => Math.floor(Date.now() / 1000);
async function tokenMatches(input, secret) {
  if (!input || input.length > 1024) return false;
  const hash = s => crypto.subtle.digest('SHA-256', bytes.encode(s));
  const [a, b] = await Promise.all([hash(input), hash(secret)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
function sessionKey(token) {
  return crypto.subtle.importKey('raw', bytes.encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify']);
}
const sessionData = (origin, payload) => bytes.encode('aa-admin-v1|' + origin + '|' + payload);
async function issueSession(origin, secret) {
  const payload = (seconds() + lifetime) + '.' + crypto.randomUUID();
  const mac = await crypto.subtle.sign('HMAC', await sessionKey(secret), sessionData(origin, payload));
  return payload + '.' + btoa(String.fromCharCode(...new Uint8Array(mac)));
}
async function validSession(request, origin, secret) {
  const item = (request.headers.get('Cookie') || '').split(';').map(s => s.trim())
    .find(s => s.startsWith(cookieName + '='));
  if (!item) return false;
  const value = item.slice(cookieName.length + 1);
  if (!/^\d{10}\.[0-9a-f-]{36}\.[A-Za-z0-9+/]{43}=$/.test(value)) return false;
  const [expiry, nonce, signature] = value.split('.');
  if (+expiry <= seconds() || +expiry > seconds() + lifetime) return false;
  return crypto.subtle.verify('HMAC', await sessionKey(secret),
    Uint8Array.from(atob(signature), c => c.charCodeAt(0)), sessionData(origin, expiry + '.' + nonce));
}
function setSession(value) {
  return reply(null, 303, {
    Location: '/admin',
    'Set-Cookie': `${cookieName}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${value ? lifetime : 0}`
  });
}
async function readBody(request, limit) {
  if (!request.body) throw new InputError('A body is required.');
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, body = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return body + decoder.decode();
      if ((size += value.byteLength) > limit) {
        await reader.cancel();
        throw new InputError('Upload too large. Split the file into smaller batches.', 413);
      }
      body += decoder.decode(value, { stream: true });
    }
  } catch (err) {
    if (err instanceof InputError) throw err;
    throw new InputError('Use UTF-8 text.');
  }
}

function field(value, name, max, required = false) {
  if (value != null && !['string', 'number'].includes(typeof value)) throw new InputError('Invalid ' + name);
  const v = String(value ?? '').trim();
  if (required && !v) throw new InputError('Missing ' + name);
  if (v.length > max || v.includes('\0')) throw new InputError('Invalid or long ' + name);
  return v;
}
function vendorKey(value) {
  const key = partnerKeys.get(normalize(field(value, 'vendor', 100, true)));
  if (!key) throw new InputError('Unknown vendor. Use a partner name or slug.');
  return key;
}
function usd(value, name, positive = false) {
  const raw = field(value, name, 32, true).replace(/^(?:USD\s*|\$\s*)/i, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) throw new InputError('Invalid USD ' + name);
  const amount = Number(raw.replaceAll(',', ''));
  if (amount > 999999999.99 || (positive && !amount)) throw new InputError('Invalid ' + name);
  return amount;
}
function timestamp(value) {
  let s = field(value, 'date', 48);
  if (!s) return new Date().toISOString();
  s = s.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/, (_, m, d, y) => y + '-' + m.padStart(2,'0') + '-' + d.padStart(2,'0'));
  const match = /^(\d{4}-\d\d-\d\d)(?:[T ]([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?(Z|[+-]\d\d:\d\d)?)?$/.exec(s);
  const date = new Date(s.replace(' ', 'T') + (match?.[2] && !match[3] ? 'Z' : ''));
  if (!match || !Number.isFinite(date.getTime()) ||
      new Date(match[1]).toISOString().slice(0,10) !== match[1]) throw new InputError('Use a valid ISO date or MM/DD/YYYY.');
  if (date.getTime() > Date.now()) throw new InputError('Date cannot be in the future.');
  return date.toISOString();
}
const statuses = new Map([
  ['pending','pending'], ['unpaid','pending'], ['approved','approved'], ['confirmed','approved'], ['paid','paid']
]);
function saleStatement(db, data, source) {
  const ref=field(data.click_ref,'click reference',64).toLowerCase();
  if (ref && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(ref))
    throw new InputError('Use an AminoAuditor click reference or leave it unmapped.');
  const status = statuses.get((field(data.status,'status',24) || 'pending').toLowerCase());
  if (!status) throw new InputError('Unknown status. Import pending, approved or paid orders only.');
  const sale=db.prepare(`INSERT INTO conversions
    (created_at,vendor,peptide,order_ref,order_total_usd,commission_usd,status,source,notes)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(vendor,order_ref) DO NOTHING`)
    .bind(timestamp(data.created_at), vendorKey(data.vendor), field(data.peptide,'peptide',120),
      field(data.order_ref,'order reference',180,true), usd(data.order_total_usd,'order total'),
      usd(data.commission_usd,'commission'), status, source, field(data.notes,'notes',1500));
  if (!ref) return [sale];
  // Skip the reference too on duplicate sale imports. Match the vendor again at reporting time.
  return [sale,db.prepare(`INSERT INTO sale_refs (vendor,order_ref,ref)
    SELECT ?,?,? WHERE changes()=1`).bind(vendorKey(data.vendor),field(data.order_ref,'order reference',180,true),ref)];

}
function payoutStatement(db, data) {
  const method = methods.find(m => normalize(m) === normalize(data.method));
  if (!method) throw new InputError('Choose a payout method.');
  return db.prepare(`INSERT INTO payouts (created_at,vendor,amount_usd,method,reference,notes)
      VALUES (?,?,?,?,?,?) ON CONFLICT(vendor,reference) DO NOTHING`)
    .bind(timestamp(data.created_at), vendorKey(data.vendor), usd(data.amount_usd,'amount',true),
      method, field(data.reference,'payout reference',180) || null, field(data.notes,'notes',1500));
}

// CSV imports are validated in full before the atomic D1 batch.
const columns = {
  vendor: ['vendor','vendorname','store','merchant','merchantname','brand','program'],
  peptide: ['peptide','product','productname','item','itemname','sku'],
  click_ref: ['clickref','aaclickref','aaid','subid','affsub'],
  order_ref: ['orderref','orderid','ordernumber','order','reference','transactionid','conversionid','referralid'],
  order_total_usd: ['ordertotalusd','ordertotal','orderamount','grosssales','ordersubtotal','saleamount','orderprice','revenue','total'],
  commission_usd: ['commissionusd','commission','commissionamount','affiliatecommission','earnings','referralamount','payoutamount'],
  status: ['status','paymentstatus','commissionstatus','referralstatus','conversionstatus'],
  created_at: ['createdat','created','date','orderdate','conversiondate','referraldate','transactiondate','datetime'],
  notes: ['notes','note','description','comments']
};
function parseCSV(csv) {
  if (typeof csv !== 'string') throw new InputError('Choose a CSV file.');
  csv = csv.replace(/^\uFEFF/, '');
  const header = csv.split(/\r?\n/, 1)[0];
  const separator = [',',';','\t'].sort((a,b) => header.split(b).length - header.split(a).length)[0];
  const rows = [];
  let row = [], cell = '', quoted = false, closed = false;
  for (let i = 0; i <= csv.length; i++) {
    const c = i === csv.length ? '\n' : csv[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (csv[i+1] === '"') { cell += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === separator || c === '\n' || c === '\r') {
      row.push(cell.trim());
      if (row.length > 100) throw new InputError('Use 100 columns or fewer.');
      cell = ''; closed = false;
      if (c !== separator) {
        if (row.some(Boolean)) rows.push(row);
        if (rows.length > 501) throw new InputError('Split the file into batches of 500 orders or fewer.');
        row = [];
        if (c === '\r' && csv[i+1] === '\n') i++;
      }
    } else if (closed && /[ \t]/.test(c)) continue;
    else if (!closed && c === '"' && !cell) quoted = true;
    else if (closed || c === '"') throw new InputError('Invalid quotes near row ' + (rows.length+1));
    else cell += c;
  }
  if (quoted || rows.length < 2) throw new InputError('Expected a header and at least one complete order.');
  const headers = rows.shift();
  const bad = rows.findIndex(r => r.length !== headers.length);
  if (bad >= 0) throw new InputError('Column count differs at row ' + (bad + 2));
  if (headers.some(h => h.length > 150)) throw new InputError('Column title is too long.');
  return { headers, rows };
}
async function importCSV(db, data, preview) {
  const { headers, rows } = parseCSV(data.csv);
  const fields = Object.keys(columns);
  const mapping = {};
  for (const key of fields) {
    let index = data.mapping?.[key] ?? headers.findIndex(h => columns[key].includes(normalize(h)));
    // Some platforms use SubID for unrelated values. Never import those by default.
    if (key==='click_ref' && index>=0 && data.mapping?.[key]==null &&
      rows.some(row => row[index] && !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(row[index]))) index=-1;
    if (!Number.isInteger(index) || index < -1 || index >= headers.length) throw new InputError('Invalid column for ' + key);
    mapping[key] = index;
  }
  if (preview) return json({ headers, mapping, count: rows.length, sample: rows[0].map(v => v.slice(0,60)) });
  const used = Object.values(mapping).filter(i => i >= 0);
  if (new Set(used).size !== used.length) throw new InputError('Use a different column for each field.');
  const statements = rows.map((row, i) => {
    const entry = Object.fromEntries(fields.map(k => [k, row[mapping[k]]]));
    entry.vendor ||= data.vendor;
    try { return saleStatement(db, entry, 'csv'); }
    catch (e) {
      if (e instanceof InputError) throw new InputError('Row ' + (i+2) + ' · ' + e.message);
      throw e;
    }
  });
  const results = await db.batch(statements.flat());
  let inserted=0, index=0;
  for (const group of statements) { inserted+=results[index].meta.changes; index+=group.length; }
  return json({ inserted, duplicates: rows.length - inserted });
}

function rangeFor(url) {
  const range = url.searchParams.get('range') || '30d';
  const days = new Map([['mtd',new Date().getUTCDate()],['today',1],['7d',7],['30d',30],['all',0]]).get(range);
  if (days === undefined) throw new InputError('Use today, 7d, 30d, mtd or all.');
  const now = new Date();
  const to = now.toISOString();
  now.setUTCHours(0,0,0,0);
  now.setUTCDate(now.getUTCDate() - (days - 1));
  return { range, from: days ? now.toISOString() : '', to };
}
const cents = column => `SUM(CAST(ROUND(${column} * 100) AS INTEGER))`;
const ratio = (a,b) => b ? a/b : 0;
async function metrics(db, period) {
  const { from, to } = period;
  const series = (table, fields, group) => db.prepare(
    `SELECT ${fields} FROM ${table} WHERE created_at BETWEEN ? AND ? GROUP BY ${group}`
  ).bind(from,to);
  const [clicks, sales, payouts, products, daily, campaigns, actions, distribution] = (await db.batch([
    series('clicks','vendor, COUNT(*) AS clicks','vendor'),
    db.prepare(`SELECT vendor,status,COUNT(*) AS sales,${cents('commission_usd')} AS commission,
        ${cents('order_total_usd')} AS gross FROM current_orders WHERE status!='refunded'
        AND created_at BETWEEN ? AND ? GROUP BY vendor,status`).bind(from,to),
    series('payouts',`vendor, ${cents('amount_usd')} AS paid`,'vendor'),
    db.prepare(`SELECT peptide,size,count(*) AS clicks FROM clicks WHERE created_at BETWEEN ? AND ?
      GROUP BY peptide,size ORDER BY clicks DESC,peptide,size LIMIT 100`).bind(from,to),
    series('clicks','substr(created_at,1,10) AS day, count(*) AS clicks','day ORDER BY day'),
    // Cohort by click date. Count a click once even if the vendor reports multiple orders.
    db.prepare(`SELECT c.utm_source,c.utm_medium,c.utm_campaign,COUNT(DISTINCT c.id) AS clicks,
      COUNT(o.id) AS sales, SUM(CASE WHEN o.status IN ('approved','paid')
      THEN CAST(ROUND(o.commission_usd*100) AS INTEGER) ELSE 0 END) AS confirmed_cents
      FROM clicks c LEFT JOIN click_refs r ON c.id=r.click_id
      LEFT JOIN sale_refs s ON s.ref=r.ref AND s.vendor=c.vendor
      LEFT JOIN current_orders o ON o.status!='refunded' AND o.order_ref=s.order_ref AND o.vendor=s.vendor
        AND substr(o.created_at,1,10)>=substr(c.created_at,1,10) AND o.created_at<=?
      WHERE c.created_at BETWEEN ? AND ?
      GROUP BY c.utm_source,c.utm_medium,c.utm_campaign
      ORDER BY clicks DESC,c.utm_source,c.utm_campaign LIMIT 100`).bind(to,from,to),
    db.prepare(`SELECT action,SUM(total) AS total FROM daily_actions
      WHERE day BETWEEN ? AND ? GROUP BY action ORDER BY total DESC`).bind(from.slice(0,10),to.slice(0,10)),
    db.prepare(`SELECT COALESCE(q.kind,'legacy') AS bucket, q.placement, count(*) AS n
      FROM clicks c LEFT JOIN click_quality q ON q.click_id=c.id WHERE c.created_at BETWEEN ? AND ?
      GROUP BY q.kind,q.placement`).bind(from,to)
  ])).map(r => r.results);
  const quality={first_today:0,repeat_today:0,automated:0,unmeasured:0,legacy:0};
  const sources=Object.fromEntries([...placements].map(k=>[k,0]));
  for (const {bucket,placement,n} of distribution) {
    quality[bucket]+=n;
    if (placements.has(placement)) sources[placement]+=n;
  }
  const ledger=await finance(db,period);
  const empty = () => ({gross:0,expense:0,owed:0,unmatched:0,unmatched_cents:0,clicks:0, sales:0, commission:0, paid:0, pending:0, approved:0, marked_paid:0});
  const vendors = new Map();
  function get(vendor) {
    if (!vendors.has(vendor)) vendors.set(vendor, empty());
    return vendors.get(vendor);
  }
  for (const row of clicks) get(row.vendor).clicks = row.clicks;
  for (const row of sales) {
    const v = get(row.vendor);
    v.gross += row.gross;
    v.sales += row.sales;
    v.commission += row.commission;
    v[row.status === 'paid' ? 'marked_paid' : row.status] += row.commission;
  }
  for (const row of payouts) get(row.vendor).paid = row.paid;
  for(const [key,cost] of ledger.costs)if(key)get(key).expense=cost;
  for(const [key,amount] of ledger.balances)get(key).owed=amount;
  for(const [key,rec] of ledger.unmatched){get(key).unmatched=rec.n;get(key).unmatched_cents=rec.amount}
  const totals = empty();
  totals.expense=ledger.costs.get('')||0;
  let outstanding = 0;
  function summarize(v) {
    return {
      clicks:v.clicks, sales:v.sales, conversion_pct:ratio(v.sales*100, v.clicks),
      commission:v.commission/100, paid:v.paid/100, balance:(v.commission-v.paid)/100,
      gross:v.gross/100, confirmed:(v.approved+v.marked_paid)/100, expenses:v.expense/100,
      net_profit:(v.approved+v.marked_paid-v.expense)/100,owed:v.owed/100,
      unmatched_payouts:v.unmatched,unmatched_usd:v.unmatched_cents/100,
      epc:ratio((v.approved+v.marked_paid)/100,v.clicks), pending:v.pending/100, approved:v.approved/100,
      marked_paid:v.marked_paid/100
    };
  }
  const leaderboard = Array.from(vendors, ([vendor,v]) => {
    for (const k of Object.keys(totals)) totals[k] += v[k];
    outstanding += Math.max(0,v.owed);
    return { vendor, name: partners.find(p => p[1] === vendor)?.[2] || vendor, ...summarize(v) };
  });
  return json({
    ...period, profit_series:ledger.series,expense_rules:ledger.rules,common_expenses: (ledger.costs.get('')||0)/100, totals:{...summarize(totals),outstanding:outstanding/100}, vendors:leaderboard, campaigns, actions, quality, sources,
    products:products.map(row => ({...row, share_pct:ratio(row.clicks*100,totals.clicks)})), daily
  });
}

const exportColumns = {
  clicks: 'id,created_at,vendor,peptide,size,target_url,referrer,utm_source,utm_medium,utm_campaign,country,device_type,click_ref,kind,placement',
  payouts: 'id,created_at,vendor,amount_usd,method,reference,notes',
  conversions: 'id,created_at,vendor,peptide,order_ref,order_total_usd,commission_usd,status,source,notes,click_ref'
};
function csvCell(value) {
  let s = String(value ?? '');
  if (typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@-])/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"','""') + '"';
}
async function exportCSV(db, table, { from, to, range }) {
  const source=table==='conversions'?'current_orders AS conversions':table;
  const header = exportColumns[table], keys = header.split(',');
  const { last } = await db.prepare(`SELECT MAX(id) AS last FROM ${table}`).first();
  const refColumn=table==='clicks' ? '(SELECT ref FROM click_refs WHERE click_id=clicks.id)' :
    '(SELECT ref FROM sale_refs WHERE vendor=conversions.vendor AND order_ref=conversions.order_ref)';
  const columns=header.replace('click_ref',refColumn+' AS click_ref')
    .replace(',kind,placement',",COALESCE(kind,'legacy') AS kind,placement");
  const join=table==='clicks'?' LEFT JOIN click_quality q ON q.click_id=clicks.id':'';
  const page = db.prepare(`SELECT ${columns} FROM ${source}${join} WHERE id > ? AND id <= ?
    AND created_at BETWEEN ? AND ? ORDER BY id LIMIT 500`);
  let cursor = 0;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(bytes.encode(header + '\r\n')); },
    async pull(controller) {
      if (!last || cursor >= last) return controller.close();
      const { results } = await page.bind(cursor,last,from,to).all();
      if (!results.length) return controller.close();
      cursor = results.at(-1).id;
      controller.enqueue(bytes.encode(results.map(r => keys.map(k => csvCell(r[k])).join(',') + '\r\n').join('')));
      if (results.length < 500) controller.close();
    }
  });
  return reply(stream, 200, { 'Content-Type':'text/csv; charset=utf-8',
    'Content-Disposition':`attachment; filename="aminoauditor-${table}-${range}.csv"` });
}

async function lookupSale(db,data){
  const row=await db.prepare('SELECT * FROM current_orders WHERE vendor=? AND order_ref=?')
    .bind(vendorKey(data.vendor),field(data.order_ref,'order reference',180,true)).first();
  if(!row)throw new InputError('Order not found for this vendor.',404);
  return row;
}
async function revise(db,data){
  const previous=await lookupSale(db,data);
  const status=field(data.status,'status',16,true);
  if(!['refunded','pending','approved','paid'].includes(status))throw new InputError('Choose a valid order status.');
  const reason=field(data.reason,'reason',350,true);
  const gross= Math.round(usd(data.order_total_usd??previous.order_total_usd,'order total')*100);
  const commission=status==='refunded'?0:Math.round(usd(data.commission_usd??previous.commission_usd,'commission')*100);
  if(status===previous.status && gross===Math.round(previous.order_total_usd*100) && commission===Math.round(previous.commission_usd*100))
    return json({unchanged:true,revision:previous.revision});
  if(Number(data.revision)!==previous.revision)throw new InputError('Order changed. Reload the order before editing.',409);
  const r=await db.prepare(`INSERT INTO sale_revisions(sale_id,prior_id,status,gross_cents,commission_cents,reason)
    VALUES(?,?,?,?,?,?) ON CONFLICT(sale_id,prior_id) DO NOTHING`).bind(previous.id,previous.revision,status,gross,commission,reason).run();
  if(!r.meta.changes)throw new InputError('Concurrent update. Reload the order.',409);
  return json({revision:r.meta.last_row_id});
}
async function matchReceipt(db,data){
  const vendor=vendorKey(data.vendor),ref=field(data.reference,'receipt reference',180,true);
  const refs=[...new Set(field(data.orders,'order list',9000,true).split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];
  if(!refs.length||refs.length>100)throw new InputError('Enter 1 to 100 order references, one per line.');
  const result=await db.prepare(`WITH orders AS (
    SELECT id,round(commission_usd*100) AS amount FROM current_orders WHERE vendor=?1
      AND order_ref IN (SELECT value FROM json_each(?2)) AND status IN ('approved','paid')
      AND id NOT IN (SELECT sale_id FROM payout_matches)
    ), receipt AS (SELECT id FROM payouts WHERE vendor=?1 AND reference=?3
      AND id NOT IN (SELECT payout_id FROM payout_matches)
      AND round(amount_usd*100)=(SELECT SUM(amount) FROM orders))
    INSERT INTO payout_matches(sale_id,payout_id) SELECT orders.id,receipt.id FROM orders CROSS JOIN receipt
    WHERE (SELECT COUNT(*) FROM orders)=?4`).bind(vendor,JSON.stringify(refs),ref,refs.length).run();
  if(!result.meta.changes)throw new InputError('Check vendor, approved orders and payout total. A reference may already be matched.',409);
  return json({matched:refs.length});
}

// Optional normalized partner postbacks. Each secret is scoped to a single approved vendor.
async function postback(request,env,slug){
  if(request.method!=='POST')return wrongMethod('POST');
  let map={};
  try{map=JSON.parse(env.PARTNER_WEBHOOK_KEYS||'{}')}catch{}
  const key=map?.[slug];
  if(!partners.some(p=>p[1]===slug)||typeof key!=='string'||key.length<32)return reply('Not found',404);
  if(!await tokenMatches(/^Bearer ([^\s]+)$/.exec(request.headers.get('Authorization')||'')?.[1],key))return json({error:'Unauthorized'},401);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw new InputError('JSON required.',415);
  const text=await readBody(request,16384);
  let data;
  try{data=JSON.parse(text)}catch{throw new InputError('Invalid JSON.')}
  if(!data || typeof data!=='object'||Array.isArray(data)||data.vendor&&data.vendor!==slug)throw new InputError('Invalid vendor or payload.');
  data.vendor=slug;
  if(data.event==='correction'||data.event==='refund'){
    if(data.event==='refund')data.status='refunded';
    return revise(env.DB,data);
  }
  let result;
  if(data.event==='payout'){
    field(data.reference,'payout reference',180,true);
    result=await payoutStatement(env.DB,data).run();
  }else if(data.event==='sale'){
    result=(await env.DB.batch(saleStatement(env.DB,data,'api')))[0];
  }else throw new InputError('Use sale, payout, correction or refund.');
  return json({inserted:Boolean(result.meta.changes)},result.meta.changes?201:200);
}

async function api(request, db, url, bearer) {
  const path = url.pathname.slice('/api/admin'.length);
  if(path==='/coupon-feedback'){
    if(request.method!=='GET')return wrongMethod('GET');
    const {from,to}=rangeFor(url);
    const {results}=await db.prepare(`SELECT vendor,code,MAX(day) AS latest,
      SUM(CASE WHEN result='worked' THEN total ELSE 0 END) AS worked,
      SUM(CASE WHEN result='failed' THEN total ELSE 0 END) AS failed
      FROM coupon_feedback WHERE day BETWEEN ? AND ? GROUP BY vendor,code ORDER BY failed DESC,latest DESC`)
      .bind(from.slice(0,10),to.slice(0,10)).all();
    return json(results);
  }
  if (path === '/metrics' || path === '/clicks.csv' || path === '/conversions.csv' || path === '/payouts.csv') {
    if (request.method !== 'GET') return wrongMethod('GET');
    const period = rangeFor(url);
    return path === '/metrics' ? metrics(db,period) : exportCSV(db,path.slice(1,-4),period);
  }
  if(request.method==='GET' && (path==='/vendors'||path==='/vendors/export')){
    if(path==='/vendors')return json(await manager(db));
    return reply(JSON.stringify(await manager(db,true),null,2),200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="catalog-changes.json"'});
  }
  if(path==='/vendors/history' && request.method==='GET'){
    const key=vendorKey(url.searchParams.get('vendor'));
    const history=await db.prepare(`SELECT version,updated_at,payload FROM vendor_drafts WHERE slug=?1
      UNION ALL SELECT version,updated_at,payload FROM vendor_draft_history WHERE slug=?1
      ORDER BY version DESC LIMIT 50`).bind(key).all();
    return json(history.results.map(r=>({...JSON.parse(r.payload),version:r.version,updated:r.updated_at})));
  }
  if(path==='/order' && request.method==='GET'){
    const row=await lookupSale(db,Object.fromEntries(url.searchParams));
    const history=await db.prepare('SELECT * FROM sale_revisions WHERE sale_id=? ORDER BY id DESC').bind(row.id).all();
    return json({...row,history:history.results});
  }
  const upload = path === '/import' || path === '/import/preview';
  if (!upload && !['/expenses','/expenses/stop','/corrections','/match','/vendors'].includes(path) && path !== '/conversions' && path !== '/payouts') return json({error:'Unknown endpoint'},404);
  if (request.method !== 'POST') return wrongMethod('POST');
  const type = request.headers.get('Content-Type')?.split(';')[0].toLowerCase().trim();
  const body = await readBody(request, upload ? 2 * 1024 * 1024 : 16384);
  let data;
  if (upload && type === 'text/csv') data = {csv:body, vendor:url.searchParams.get('vendor')};
  else if (type === 'application/json') {
    try { data = JSON.parse(body); } catch { throw new InputError('Invalid JSON.'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new InputError('Expected an object.');
  } else throw new InputError('Unsupported content type.',415);
  if (upload) return importCSV(db,data,path.endsWith('/preview'));
  if(path==='/vendors'){
    try{
      const saved=await saveDraft(db,data);
      if(!saved)throw new InputError('Draft changed. Reload before editing.',409);
      return json({saved:true});
    }catch(e){
      if(e instanceof InputError)throw e;
      if(e.message?.includes('D1_'))throw e;
      throw new InputError(e.message);
    }
  }
  if(path==='/expenses'){
    const start=timestamp(data.expense_date??data.created_at).slice(0,10);
    if(start<'1970-01-01')throw new InputError('Choose a date from 1970 onward.');
    const r=await db.prepare(`INSERT INTO expenses(vendor,category,description,amount_cents,expense_date,monthly,reference)
        VALUES (?,?,?,?,?,?,?) ON CONFLICT(reference) DO NOTHING`).bind(data.vendor?vendorKey(data.vendor):'',
        field(data.category,'category',80,true),field(data.description??data.notes,'description',1000),Math.round(usd(data.amount_usd,'amount',true)*100),
        start,data.monthly===true||data.monthly==='on'?1:0,field(data.reference,'reference',150)||crypto.randomUUID()).run();
    if(!r.meta.changes)throw new InputError('Duplicate expense reference.',409);
    return json({id:r.meta.last_row_id},201);
  }
  if(path==='/expenses/stop'){
    const end=timestamp(data.end_date).slice(0,10);
    const result=await db.prepare('UPDATE expenses SET end_date=? WHERE id=? AND monthly=1 AND end_date IS NULL AND expense_date<=?')
      .bind(end,Number(data.id),end).run();
    if(!result.meta.changes)throw new InputError('No active monthly cost matched this date.',409);
    return json({stopped:true});
  }
  if(path==='/corrections')return revise(db,data);
  if(path==='/match')return matchReceipt(db,data);
  const result = path === '/payouts' ? await payoutStatement(db,data).run() :
    (await db.batch(saleStatement(db,data,bearer ? 'api' : 'manual')))[0];
  if (!result.meta.changes) return json({error:'This vendor reference has already been logged.'},409);
  return json({id:result.meta.last_row_id},201);
}
async function admin(request, env, url, isAPI) {
  const { origin, pathname } = url;
  const token = env.ADMIN_TOKEN;
  if (typeof token !== 'string' || !token.trim()) return json({error:'Admin is not configured.'},503);
  const auth = isAPI && request.headers.get('Authorization');
  const post = request.method === 'POST';
  if (post && !auth && request.headers.get('Origin') !== origin) return json({error:'Invalid origin.'},403);
  if (pathname === '/admin/login') {
    if (!post) return wrongMethod('POST');
    if (env.LOGIN_LIMIT) {
      const key = 'aa-login:' + (request.headers.get('CF-Connecting-IP') || 'local');
      if (!(await env.LOGIN_LIMIT.limit({key})).success) return login('Please wait one minute and try again.',429);
    }
    const values = new URLSearchParams(await readBody(request,4096));
    if (!await tokenMatches(values.get('token'),token)) return login('Incorrect admin token.',401);
    return setSession(await issueSession(origin,token));
  }
  const signedIn = auth
    ? await tokenMatches(/^Bearer ([^\s]+)$/i.exec(auth)?.[1],token)
    : await validSession(request,origin,token);
  if (isAPI) return signedIn ? api(request,env.DB,url,!!auth) : json({error:'Sign in required.'},401);
  if (pathname === '/admin/logout') return post ? setSession('') : wrongMethod('POST');
  if (pathname !== '/admin' && pathname !== '/admin/') return reply('Not found',404);
  if (request.method !== 'GET') return wrongMethod('GET');
  return signedIn ? dashboard() : login();
}

export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const isAPI = path === '/api/admin' || path.startsWith('/api/admin/');
    try {
      if (path.startsWith('/api/admin/webhooks/'))return await postback(request,env,path.slice('/api/admin/webhooks/'.length));
      if (path === '/activity' && url.searchParams.get('coupon')==='1')return await couponFeedback(request,env);
      if (path === '/activity') return await activity(request,env,ctx);
      if (path === '/go') return redirect(request,env,ctx,url.searchParams);
      if (isAPI || path === '/admin' || path.startsWith('/admin/')) return await admin(request,env,url,isAPI);
      return env.ASSETS.fetch(request);
    } catch (err) {
      if (err instanceof InputError) return json({error:err.message},err.status);
      console.error({event:'admin_request_failed', kind:err?.name || 'Error'});
      return json({error:'Request failed. Check the Worker binding and D1 schema.'},500);
    }
  }
};

// The protected UI has no external scripts, third-party fonts or token storage.
function page(content, script = '', status = 200) {
  const nonce = crypto.randomUUID().replaceAll('-', '');
  return reply(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>AminoAuditor · Affiliate desk</title>
<link rel="icon" href="data:,"><style nonce="${nonce}">
@font-face{font-family:Unbounded;src:url(/assets/unbounded.woff2) format('woff2');font-weight:200 900;font-display:swap}
*{box-sizing:border-box}
:root{--ink:#070809;--paper:#f5f5f0;--base:#eaeae3;--line:#c8cac2;--muted:#535751;--mint:#00f0b5;--blue:#1e40ff;--mono:'SFMono-Regular',Consolas,'Liberation Mono',monospace;--display:Unbounded,Arial,sans-serif}
body{margin:0;color:var(--ink);background:var(--base);font:14px/1.45 Arial,sans-serif}
header{background:var(--ink);color:var(--paper)}
.wrap{width:min(1440px,94%);margin:auto}
header .wrap,.row,.tools,.controls,.panel-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header .wrap{height:62px}.row,.panel-head{justify-content:space-between}
.brand{font:750 18px var(--display);letter-spacing:-1px;display:flex;align-items:center;gap:12px}
.brand:before{content:"";width:8px;height:21px;background:var(--mint);transform:skewX(-22deg);box-shadow:11px 0 var(--mint);margin:0 14px 0 4px}
.private{color:var(--mint);padding-left:12px;border-left:1px solid #555}
button,.button,.tag,.private,dt,th,.meta,.foot,legend{font:700 12px/1.3 var(--mono);text-transform:uppercase;letter-spacing:.04em}
button,.button{background:var(--paper);border:1px solid var(--ink);color:var(--ink);padding:11px 15px;cursor:pointer;text-decoration:none;white-space:nowrap;display:inline-flex;justify-content:center;align-items:center;gap:7px}
button:hover,.button:hover{background:#ddf8eb}
button:disabled{cursor:wait;opacity:.55}
button.active,.primary{background:var(--ink);color:white}
.primary:hover,.accent,.active:hover{background:var(--mint);color:var(--ink)}
:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
header form{margin-left:auto}header button{background:transparent;border-color:#70716e;color:white;padding:7px 11px}header button:hover{color:var(--ink)}
main{padding:34px 0 30px}
h1,h2,p,dl,dd{margin:0}
h1,h2,dd{font-family:var(--display);letter-spacing:-.05em;font-weight:740}
h1{font-size:clamp(25px,3vw,40px);line-height:1.18}
h2{font-size:17px;letter-spacing:-.035em}
.meta,dt,.foot,th{color:var(--muted)}
.meta{margin-bottom:8px}.meta:before{content:"";display:inline-block;width:17px;height:8px;margin-right:8px;background:var(--blue)}
.controls{gap:0}.controls button+button{border-left:0}
.kpis,.panel,dialog,.auth{background:var(--paper);border:1px solid var(--ink)}
.kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));margin-top:24px}
.kpis div{padding:19px 15px;min-width:0;border-left:1px solid var(--line)}
.kpis div:first-child{border-left:0}
.kpis div:nth-child(3){background:var(--ink);color:var(--mint)}
.kpis div:nth-child(3) dt{color:var(--paper)}
dd{font-size:clamp(19px,1.73vw,27px);margin-top:9px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
dd.long{font-size:17px}
.tools{gap:8px}.actions{margin:18px 0}.tag{font-size:11px}
.split{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:16px;margin:16px 0}
.panel{min-width:0}.panel-head{border-bottom:1px solid var(--line);padding:14px 18px}
h2:before{content:"";display:inline-block;margin-right:10px;width:11px;height:11px;background:var(--mint)}
.split .panel:nth-child(2) h2:before{background:#ff5733}
.board h2:before{background:var(--blue)}
.board tr>:first-child{position:sticky;left:0;background:var(--paper);border-right:1px solid var(--line)}
.board thead tr>:first-child{z-index:2;background:#eeeee8}
.scroll{overflow:auto;max-height:440px}
.split .scroll{height:247px}
table{border-collapse:collapse;width:100%;text-align:right;font:14px var(--mono);font-variant-numeric:tabular-nums}
td,th{white-space:nowrap;padding:13px 16px;border-bottom:1px solid #d8d9d1}
th{position:sticky;top:0;background:#eeeee8;z-index:1;font-size:11px}
th button{padding:0;border:0;background:none;font:inherit;color:inherit}
th[aria-sort]{color:var(--blue)}
td:first-child,th:first-child{text-align:left}
td:first-child{font:600 14px Arial,sans-serif}
tbody tr:hover{background:#e3f4eb}
td.empty{text-align:center;font:14px Arial;color:var(--muted);height:108px}
.foot{font-size:11px;text-transform:none;font-weight:500;line-height:1.6;letter-spacing:0;padding:12px 16px}
#trend{padding:10px 12px 0;min-height:247px}
#trend svg{width:100%;display:block;height:185px;overflow:visible}
#trend text{font:12px var(--mono);fill:#565955}
.bar{fill:var(--blue)}.bar:last-child{fill:#00bf91}
.bar:hover,.bar:focus{fill:#ff5733}
#trend .foot{padding:10px 6px;display:flex;justify-content:space-between;gap:8px}
#message:empty{display:none}
#message{margin-top:14px;background:#d0f9e9;border-left:4px solid #009771;padding:10px 14px}
#message.error,.error{color:#992709}
#message.error{border-color:#ff5733;background:#ffebdf}
dialog,.auth{color:var(--ink);padding:24px;width:min(540px,94vw);max-height:92dvh}
dialog::backdrop{background:#070809a3}
dialog .row{margin-bottom:18px}
.close{padding:5px 10px;font-size:17px}
.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
label{display:grid;gap:5px;font:600 12px var(--mono)}
input,select,textarea{border:1px solid #989b93;border-radius:0;padding:10px 9px;width:100%;min-width:0;background:#fff;color:var(--ink);font:15px Arial}
.wide{grid-column:1/-1}
dialog .foot{padding:6px 0}
form .error:empty{display:none}
.auth{margin:12vh auto;padding:30px}.auth h1{margin-bottom:22px}.auth form{display:grid;gap:16px}
#mapping:empty{display:none}
@media(max-width:1090px){.kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.kpis div:nth-child(n+4){border-top:1px solid var(--line)}.kpis div:nth-child(4){border-left:0}.split{grid-template-columns:1fr}.split .scroll{height:auto;max-height:300px}}
@media(max-width:650px){.wrap{width:92%}header .wrap{height:54px}.brand{font-size:16px}.private{display:none}main{padding-top:22px}.controls{display:grid;width:100%;grid-template-columns:repeat(4,1fr)}
button,.button{font-size:11px;padding:11px 8px}.tools{width:100%;gap:5px}.tools>*{flex:1}
.kpis{grid-template-columns:1fr 1fr;margin-top:16px}.kpis div{padding:15px 10px}.kpis div:nth-child(n+3){border-top:1px solid var(--line)}.kpis div:nth-child(odd){border-left:0}.kpis div:nth-child(4){border-left:1px solid var(--line)}
h2{font-size:15px}.panel-head{padding:12px;gap:6px}.tag,dt{font-size:10px}td,th{padding:12px 10px}.fields{gap:12px}dialog{padding:15px}input,select,textarea{font-size:16px}.auth{padding:18px}}
@media(max-width:370px){.fields{grid-template-columns:1fr}.tools{display:grid;grid-template-columns:1fr 1fr}.tools>*:nth-child(3){grid-column:1/-1}}
${deskCSS}
</style></head><body>
<header><div class="wrap"><div class="brand">AminoAuditor</div><span class="private">Private // Admin</span>
${script ? '<form method="post" action="/admin/logout"><button>Sign out</button></form>' : ''}
</div></header>${content}${script ? '<script nonce="' + nonce + '">' + script + '</script>' : ''}
</body></html>`, status, {
    'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'; font-src 'self'; img-src data:; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'`
  });
}

function login(message = '', status = 200) {
  return page(`<main class="auth"><div class="meta">Owner access</div><h1>Affiliate desk</h1>
    <form action="/admin/login" method="post">
      <label>Admin token<input name="token" type="password" autocomplete="current-password" maxlength="1024" required autofocus></label>
      <p class="error" role="alert">${message}</p><button class="primary">Sign in →</button>
    </form></main>`, '', status);
}
const vendorOptions = partners.map(([,slug,name]) =>
  `<option value="${slug}">${name.replaceAll('&','&amp;')}</option>`).join('');
const moneyInput = (label, key, min = '0') =>
  `<label>${label} ($)<input type="number" step="0.01" min="${min}" max="999999999.99" name="${key}" inputmode="decimal" required></label>`;
function entryDialog(type, title, fields) {
  return `<dialog id="${type}" aria-labelledby="${type}-title">
    <div class="row"><h2 id="${type}-title">${title}</h2><button type="button" class="close" aria-label="Close">×</button></div>
    <form class="fields">
      <label class="wide">${type === 'import' ? 'Default vendor for rows without one' : 'Vendor'}
        <select name="vendor" ${type === 'import'||type==='expenses' ? '' : 'required'}><option value="">${type==='expenses'?'Shared costs':'Choose vendor'}</option>${vendorOptions}</select>
      </label>${fields}
      ${type === 'import' ? '' : '<label class="wide">Notes (optional)<textarea name="notes" maxlength="1500" rows="2"></textarea></label>'}
      <p class="wide error" role="alert"></p>
      <button class="wide primary" type="submit" ${type === 'import' ? 'disabled' : ''}>${title} →</button>
    </form></dialog>`;
}
function dashboard() {
  return page(`<main class="wrap">
    <div class="row"><div><div class="meta" id="period">Affiliate performance · UTC</div><h1>Affiliate desk</h1></div>
    <div class="controls" role="group" aria-label="Date range">
      <button data-range="today">Today</button><button data-range="7d">7D</button>
      <button data-range="30d" class="active" aria-pressed="true">30D</button><button data-range="mtd">MTD</button><button data-range="all">All time</button>
    </div></div>
    <p id="message" role="status"></p>
    <dl class="kpis">${['Raw redirects','Logged sales','Confirmed','Pending','Paid out','Confirmed EPC','Referred sales','Expenses','Net profit','Owed · lifetime','Unmatched receipts','Shared costs'].map(k =>
      '<div><dt>' + k + '</dt><dd>—</dd></div>').join('')}</dl>
    <div class="row actions">
      <div class="tools"><button class="primary" data-open="conversions">+ Log sale</button>
        <button data-open="payouts">+ Log payout</button><button data-open="expenses">+ Expense</button><button data-open="import">Import CSV</button></div>
      <div class="tools"><a class="button" id="clicksCSV" href="/api/admin/clicks.csv?range=30d" download>↓ Clicks CSV</a>
        <a class="button" id="salesCSV" href="/api/admin/conversions.csv?range=30d" download>↓ Sales CSV</a><a class="button" id="payoutsCSV" href="/api/admin/payouts.csv?range=30d" download>↓ Payouts CSV</a></div>
    </div>
    <div class="split">
      <section class="panel"><div class="panel-head"><h2>Daily clicks</h2><span class="tag" id="peak"></span></div>
        <div id="trend"></div></section>
      <section class="panel"><div class="panel-head"><h2>Top peptides</h2><span class="tag">By vial size</span></div>
        <div class="scroll"><table aria-label="Top peptides and vial sizes">
          <thead><tr><th>Peptide</th><th>Size</th><th>Clicks</th><th>Share</th></tr></thead><tbody id="products"></tbody>
        </table></div></section>
    </div>
    <section class="panel board">
      <div class="panel-head"><h2>Code feedback</h2><span class="tag">Visitor reports · Unverified</span></div>
      <div class="scroll"><table aria-label="Code feedback"><thead><tr><th>Vendor</th><th>Code</th><th>Worked</th><th>Failed</th><th>Last report</th></tr></thead>
      <tbody id="codeReports"></tbody></table></div>
      <p class="foot">Each response counts as one submission. Multiple reports can come from the same person. Check the merchant’s terms before changing a rate.</p>
    </section>
    ${deskPanels(vendorOptions)}
    <section class="panel board">
      <div class="panel-head"><h2>Vendor leaderboard</h2><span class="tag" id="activity"></span></div>
      <div class="scroll"><table aria-label="Vendor leaderboard"><thead><tr id="fields"></tr></thead><tbody id="vendors"></tbody></table></div>
      <p id="ledger" class="foot"></p>
    </section>
    <div class="split">
      <section class="panel"><div class="panel-head"><h2>Click quality</h2><span class="tag">All redirects</span></div>
        <table aria-label="Click quality"><thead><tr><th>Type</th><th>Count</th></tr></thead><tbody id="quality"></tbody></table>
        <p class="foot">We count each consenting browser’s first store click per UTC day. Longer ranges add daily counts. Cookie clearing or simultaneous tabs can increase the estimate. Browser and prefetch headers indicate possible automation. EPC and conversion rates use all redirects.</p>
      </section>
      <section class="panel"><div class="panel-head"><h2>Where clicks start</h2><span class="tag">Opted in</span></div>
        <table aria-label="Click placements"><thead><tr><th>Location</th><th>Clicks</th></tr></thead><tbody id="sources"></tbody></table>
        <p class="foot">Includes repeat clicks. Direct links without a known location are excluded.</p>
      </section>
    </div>
    <section class="panel board">
      <div class="panel-head"><h2>Campaigns</h2><span class="tag">By click date</span></div>
      <div class="scroll"><table aria-label="Campaigns"><thead><tr><th>Source</th><th>Medium</th><th>Campaign</th><th>Clicks</th><th>Matched sales</th><th>Approved + paid</th></tr></thead><tbody id="campaigns"></tbody></table></div>
      <p class="foot">Top 100 combinations. Sales require a returned click reference from the same vendor. Later orders are credited to the original click date. Zero matches can mean the partner does not support attribution.</p>
    </section>
    <section class="panel board">
      <div class="panel-head"><h2>Site activity</h2><span class="tag">Opted-in visits only</span></div>
      <div class="scroll"><table aria-label="Site activity"><thead><tr><th>Action</th><th>Total</th></tr></thead><tbody id="actions"></tbody></table></div>
    </section>
    <p class="foot">UTC · USD · Confirmed earnings include approved and paid orders only. EPC uses confirmed commission per raw redirect. Lifetime owed is confirmed earnings less receipts, without offsetting overpayments between vendors. Payouts are receipts and do not add to earnings. A negative vendor balance indicates a credit.</p>
  </main>
  ${entryDialog('conversions','Log sale',`
    <label>Order reference<input name="order_ref" required maxlength="180"></label>
    <label>Order date (UTC)<input type="date" name="created_at" required></label>
    ${moneyInput('Order total','order_total_usd')}${moneyInput('Commission','commission_usd')}
    <label>Peptide (optional)<input name="peptide" maxlength="120"></label>
    <label>Click reference (optional)<input name="click_ref" maxlength="36"></label>
    <label>Order status<select name="status"><option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option></select></label>`)}
  ${entryDialog('expenses','Log expense',`
    <label>Category<input name="category" required maxlength="80" placeholder="Hosting"></label>
    <label>Start date (UTC)<input type="date" name="created_at" min="1970-01-01" required></label>
    ${moneyInput('Cost','amount_usd','0.01')}
    <label>Monthly<input type="checkbox" name="monthly"></label>
    <label>Reference (optional)<input name="reference" maxlength="150"></label>`)}
  ${entryDialog('payouts','Log payout',`
    ${moneyInput('Amount','amount_usd','0.01')}<label>Received (UTC)<input type="date" name="created_at" required></label>
    <label>Method<select name="method">${methods.map(m => '<option>' + m + '</option>').join('')}</select></label>
    <label>Reference (optional)<input name="reference" maxlength="180"></label>`)}
  ${entryDialog('import','Import sales',`
    <label class="wide">Portal export<input type="file" accept=".csv,text/csv,.tsv" required></label>
    <p class="wide foot">UTF-8 · up to 500 orders. Map order reference, order total and commission. Include a vendor column or select a default. Duplicates are skipped. Unmapped dates use today and status defaults to pending.</p>
    <div id="mapping" class="fields wide"></div>`)}`, client);
}

const client = String.raw`
'use strict';
const el = id => document.getElementById(id);
const fmt = new Intl.NumberFormat('en-US');
const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const usd = n => money.format(n);
const pct = n => n.toFixed(1)+'%';
const count = n => fmt.format(n);
function message(text, error=false) {
  el('message').className = error ? 'error' : '';
  el('message').textContent = text;
}
async function request(path, data) {
  const response = await fetch('/api/admin/'+path, data ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  } : {cache:'no-store'});
  if (response.status === 401) { location.replace('/admin'); throw new Error('Session expired.'); }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Unable to complete request.');
  return result;
}
function table(id, rows, width, empty) {
  const body = el(id);
  body.replaceChildren();
  if (!rows.length) {
    const td = body.insertRow().insertCell();
    td.colSpan = width; td.className='empty'; td.textContent=empty;
  }
  for (const values of rows) {
    const tr = body.insertRow();
    for (const value of values) tr.insertCell().textContent=value;
  }
}
const names=new Map([
  ['ghk-cu','GHK-Cu'],['pt-141','PT-141'],['mots-c','MOTS-C'],['kpv','KPV'],
  ['tb-500','TB-500'],['snap-8','SNAP-8'],['glow-70','GLOW-70'],['klow-80','KLOW-80'],
  ['cjc-1295','CJC-1295'],['cjc-ipamorelin','CJC + Ipamorelin'],['bpc-tb-5-5','BPC-157 + TB-500']
]);
const productName = key => names.get(key) || (key ? key[0].toUpperCase()+key.slice(1) : 'Store visit');
const fields = [
  ['name','Vendor',String],['clicks','Clicks',count],['sales','Sales',count],
  ['conversion_pct','Conversion',pct],['confirmed','Confirmed',usd],['pending','Pending',usd],['gross','Gross sales',usd],
  ['paid','Paid out',usd],['owed','Owed · lifetime',usd],['expenses','Expenses',usd],['net_profit','Net profit',usd],['unmatched_usd','Unmatched receipts',usd],['epc','EPC',usd]
];
let range='30d', sort='confirmed', direction=-1, vendors=[], serial=0, chartData;
for (const [key,label] of fields) {
  const th=document.createElement('th'), b=document.createElement('button');
  b.textContent=label; th.scope='col'; th.append(b); el('fields').append(th);
  b.onclick=()=>{
    direction = sort===key ? -direction : key==='name'?1:-1;
    sort=key; board();
  };
}
function board() {
  fields.forEach(([key,label],index)=>{
    const h=el('fields').children[index];
    if (key===sort) h.setAttribute('aria-sort',direction>0?'ascending':'descending');
    else h.removeAttribute('aria-sort');
    h.firstChild.textContent=label+(key===sort?(direction>0?' ↑':' ↓'):' ↕');
  });
  vendors.sort((a,b)=>direction*(sort==='name'?a.name.localeCompare(b.name):a[sort]-b[sort]) || a.name.localeCompare(b.name));
  table('vendors',vendors.map(row=>fields.map(([key,,format])=>format(row[key]))),fields.length,'No vendor activity in this period.');
  el('activity').textContent=count(vendors.length)+' active';
}
function svgNode(name,attrs,text) {
  const item=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
  if(text!==undefined)item.textContent=text;
  return item;
}
function chart(data) {
  const values=new Map(data.daily.map(d=>[d.day,d.clicks]));
  const first=(data.from || data.daily[0]?.day || data.to).slice(0,10), last=data.to.slice(0,10);
  const days=Math.max(1,Math.round((Date.parse(last)-Date.parse(first))/86400000)+1);
  const peak=data.daily.reduce((m,d)=>Math.max(m,d.clicks),0);
  const high=Math.max(1,peak);
  const area=el('trend'), width=Math.max(area.clientWidth-24,230);
  const offset=16+count(high).length*8, span=width-offset-4, step=span/days;
  const svg=svgNode('svg',{viewBox:'0 0 '+width+' 185',role:'img','aria-label':'Daily outbound clicks in UTC. Peak '+peak});
  for (let i=0;i<=Math.min(4,high);i++) {
    const v=Math.round(i*high/Math.min(4,high)), y=171-v/high*150;
    svg.append(svgNode('line',{x1:offset,x2:width-2,y1:y,y2:y,stroke:'#d7d9d1'}),
      svgNode('text',{x:offset-9,y:y+4,'text-anchor':'end'},count(v)));
  }
  const foot=document.createElement('div');foot.className='foot';
  const detail=document.createElement('span');
  const idle=()=>{detail.textContent=peak?'':'No clicks yet';};
  idle(); foot.append(first,detail,days>1?last:'');
  // Leave gaps for days with no clicks, including the start and end of the range.
  const barWidth=Math.min(70,step*.78);
  for(const [day,n] of values) {
    const index=(Date.parse(day)-Date.parse(first))/86400000;
    const height=Math.max(1,n/high*150);
    const label=day+' · '+count(n)+' clicks';
    const bar=svgNode('rect',{x:offset+step*(index+.5)-barWidth/2,y:171-height,
      width:barWidth,height,class:'bar',tabindex:0,'aria-label':label});
    bar.append(svgNode('title',{},label));
    bar.onmouseenter=bar.onfocus=()=>{detail.textContent=label;};
    bar.onmouseleave=bar.onblur=idle;
    svg.append(bar);
  }
  el('peak').textContent='Peak '+count(peak);
  area.replaceChildren(svg,foot);
}
let resize;
window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>{if(chartData)chart(chartData);},100);});
const rangeButtons=document.querySelectorAll('[data-range]');
async function load(next) {
  const id=++serial;
  try {
    const data=await request('metrics?range='+next);
    if(id!==serial)return;
    request('coupon-feedback?range='+next).then(rows=>{
      if(id===serial)table('codeReports',rows.map(r=>[r.vendor,r.code,count(r.worked),count(r.failed),r.latest]),5,'No code reports in this period.');
    }).catch(()=>{if(id===serial)table('codeReports',[],5,'Code feedback unavailable. Check the feedback migration.');});
    range=next;
    for(const b of rangeButtons){
      b.classList.toggle('active',b.dataset.range===range);
      b.setAttribute('aria-pressed',String(b.dataset.range===range));
    }
    el('clicksCSV').href='/api/admin/clicks.csv?range='+range;
    el('salesCSV').href='/api/admin/conversions.csv?range='+range;
    el('period').textContent=(data.from?data.from.slice(0,10)+' — ':'All time · ')+data.to.slice(0,10)+' UTC';
    el('payoutsCSV').href='/api/admin/payouts.csv?range='+range;
    financeBoard(data);
    const t=data.totals;
    const labels=[count(t.clicks),count(t.sales),usd(t.confirmed),usd(t.pending),usd(t.paid),usd(t.epc),usd(t.gross),usd(t.expenses),usd(t.net_profit),usd(t.outstanding),count(t.unmatched_payouts),usd(data.common_expenses)];
    document.querySelectorAll('dd').forEach((item,i)=>{
      item.textContent=labels[i];item.classList.toggle('long',labels[i].length>10);
    });
    vendors=data.vendors;board();
    const q=data.quality,s=data.sources;
    table('quality',[['Daily browsers (est.)',count(q.first_today)],['Repeat clicks that day',count(q.repeat_today)],
      ['Likely bots or previews',count(q.automated)],['Without consent',count(q.unmeasured)],['Before classification',count(q.legacy)]],2,'');
    table('sources',[['Catalog cards',count(s.cards)],['Comparison table',count(s.compare)],['Dossier',count(s.dossier)],
      ['Manifest',count(s.manifest)],['Partner preview',count(s.partner)]],2,'');
    table('campaigns',data.campaigns.map(row=>[row.utm_source||'Unassigned',row.utm_medium||'—',row.utm_campaign||'—',
      count(row.clicks),count(row.sales),usd(row.confirmed_cents/100)]),6,'No redirects yet.');
    table('actions',data.actions.map(row=>[row.action.replaceAll('_',' '),count(row.total)]),2,'No optional activity recorded.');
    table('products',data.products.map(p=>[productName(p.peptide),p.size||'—',count(p.clicks),pct(p.share_pct)]),4,'No clicks in this period.');
    el('ledger').textContent='By order status   /   Pending '+usd(t.pending)+'   ·   Approved '+usd(t.approved)+'   ·   Marked paid '+usd(t.marked_paid);
    chartData=data; chart(data);
  } catch(error) {
    if(id===serial)message('Could not refresh. '+error.message,true);
  }
}
for (const b of rangeButtons) b.onclick=()=>{message('');load(b.dataset.range);};
const importDialog=el('import'), file=importDialog.querySelector('input[type=file]');
let csv='', revision=0;
file.onchange=async()=>{
  const selected=file.files[0], id=++revision, error=importDialog.querySelector('.error');
  const btn=importDialog.querySelector('[type=submit]'), map=el('mapping');
  error.textContent='';map.replaceChildren();btn.disabled=true;csv='';
  if(!selected)return;
  try{
    if(selected.size>1024*1024) throw new Error('Use a CSV under 1 MiB.');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer());
    const data=await request('import/preview',{csv:text});
    if(id!==revision)return;
    csv=text;
    for(const [field,index] of Object.entries(data.mapping)){
      const label=document.createElement('label'), select=document.createElement('select');
      label.textContent=field.replaceAll('_',' ');
      select.name=field;select.add(new Option('Unmapped','-1'));
      data.headers.forEach((title,i)=>select.add(new Option((title||'Column '+(i+1))+' · '+data.sample[i],i)));
      select.value=index;
      label.append(select);map.append(label);
    }
    btn.textContent='Import '+data.count+' orders →';btn.disabled=false;
  }catch(err){if(id===revision)error.textContent=err.message;}
};
for(const opener of document.querySelectorAll('[data-open]')){
  const dialog=el(opener.dataset.open), form=dialog.querySelector('form');
  const submit=form.querySelector('[type=submit]'), error=form.querySelector('.error');
  opener.onclick=()=>{
    form.reset();error.textContent='';
    if(dialog===importDialog){
      revision++;csv='';el('mapping').replaceChildren();submit.disabled=true;submit.textContent='Import sales →';
    } else form.elements.created_at.value=new Date().toISOString().slice(0,10);
    dialog.showModal();
  };
  dialog.querySelector('.close').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
    event.preventDefault();if(submit.disabled)return;
    let data=Object.fromEntries(new FormData(form));
    if(data.created_at===new Date().toISOString().slice(0,10)) delete data.created_at;
    if(dialog===importDialog){
      const mapping={};
      for(const s of el('mapping').querySelectorAll('select'))mapping[s.name]=Number(s.value);
      data={vendor:data.vendor,csv,mapping};
    }
    submit.disabled=true;opener.disabled=true;error.textContent='';
    try{
      const result=await request(dialog.id,data);
      dialog.close();
      message(dialog===importDialog?result.inserted+' imported · '+result.duplicates+' duplicates skipped.':
        dialog.id==='conversions'?'Sale logged.':dialog.id==='expenses'?'Expense logged.':'Payout logged.');
      await load(range);
    }catch(err){if(dialog.open)error.textContent=err.message;else message(err.message,true);}
    finally{submit.disabled=false;opener.disabled=false;}
  };
}

` + deskClient + '\nload(range);';
