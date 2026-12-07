'use strict';

const $ = selector => document.querySelector(selector);
const votesKey = 'context-radar.feedback.v1';
let bundle;
let filter = 'all';
let feedback = {};
try {
  const stored = JSON.parse(localStorage.getItem(votesKey));
  if (stored && typeof stored === 'object' && !Array.isArray(stored)) feedback = stored;
} catch {
  // A restricted browser can still keep feedback for the open session.
}

function record(item) {
  return feedback[bundle.edition.id + '/' + item.id] || {};
}

function matches(item) {
  const query = $('#query').value.trim().toLowerCase();
  const text = [item.title, item.topicLabel, item.whatIsNew, item.whyNow, item.nextStep, item.sourceName, ...item.tags].join(' ');
  return (filter === 'all' || filter === item.kind || (filter === 'try' && item.verdict === 'try') ||
    (filter === 'saved' && record(item).saved)) && text.toLowerCase().includes(query);
}

function card(item) {
  const node = $('#card').content.firstElementChild.cloneNode(true);
  node.dataset.kind = item.kind;
  node.dataset.id = item.id;
  const put = (selector, value) => { node.querySelector(selector).textContent = value; };
  const verdict = { try: 'Try now', watch: 'Follow', explore: 'Explore' }[item.verdict];
  put('.kind', item.kind === 'work' ? 'Work' : 'Wildcard');
  put('.topic', item.topicLabel + ' · ' + verdict);
  put('h3', item.title);
  put('.news', item.whatIsNew);
  put('.why', item.whyNow);
  put('.next', item.nextStep);
  put('.tags', item.tags.map(tag => '#' + tag).join('  '));
  const link = node.querySelector('.source');
  link.textContent = item.sourceName + ' ↗';
  const url = new URL(item.sourceUrl);
  if (['http:', 'https:'].includes(url.protocol)) link.href = url.href;

  const state = record(item);
  for (const button of node.querySelectorAll('[data-action]')) {
    const action = button.dataset.action;
    button.setAttribute('aria-pressed', String(action === 'save' ? Boolean(state.saved) : state.vote === action));
    button.addEventListener('click', () => {
      const updated = { ...record(item) };
      if (action === 'save') updated.saved = !updated.saved;
      else updated.vote = updated.vote === action ? null : action;
      feedback[bundle.edition.id + '/' + item.id] = updated;
      try {
        localStorage.setItem(votesKey, JSON.stringify(feedback));
      } catch {
        $('#storage-status').hidden = false;
        $('#storage-status').textContent = 'Browser storage is unavailable. Feedback will last for this session.';
      }
      render();
      const nextNode = [...$('#cards').children].find(article => article.dataset.id === item.id);
      (nextNode?.querySelector('[data-action="' + action + '"]') || $('#filters [aria-pressed="true"]')).focus();
    });
  }
  return node;
}

function render() {
  const items = bundle.edition.items.filter(matches);
  $('#cards').replaceChildren(...items.map(card));
  $('#result-count').textContent = items.length + (items.length === 1 ? ' card' : ' cards');
  $('#empty').hidden = Boolean(items.length);
  $('#empty').textContent = filter === 'saved' && !$('#query').value
    ? 'No saved cards yet. Use the star on any card to keep it here.' : 'No cards match this view. Try another filter or search.';
}

async function start() {
  bundle = JSON.parse($('#offline-edition').textContent);
  if (location.protocol !== 'file:') {
    try {
      const response = await fetch('sample_edition.json');
      if (response.ok) {
        const fetched = await response.json();
        if (fetched?.profile?.topics && Array.isArray(fetched.edition?.items)) bundle = fetched;
      }
    } catch {
      // The embedded edition also supports offline viewing.
    }
  }
  const { profile, edition } = bundle;
  $('#edition-date').dateTime = edition.publishedAt;
  $('#edition-date').textContent = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(edition.publishedAt));
  $('#edition-summary').textContent = edition.footprintSummary;
  $('#profile-summary').textContent = profile.lastFootprintSummary;
  $('#mix').textContent = 'Target mix · ' + profile.mixRatio.workPercent + '% active work / ' + profile.mixRatio.wildcardPercent + '% wildcards';
  for (const topic of profile.topics) {
    const li = document.createElement('li');
    li.textContent = topic.label;
    $('#topics').append(li);
  }
  for (const button of $('#filters').children) {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      for (const peer of $('#filters').children) peer.setAttribute('aria-pressed', String(peer === button));
      render();
    });
  }
  $('#query').addEventListener('input', render);
  render();
}

start();
