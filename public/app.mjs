import {freshState, indexCatalog, member, parseCollection, validateState} from './model.mjs';

const el = id => document.getElementById(id);
const say = text => { el('status').textContent = text; };
const viewKey = () => (state.set || '*') + '/' + state.mode;
let catalog, index, db, state, revision, history = [], queue = [], cursor = 0, face = 0;
let sorted = {}, busy = false;

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function persist() {
  const tx = db.transaction('review', 'readwrite');
  const store = tx.objectStore('review');
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || Error('Progress changed in another tab. Reload this page.'));
    tx.onerror = () => reject(tx.error);
  });
  const check = store.get('revision');
  check.onsuccess = () => {
    if ((check.result || 0) !== revision) { tx.abort(); return; }
    store.put(state, 'state');
    store.put(revision + 1, 'revision');
  };
  await done;
  revision++;
}

function rebuild() {
  const owned = new Set(state.owned);
  queue = sorted[state.sort].filter(c => !owned.has(c.id) && !Object.hasOwn(state.decisions,c.id) &&
    (!state.set || (Object.hasOwn(c.sets,state.set) && (state.mode !== 'new' || c.original.includes(state.set)))));
  cursor = Math.max(0,queue.findIndex(c => c.id === state.positions[viewKey()]?.anchor));
  face = 0;
}

function draw() {
  for (const id of ['set','mode','sort']) el(id).value = state[id];
  el('mode').disabled = !state.set;
  const c = queue[cursor];
  el('remaining').textContent = queue.length.toLocaleString() + ' remaining';
  el('card').hidden = !c; el('empty').hidden = !!c;
  for (const id of ['like','pass','skip']) el(id).disabled = !c;
  el('undo').disabled = !history.length;
  if (c) {
    const f = c.faces[face];
    el('name').textContent = f.name; el('rules').textContent = f.text; el('type').textContent = f.type;
    el('meta').textContent = catalog.sets[c.original[0]] + ' · ' + c.first + ' · ' + (c.rank ? 'EDHREC #' + c.rank : 'Unranked');
    el('art').hidden = !f.image;
    if (f.image) { el('art').src = f.image; el('art').alt = f.name; } else el('art').removeAttribute('src');
    el('flip').hidden = c.faces.length < 2;
  }
  el('handoff').hidden = !state.set;
  if (state.set) {
    el('member').value = member(state, state.set, index.byId);
    el('example').textContent = '{\n  "card_list": ["Sol Ring"],\n  "reviewed_set_likes": {\n    ' + el('member').value + '\n  }\n}';
  }
  el('imported').textContent = state.imported ? state.owned.length + ' owned identities · imported ' + new Date(state.imported).toLocaleDateString() : 'Choose a local collection to exclude owned cards.';
}

// Disable further mutations if a disk write fails. Reload recovers the last committed state.
async function change(action) {
  if (busy || !db || el('controls').disabled) return;
  busy = true;
  el("controls").disabled = true;
  try {
    action();
    state.positions[viewKey()] = {sort: state.sort, anchor: queue[cursor]?.id || null};
    state.catalogVersion = catalog.version;
    await persist();
    draw();
    el("controls").disabled = false;
  } catch (error) {
    el('controls').disabled = true;
    say('Could not save progress. Reload before continuing. ' + error.message);
  } finally { busy = false; }
}

function decide(choice) {
  const c = queue[cursor];
  if (!c) return;
  return change(() => {
    history.push({id: c.id, key: viewKey(), choice});
    if (choice === 'skip') cursor = (cursor + 1) % queue.length;
    else {
      state.decisions[c.id] = {choice, name: c.name, set: state.set || c.original[0], updatedAt: new Date().toISOString()};
      queue.splice(cursor, 1);
      if (cursor >= queue.length) cursor = 0;
    }
    face = 0;
  });
}

async function init() {
  const response = await fetch('./catalog.json');
  if (!response.ok) throw Error('Catalog is unavailable (' + response.status + ').');
  catalog = await response.json();
  index = indexCatalog(catalog);
  const byName = (a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  sorted.rank = [...catalog.cards].sort((a,b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byName(a,b));
  sorted.date = [...catalog.cards].sort((a,b) => b.first.localeCompare(a.first) || byName(a,b));
  const releaseDates = catalog.setReleaseDates || {};
  const sets = Object.entries(catalog.sets).sort(([codeA, nameA], [codeB, nameB]) =>
    (releaseDates[codeB] || '').localeCompare(releaseDates[codeA] || '') ||
    nameA.localeCompare(nameB) || codeA.localeCompare(codeB));
  for (const [code,name] of sets)
    el('set').add(new Option(name + ' (' + code.toUpperCase() + ')', code));
  const opening = indexedDB.open('card-swipe-setbook', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('review');
  db = await request(opening);
  const store = db.transaction('review').objectStore('review');
  const [saved, rev] = await Promise.all([request(store.get('state')),request(store.get('revision'))]);
  revision = rev || 0;
  state = saved ? validateState(saved) : freshState();
  if (!Object.hasOwn(catalog.sets,state.set)) state.set = '';
  rebuild(); draw(); el('controls').disabled = false;
  say('Catalog updated ' + catalog.version.slice(0,10) + ' · ' + catalog.cards.length.toLocaleString() + ' unique cards');
}

for (const id of ['set','mode','sort']) el(id).onchange = () => change(() => {
  state[id] = el(id).value;
  if (!state.set) state.mode = 'all';
  if (id !== 'sort') state.sort = state.positions[viewKey()]?.sort || state.sort;
  history = []; rebuild();
});
for (const id of ['like','pass','skip']) el(id).onclick = () => decide(id);
el('flip').onclick = () => {
  if (busy || !queue[cursor]) return;
  face = (face + 1) % queue[cursor].faces.length;
  draw();
};
el('undo').onclick = () => change(() => {
  const last = history.pop();
  if (last.choice !== 'skip') delete state.decisions[last.id];
  state.positions[last.key] = {sort:state.sort, anchor:last.id}; rebuild();
});
let start;
el('card').onpointerdown = e => { if (e.target.tagName !== 'BUTTON') start = [e.clientX, e.clientY]; };
el('card').onpointercancel = () => { start = null; };
el('card').onpointerup = e => {
  if (start && Math.abs(e.clientX-start[0]) > 65 && Math.abs(e.clientY-start[1]) < 55)
    decide(e.clientX > start[0] ? 'like' : 'pass');
  start = null;
};
el('art').draggable = false;

for (const id of ['csv','restore']) el(id).onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file || !state || busy || el('controls').disabled) return;
  try {
    const text = await file.text();
    if (id === 'csv') {
      const parsed = parseCollection(text,index);
      if (parsed.unresolved.length || (!parsed.owned.length && state.owned.length)) {
        const warning = parsed.unresolved.length ? 'Unresolved names: ' + parsed.unresolved.join(', ') : 'No owned cards found.';
        if (!confirm(warning + '\nReplace ownership with ' + parsed.owned.length + ' matched identities?')) {
          say('Import canceled. Previous collection retained.'); return;
        }
      }
      await change(() => {
        state.owned = parsed.owned; state.imported = new Date().toISOString();
        history = []; rebuild();
        say('Imported ' + parsed.owned.length + ' owned identities.' + (parsed.unresolved.length ? '\nUnresolved: ' + parsed.unresolved.join(', ') : ''));
      });
    } else {
      const restored = validateState(JSON.parse(text));
      if (!confirm('Replace local progress and collection with this backup?')) return;
      await change(() => {
        state = restored; history = [];
        if (!Object.hasOwn(catalog.sets,state.set)) state.set = '';
        rebuild(); say('Progress restored.');
      });
    }
  } catch (error) { say('Import failed. Previous data retained. ' + error.message); }
};
el('backup').onclick = () => {
  if (!state || busy || el('controls').disabled) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(state)], {type:'application/json'}));
  const link = document.createElement('a'); link.href=url; link.download='setbook-progress.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
};
el('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(el('member').value); say('Copied the ' + state.set.toUpperCase() + ' entry.'); }
  catch { el('member').select(); say('Select Copy to copy this set entry.'); }
};
init().catch(error => say('Reviewer could not load. ' + error.message));
