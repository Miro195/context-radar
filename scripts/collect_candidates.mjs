import assert from 'node:assert/strict';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const sourcesFile = new URL('../config/sources.example.json', import.meta.url);
const fixtureFile = new URL('../demo/sample_feed.atom', import.meta.url);
const outputDir = new URL('../output/', import.meta.url);

function decodeXml(value) {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, entity => {
      const named = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' };
      if (Object.hasOwn(named, entity)) return named[entity];
      const hex = entity.startsWith('&#x');
      const code = Number.parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
      return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    });
}

function extractTag(block, tag) {
  const match = block.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'i'));
  return match ? decodeXml(match[1]).trim() : '';
}

function plainText(value) {
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeUrl(raw, base) {
  if (!raw) return '';
  try {
    const url = new URL(raw, base);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ['fbclid', 'gclid'].includes(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch {
    return '';
  }
}

function atomLink(entry) {
  const links = (entry.match(/<link\b[^>]*>/gi) || []).map(tag => {
    const attribute = name => tag.match(new RegExp('\\s' + name + '\\s*=\\s*(["\\x27])(.*?)\\1', 'i'))?.[2];
    return { rel: attribute('rel') || 'alternate', href: attribute('href') };
  });
  const selected = links.find(link => link.rel === 'alternate' && link.href);
  return decodeXml(selected?.href || '');
}

export function parseAtomOrRss(xml, source) {
  const atom = /<feed\b/i.test(xml);
  const blocks = atom ? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) : xml.match(/<item\b[\s\S]*?<\/item>/gi);
  const items = [];
  for (const block of blocks || []) {
    const title = plainText(extractTag(block, 'title'));
    const url = normalizeUrl(atom ? atomLink(block) : extractTag(block, 'link'), source.url);
    const date = atom ? extractTag(block, 'published') || extractTag(block, 'updated')
                      : extractTag(block, 'pubDate') || extractTag(block, 'dc:date');
    if (!title || !url || !Number.isFinite(Date.parse(date))) continue;
    const body = atom ? extractTag(block, 'summary') || extractTag(block, 'content') : extractTag(block, 'description');
    items.push({ canonicalId: 'pub:' + url, sourceId: source.id, sourceName: source.name,
      title, url, publishedAt: new Date(date).toISOString(), summary: plainText(body).slice(0, 360),
      topicHint: source.topicHint });
  }
  return items;
}

export function mergeCandidates(items) {
  const byUrl = new Map();
  for (const item of items) {
    const existing = byUrl.get(item.url);
    if (!existing) byUrl.set(item.url, { ...item, sourceIds: [item.sourceId] });
    else if (!existing.sourceIds.includes(item.sourceId)) existing.sourceIds.push(item.sourceId);
  }
  return [...byUrl.values()];
}

async function collect(noNetwork) {
  const { publicSources } = JSON.parse(await readFile(sourcesFile, 'utf8'));
  const sources = noNetwork ? [{ id: 'offline-fixture', name: 'Sample release feed',
    url: 'https://example.org/', topicHint: 'agent-workflow' }] : publicSources;
  const items = [];
  const statuses = [];
  for (const source of sources) {
    try {
      let xml;
      if (noNetwork) xml = await readFile(fixtureFile, 'utf8');
      else {
        const response = await fetch(source.url, { signal: AbortSignal.timeout(12000) });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        xml = await response.text();
      }
      if (!/<(?:feed|rss|rdf:RDF)\b/i.test(xml)) throw new Error('Expected an Atom or RSS feed.');
      const parsed = parseAtomOrRss(xml, source);
      items.push(...parsed);
      statuses.push({ id: source.id, status: 'ok', entries: parsed.length });
    } catch (error) {
      statuses.push({ id: source.id, status: 'unavailable', reason: error.message });
    }
  }
  return { generatedAt: new Date().toISOString(), sources: statuses, candidates: mergeCandidates(items) };
}

async function selfTest() {
  const offline = await collect(true);
  assert.equal(offline.sources[0].entries, 3);
  assert.equal(offline.candidates.length, 2);
  assert.equal(offline.candidates[0].summary, 'Review the schema & rerun the tests.');
  const source = { id: 'rss-example', name: 'Sample RSS', url: 'https://example.org/feed' };
  const entry = '<item><title>A release</title><link>/releases/one?utm_source=rss#notes</link><pubDate>Tue, 01 Dec 2026 08:00:00 GMT</pubDate></item>';
  const rss = parseAtomOrRss('<rss>' + entry + entry.replace('01 Dec 2026', 'invalid') + '</rss>', source);
  assert.equal(rss.length, 1);
  assert.equal(rss[0].url, 'https://example.org/releases/one');
  const merged = mergeCandidates([...offline.candidates, ...rss]);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0].sourceIds, ['offline-fixture', 'rss-example']);
  assert.equal(normalizeUrl('https://example.org/report?offset=2&utm_medium=feed#top'), 'https://example.org/report?offset=2');
  assert.equal(normalizeUrl('file:///example'), '');
  console.log('PASS collection: Atom, RSS, dates, text decoding, URL normalization and cross-feed deduplication.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const flags = new Set(process.argv.slice(2));
    for (const flag of flags) {
      if (!['--dry-run', '--no-network', '--self-test'].includes(flag)) throw new Error('Unknown option: ' + flag);
    }
    if (flags.has('--self-test')) await selfTest();
    else {
      const result = await collect(flags.has('--no-network'));
      const json = JSON.stringify(result, null, 2) + '\n';
      if (flags.has('--dry-run')) process.stdout.write(json);
      if (result.sources.every(source => source.status === 'unavailable')) {
        throw new Error('No feed could be read. ' + result.sources.map(s => s.id + ': ' + s.reason).join(', '));
      }
      if (!flags.has('--dry-run')) {
        await mkdir(outputDir, { recursive: true });
        const temp = new URL(randomUUID() + '.tmp', outputDir);
        try {
          await writeFile(temp, json);
          await rename(temp, new URL('candidates.json', outputDir));
        } finally {
          await rm(temp, { force: true });
        }
        console.log('Wrote ' + result.candidates.length + ' candidates to output/candidates.json.');
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
