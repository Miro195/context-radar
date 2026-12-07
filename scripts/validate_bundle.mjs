import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function exactKeys(value, label, keys) {
  check(value && typeof value === 'object' && !Array.isArray(value), label + ' must be an object.');
  check(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)),
    label + ' must contain exactly these fields: ' + keys.join(', '));
}

function stringLength(value, label, min, max) {
  check(typeof value === 'string' && [...value.trim()].length >= min && [...value].length <= max,
    label + ' must contain ' + min + ' to ' + max + ' characters.');
}

function integer(value, label, min, max) {
  check(Number.isSafeInteger(value) && value >= min && value <= max, label + ' is outside the permitted integer range.');
}

function list(value, label, max) {
  check(Array.isArray(value) && value.length <= max, label + ' must be an array with at most ' + max + ' entries.');
}

function date(value, label) {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, label + ' must be a calendar date.');
}

function timestamp(value, label) {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value)), label + ' must be an ISO timestamp with a time zone.');
  date(value.slice(0, 10), label);
}

function validateItem(item, index, topics) {
  const name = 'edition.items[' + index + ']';
  const fields = ['id', 'title', 'kind', 'topicId', 'topicLabel', 'whatIsNew', 'whyNow',
    'verdict', 'nextStep', 'sourceUrl', 'sourceName', 'publishedDate'];
  exactKeys(item, name, [...fields, 'tags']);
  for (const key of fields) stringLength(item[key], name + '.' + key, 1, 2000);
  check(['work', 'wildcard'].includes(item.kind), name + '.kind must be work or wildcard.');
  check(['try', 'watch', 'explore'].includes(item.verdict), name + '.verdict must be try, watch or explore.');
  check(topics.get(item.topicId) === item.topicLabel, name + ' must reference a profile topic.');
  const url = URL.canParse(item.sourceUrl) && new URL(item.sourceUrl);
  check(url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password, name + ' needs a public web link.');
  date(item.publishedDate, name + '.publishedDate');
  list(item.tags, name + '.tags', 8);
  for (const tag of item.tags) stringLength(tag, name + '.tags', 1, 64);
}

export function validateBundle(bundle) {
  exactKeys(bundle, 'bundle', ['profile', 'edition']);
  const { profile, edition } = bundle;
  exactKeys(profile, 'profile', ['schemaVersion', 'updatedAt', 'mixRatio', 'latestEditionId', 'lastFootprintSummary', 'topics']);
  check(profile.schemaVersion === 1, 'Expected profile schema version 1.');
  timestamp(profile.updatedAt, 'profile.updatedAt');
  stringLength(profile.lastFootprintSummary, 'profile.lastFootprintSummary', 0, 4000);
  exactKeys(profile.mixRatio, 'profile.mixRatio', ['workPercent', 'wildcardPercent']);
  const { workPercent, wildcardPercent } = profile.mixRatio;
  integer(workPercent, 'workPercent', 0, 100);
  integer(wildcardPercent, 'wildcardPercent', 0, 100);
  check(workPercent + wildcardPercent === 100, 'Profile percentages must add up to 100.');
  list(profile.topics, 'profile.topics', 40);
  const topics = new Map();
  for (const topic of profile.topics) {
    exactKeys(topic, 'topic', ['id', 'label']);
    stringLength(topic.id, 'topic.id', 1, 64);
    stringLength(topic.label, 'topic.label', 1, 120);
    check(!topics.has(topic.id), 'Duplicate topic ID.');
    topics.set(topic.id, topic.label);
  }

  exactKeys(edition, 'edition', ['schemaVersion', 'id', 'publishedAt', 'windowDays', 'footprintSummary', 'mixActual', 'items']);
  check(edition.schemaVersion === 1, 'Expected edition schema version 1.');
  check(typeof edition.id === 'string' && /^\d{4}-\d{2}-\d{2}(?:-\d{2})?$/.test(edition.id), 'Invalid edition ID.');
  date(edition.id.slice(0, 10), 'edition.id');
  check(profile.latestEditionId === edition.id, 'The profile must point to this edition.');
  timestamp(edition.publishedAt, 'edition.publishedAt');
  stringLength(edition.footprintSummary, 'edition.footprintSummary', 0, 3000);
  exactKeys(edition.windowDays, 'edition.windowDays', ['hot', 'warm']);
  integer(edition.windowDays.hot, 'windowDays.hot', 1, 365);
  integer(edition.windowDays.warm, 'windowDays.warm', edition.windowDays.hot, 365);
  exactKeys(edition.mixActual, 'edition.mixActual', ['workCount', 'wildcardCount']);
  list(edition.items, 'edition.items', 25);
  edition.items.forEach((item, index) => validateItem(item, index, topics));
  check(new Set(edition.items.map(item => item.id)).size === edition.items.length, 'Duplicate card ID.');
  for (const kind of ['work', 'wildcard']) {
    check(edition.mixActual[kind + 'Count'] === edition.items.filter(item => item.kind === kind).length,
      'Declared ' + kind + ' count must match the cards.');
  }
}

async function selfTest() {
  const read = path => readFile(new URL(path, import.meta.url), 'utf8');
  const sample = JSON.parse(await read('../demo/sample_edition.json'));
  validateBundle(sample);
  assert.deepEqual(sample.profile, JSON.parse(await read('../config/profile.example.json')));
  const html = await read('../demo/index.html');
  const embedded = html.match(/<script type="application\/json" id="offline-edition">([\s\S]*?)<\/script>/);
  assert.deepEqual(JSON.parse(embedded[1]), sample);
  const invalidCases = [
    bundle => { delete bundle.edition.items[0].whyNow; },
    bundle => { bundle.edition.items[0].nextStep = ' '; },
    bundle => { bundle.edition.items[0].sourceUrl = 'file:///example'; },
    bundle => { bundle.edition.items[0].verdict = 'unknown'; },
    bundle => { bundle.edition.items[0].publishedDate = '2026-02-31'; },
    bundle => { bundle.edition.items[0].id = bundle.edition.items[1].id; },
    bundle => { bundle.edition.mixActual.workCount++; },
    bundle => { bundle.profile.mixRatio.workPercent--; },
    bundle => { bundle.profile.latestEditionId = '2026-12-02'; }
  ];
  for (const change of invalidCases) {
    const invalid = structuredClone(sample);
    change(invalid);
    assert.throws(() => validateBundle(invalid));
  }
  console.log('PASS validation: sample, profile, offline copy and nine invalid bundles.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [arg, ...rest] = process.argv.slice(2);
    check(arg && !rest.length, 'Usage: node scripts/validate_bundle.mjs <bundle.json> | --self-test');
    if (arg === '--self-test') await selfTest();
    else {
      const bundle = JSON.parse((await readFile(arg, 'utf8')).replace(/^\uFEFF/, ''));
      validateBundle(bundle);
      console.log('PASS edition ' + bundle.edition.id + ': ' + bundle.edition.mixActual.workCount +
        ' work cards and ' + bundle.edition.mixActual.wildcardCount + ' wildcards.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
