import crypto from 'node:crypto';

const PPE_EVENT_NAME = 'tender-record';
const DEFAULT_TIMEOUT_MS = 18000;
const ATTRIBUTION_TEXT =
  'Source: DATA.GOV.HK. Intellectual property rights in the data are owned by the Government of the Hong Kong Special Administrative Region and Relevant Organisations.';

export const SOURCES = [
  { id: 'rss_en', kind: 'rss', lang: 'en', label: 'DATA.GOV.HK RSS (EN)', url: 'https://data.gov.hk/filestore/feeds/data_rss_en.xml' },
  { id: 'rss_tc', kind: 'rss', lang: 'tc', label: 'DATA.GOV.HK RSS (Traditional Chinese)', url: 'https://data.gov.hk/filestore/feeds/data_rss_tc.xml' },
  { id: 'ckan_gld_en', kind: 'ckan', lang: 'en', label: 'GLD Open Data (EN)', url: 'https://data.gov.hk/en-data/api/3/action/package_search?q=organization:hk-gld&rows=30&sort=metadata_modified+desc' },
  { id: 'ckan_gld_tc', kind: 'ckan', lang: 'tc', label: 'GLD Open Data (Traditional Chinese)', url: 'https://data.gov.hk/tc-data/api/3/action/package_search?q=organization:hk-gld&rows=30&sort=metadata_modified+desc' },
  { id: 'ckan_tender_en', kind: 'ckan', lang: 'en', label: 'HK Tender Datasets (EN)', url: 'https://data.gov.hk/en-data/api/3/action/package_search?q=tender&rows=30&sort=metadata_modified+desc' },
  { id: 'ckan_tender_tc', kind: 'ckan', lang: 'tc', label: 'HK Tender Datasets (Traditional Chinese)', url: 'https://data.gov.hk/tc-data/api/3/action/package_search?q=tender&rows=30&sort=metadata_modified+desc' },
  { id: 'ckan_procurement_en', kind: 'ckan', lang: 'en', label: 'HK Procurement & Contracts (EN)', url: 'https://data.gov.hk/en-data/api/3/action/package_search?q=procurement+OR+contract+OR+auction&rows=30&sort=metadata_modified+desc' },
];

const TENDER_KEYWORDS = [
  'tender', 'procurement', 'contract', 'auction', 'bid', 'quotation', 'supplier', 'gld',
  'bond', 'grant', 'budget', 'financial', 'works', 'housing', 'land', 'lease', 'license',
  '招標', '採購', '合約', '拍賣', '供應商', '政府物流', '債券', '撥款', '工程', '土地', '批出',
];

export function stripHtmlAndSanitize(raw) {
  if (raw == null) return '';
  let s = String(raw);
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  s = s.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<[^>]+>/g, ' ');
  const entities = {
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&nbsp;': ' ',
  };
  s = s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => entities[m] || m);
  s = s.replace(/&#(\d+);/g, (_, n) => {
    const code = Number(n);
    return Number.isFinite(code) && code >= 32 && code <= 0x10FFFF ? String.fromCodePoint(code) : '';
  });
  s = s.replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) && code >= 32 && code <= 0x10FFFF ? String.fromCodePoint(code) : '';
  });
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim();
}

export function safeUrl(u) {
  if (!u || typeof u !== 'string') return 'https://data.gov.hk';
  const trimmed = u.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : 'https://data.gov.hk';
}

function sha256(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function classifyCategory(title, desc, org, sourceId) {
  const hay = `${title} ${desc} ${org} ${sourceId}`.toLowerCase();
  if (sourceId.includes('gld') || hay.includes('government logistics') || hay.includes('政府物流')) {
    return 'GLD Procurement & Auctions';
  }
  if (hay.includes('tender') || hay.includes('招標') || hay.includes('quotation') || hay.includes('採購') || hay.includes('procurement')) {
    return 'Government Tenders & Procurement';
  }
  if (hay.includes('bond') || hay.includes('financial') || hay.includes('revenue') || hay.includes('budget') || hay.includes('財政') || hay.includes('債券')) {
    return 'Public Finance & Bonds';
  }
  if (hay.includes('contract') || hay.includes('auction') || hay.includes('lease') || hay.includes('land') || hay.includes('合約') || hay.includes('拍賣')) {
    return 'Contracts, Land & Auctions';
  }
  return 'HK Open-Data Updates';
}

function isProcurementRelevant(title, desc, org, sourceId) {
  if (sourceId.startsWith('ckan_')) return true;
  const hay = `${title} ${desc} ${org}`.toLowerCase();
  return TENDER_KEYWORDS.some((k) => hay.includes(k));
}

function extractXmlTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

export function parseRssItems(xml, source) {
  const items = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = stripHtmlAndSanitize(extractXmlTag(block, 'title'));
    const link = safeUrl(stripHtmlAndSanitize(extractXmlTag(block, 'link')));
    const description = stripHtmlAndSanitize(extractXmlTag(block, 'description')).slice(0, 600);
    const pubDateRaw = stripHtmlAndSanitize(extractXmlTag(block, 'pubDate'));
    const guid = stripHtmlAndSanitize(extractXmlTag(block, 'guid')) || link || title;
    if (!title) continue;
    let publishedAt = new Date().toISOString();
    if (pubDateRaw) {
      const parsed = Date.parse(pubDateRaw);
      if (!Number.isNaN(parsed)) publishedAt = new Date(parsed).toISOString();
    }
    const id = `rss:${source.lang}:${sha256(guid).slice(0, 16)}`;
    const org = 'DATA.GOV.HK / HKSAR Government';
    const category = classifyCategory(title, description, org, source.id);
    const contentHash = sha256(JSON.stringify({ title, link, description, pubDateRaw }));
    items.push({
      id,
      source_id: source.id,
      source_label: source.label,
      lang: source.lang,
      category,
      procurement_relevant: isProcurementRelevant(title, description, org, source.id),
      title,
      description,
      organization: org,
      url: link,
      published_at: publishedAt,
      modified_at: publishedAt,
      resources_count: 1,
      sha256: contentHash,
      attribution: ATTRIBUTION_TEXT,
    });
  }
  return items;
}

export function parseCkanPackages(json, source) {
  const results = json?.result?.results;
  if (!Array.isArray(results)) return [];
  const baseDatasetUrl = source.lang === 'tc'
    ? 'https://data.gov.hk/tc-data/dataset/'
    : 'https://data.gov.hk/en-data/dataset/';
  const items = [];
  for (const pkg of results) {
    const title = stripHtmlAndSanitize(pkg.title || pkg.name || '');
    if (!title) continue;
    const description = stripHtmlAndSanitize(pkg.notes || '').slice(0, 600);
    const org = stripHtmlAndSanitize(pkg.organization?.title || pkg.maintainer || 'HKSAR Government');
    const url = safeUrl(pkg.name ? `${baseDatasetUrl}${encodeURIComponent(pkg.name)}` : 'https://data.gov.hk');
    const modifiedAt = pkg.metadata_modified
      ? new Date(pkg.metadata_modified.endsWith('Z') ? pkg.metadata_modified : `${pkg.metadata_modified}Z`).toISOString()
      : new Date().toISOString();
    const createdAt = pkg.metadata_created
      ? new Date(pkg.metadata_created.endsWith('Z') ? pkg.metadata_created : `${pkg.metadata_created}Z`).toISOString()
      : modifiedAt;
    const resourceSig = Array.isArray(pkg.resources)
      ? pkg.resources.map((r) => `${r.id || ''}:${r.last_modified || ''}:${r.format || ''}`).join('|')
      : String(pkg.num_resources || 0);
    const id = `ckan:${source.lang}:${pkg.id || sha256(pkg.name || title).slice(0, 16)}`;
    const category = classifyCategory(title, description, org, source.id);
    const contentHash = sha256(JSON.stringify({ title, description, org, modifiedAt, resourceSig }));
    items.push({
      id,
      source_id: source.id,
      source_label: source.label,
      lang: source.lang,
      category,
      procurement_relevant: true,
      title,
      description,
      organization: org,
      url,
      published_at: createdAt,
      modified_at: modifiedAt,
      resources_count: Number(pkg.num_resources || (Array.isArray(pkg.resources) ? pkg.resources.length : 0)),
      sha256: contentHash,
      attribution: ATTRIBUTION_TEXT,
    });
  }
  return items;
}

async function fetchWithTimeout(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Apify-HK-Gov-Tender-Monitor/1.0 (+https://vps.chuktaiwai.com/hk-tenders/)',
        Accept: 'application/json, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function collectTenders(opts = {}) {
  const languages = Array.isArray(opts.languages) && opts.languages.length > 0
    ? opts.languages.map((l) => String(l).toLowerCase())
    : ['en', 'tc'];
  const includeRss = opts.includeRss !== false;
  const includeCkan = opts.includeCkan !== false;
  const procurementOnly = opts.procurementOnly !== false;
  const keywordFilter = String(opts.keywordFilter || '').trim().toLowerCase();
  const maxRecords = Math.max(1, Math.min(500, Number(opts.maxRecords) || 50));
  const timeoutMs = Number(opts.timeoutMs) || DEFAULT_TIMEOUT_MS;

  const activeSources = SOURCES.filter((src) => {
    if (!languages.includes(src.lang)) return false;
    if (src.kind === 'rss' && !includeRss) return false;
    if (src.kind === 'ckan' && !includeCkan) return false;
    return true;
  });

  const collected = new Map();
  const sourceStats = [];

  const fetched = await Promise.all(
    activeSources.map(async (src) => {
      const t0 = Date.now();
      try {
        const body = await fetchWithTimeout(src.url, timeoutMs);
        const parsed = src.kind === 'rss' ? parseRssItems(body, src) : parseCkanPackages(JSON.parse(body), src);
        return { src, ok: true, parsed, durationMs: Date.now() - t0 };
      } catch (err) {
        return { src, ok: false, parsed: [], error: String(err?.message || err), durationMs: Date.now() - t0 };
      }
    })
  );

  for (const res of fetched) {
    for (const item of res.parsed) {
      if (!collected.has(item.id)) collected.set(item.id, item);
    }
    sourceStats.push({
      id: res.src.id,
      label: res.src.label,
      lang: res.src.lang,
      ok: res.ok,
      count: res.parsed.length,
      durationMs: res.durationMs,
      ...(res.error ? { error: res.error } : {}),
    });
  }

  let items = Array.from(collected.values()).sort((a, b) => {
    const ta = Date.parse(a.modified_at || a.published_at || 0) || 0;
    const tb = Date.parse(b.modified_at || b.published_at || 0) || 0;
    return tb - ta;
  });

  if (procurementOnly) {
    items = items.filter((it) => it.procurement_relevant);
  }
  if (keywordFilter) {
    items = items.filter((it) => {
      const hay = `${it.title} ${it.description} ${it.organization} ${it.category}`.toLowerCase();
      return hay.includes(keywordFilter);
    });
  }

  const sliced = items.slice(0, maxRecords);
  return {
    fetchedAt: new Date().toISOString(),
    attribution: ATTRIBUTION_TEXT,
    totalMatched: items.length,
    returnedCount: sliced.length,
    sourcesOk: sourceStats.filter((s) => s.ok).length,
    sourcesTotal: sourceStats.length,
    sourceStats,
    items: sliced,
  };
}

async function runSmokeTest() {
  const out = await collectTenders({ languages: ['en', 'tc'], maxRecords: 10, procurementOnly: true });
  const ok = out.sourcesOk > 0 && out.returnedCount > 0;
  console.log(
    JSON.stringify(
      {
        ok,
        ppeEvent: PPE_EVENT_NAME,
        unitPriceUsd: 0.002,
        sourcesOk: out.sourcesOk,
        sourcesTotal: out.sourcesTotal,
        totalMatched: out.totalMatched,
        returnedCount: out.returnedCount,
        sampleTitles: out.items.slice(0, 3).map((i) => ({ id: i.id, lang: i.lang, category: i.category, title: i.title })),
      },
      null,
      2
    )
  );
  if (!ok) process.exit(1);
}

async function runActor() {
  const { Actor } = await import('apify');
  await Actor.init();
  try {
    const input = (await Actor.getInput()) || {};
    const out = await collectTenders(input);

    for (const record of out.items) {
      await Actor.pushData(record);
      if (typeof Actor.charge === 'function') {
        await Actor.charge({ eventName: PPE_EVENT_NAME, count: 1 });
      }
    }

    await Actor.setValue('OUTPUT', {
      ok: out.sourcesOk > 0,
      fetchedAt: out.fetchedAt,
      attribution: out.attribution,
      totalMatched: out.totalMatched,
      returnedCount: out.returnedCount,
      sourcesOk: out.sourcesOk,
      sourcesTotal: out.sourcesTotal,
      ppeEvent: PPE_EVENT_NAME,
      unitPriceUsd: 0.002,
      liveFeedPortal: 'https://vps.chuktaiwai.com/hk-tenders/',
    });
  } finally {
    await Actor.exit();
  }
}

if (process.argv.includes('--smoke')) {
  await runSmokeTest();
} else {
  await runActor();
}
