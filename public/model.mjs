export const normalize = name => name.trim().toLowerCase().replace(/\s*\/\/\s*/g, ' // ').replace(/\s+/g, ' ');

export function indexCatalog(catalog) {
  const aliases = new Map(), byId = new Map(), canonical = new Map(), printings = new Map();
  for (const c of catalog.cards) {
    byId.set(c.id, c);
    c.first = Object.values(c.sets).sort()[0];
    c.original = Object.keys(c.sets).filter(s => c.sets[s] === c.first).sort();
    for (const [set, numbers] of Object.entries(c.numbers || {})) {
      for (const number of numbers) {
        const key = set + '/' + number.toLowerCase();
        if (!printings.has(key)) printings.set(key, new Set());
        printings.get(key).add(c.id);
      }
    }
    for (const name of [c.name, ...c.faces.map(f => f.name), ...c.aliases]) {
      const key = normalize(name);
      if (!aliases.has(key)) aliases.set(key, new Set());
      aliases.get(key).add(c.id);
    }
    const key = normalize(c.name);
    if (!canonical.has(key)) canonical.set(key, new Set());
    canonical.get(key).add(c.id);
  }
  return {byId, resolve(name, edition, number) {
    const key = normalize(name);
    const ids = canonical.get(key) || aliases.get(key);
    const printed = printings.get(edition + '/' + number.toLowerCase());
    if (printed) {
      const matches = [...printed].filter(id => !ids || ids.has(id));
      if (matches.length) return matches;
    }
    if (!ids) return [];
    if (ids.size === 1) return [...ids];
    const matches = [...ids].filter(id => Object.hasOwn(byId.get(id).sets, edition));
    return matches.length === 1 ? matches : [];
  }};
}

function csvRows(input) {
  const text = input.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(value);
      if (ch !== ',') {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
        if (ch === '\r' && text[i + 1] === '\n') i++;
      }
      value = ''; closed = false;
    } else if (ch === '"' && !value && !closed) quoted = true;
    else if (ch === '"' || closed) throw Error('Unexpected character in a quoted field.');
    else value += ch;
  }
  if (quoted) throw Error('Unclosed quoted field.');
  if (value || closed || row.length) rows.push([...row, value]);
  return rows;
}

export function parseCollection(text, index) {
  const [header = [], ...rows] = csvRows(text);
  const columns = ['Count', 'Name', 'Edition', 'Collector Number'].map(label => {
    if (header.filter(h => h === label).length !== 1) throw Error('Expected one ' + label + ' column.');
    return header.indexOf(label);
  });
  const owned = new Set(), unresolved = new Set();
  for (const [i, row] of rows.entries()) {
    const [count, name, edition, number] = columns.map(n => row[n]?.trim());
    if (row.length !== header.length || !/^\d+$/.test(count) || !name) throw Error('Invalid collection row ' + (i + 2));
    if (Number(count) === 0) continue;
    const ids = index.resolve(name, edition.toLowerCase(), number);
    if (ids.length) ids.forEach(id => owned.add(id)); else unresolved.add(name);
  }
  return {owned: [...owned], unresolved: [...unresolved]};
}

export function freshState() {
  return {version: 1, owned: [], decisions: {}, positions: {}, set: '', mode: 'all', sort: 'rank', imported: null, catalogVersion: null};
}

export function validateState(s) {
  const record = obj => obj && typeof obj === 'object' && !Array.isArray(obj);
  const id = v => typeof v === 'string' && /^[\w-]+$/.test(v) && !(v in Object.prototype);
  const code = v => id(v) && /^[a-z0-9]+$/.test(v);
  if (!record(s) || s.version !== 1 || !Array.isArray(s.owned) || !s.owned.every(id) ||
      !record(s.decisions) || !Object.entries(s.decisions).every(([k,d]) => id(k) && record(d) &&
        ['like','pass'].includes(d.choice) && code(d.set) && typeof d.name === 'string' && typeof d.updatedAt === 'string') ||
      !record(s.positions) || !Object.entries(s.positions).every(([k,v]) => /^(\*|[a-z0-9]+)\/(all|new)$/.test(k) && record(v) &&
        ['rank','date'].includes(v.sort) && (v.anchor === null || id(v.anchor))) ||
      !(s.set === '' || code(s.set)) || !['all','new'].includes(s.mode) || !['rank','date'].includes(s.sort) ||
      !(s.imported === null || typeof s.imported === 'string') || !(s.catalogVersion === null || typeof s.catalogVersion === 'string'))
    throw Error('Invalid version 1 reviewer backup.');
  return s;
}

export function member(state, set, byId) {
  const names = Object.entries(state.decisions).filter(([,d]) => d.choice === 'like' && d.set === set)
    .map(([id,d]) => byId.get(id)?.name || d.name);
  return JSON.stringify(set) + ': ' + JSON.stringify([...new Set(names)].sort());
}
