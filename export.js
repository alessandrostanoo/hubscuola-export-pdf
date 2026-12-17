'use strict';
const byId = id => document.getElementById(id);
const items = [];
let busy = false;
let source;
let documentId;
const tabParam = new URLSearchParams(location.hash.slice(1)).get('tab');
const sourceTab = /^\d+$/.test(tabParam || '') ? Number(tabParam) : null;

function button(parent, label, handler) {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', handler);
  parent.append(el);
  return el;
}
function render() {
  const list = byId('items');
  list.replaceChildren();
  for (const [index, item] of items.entries()) {
    const row = document.createElement('li');
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = item.selected;
    check.onchange = () => {
      item.selected = check.checked;
      updateSaveButton();
    };
    label.append(check, ' ' + item.label);
    row.append(label);
    for (const [delta, symbol, name] of [[-1, '↑', 'Sposta su'], [1, '↓', 'Sposta giù']]) {
      const move = button(row, symbol, () => {
        const next = index + delta;
        [items[index], items[next]] = [items[next], items[index]];
        render();
      });
      move.setAttribute('aria-label', name + ' ' + item.label);
      move.disabled = !items[index + delta];
    }
    const remove = button(row, '×', () => { items.splice(index, 1); render(); });
    remove.setAttribute('aria-label', 'Rimuovi ' + item.label);
    list.append(row);
  }
  byId('empty').hidden = items.length > 0;
  updateSaveButton();
}
function updateSaveButton() {
  byId('export').disabled = busy || !items.some(item => item.selected);
}
function message(value) { byId('status').textContent = value; }
for (const id of ['files', 'folder']) {
  byId(id).addEventListener('change', async event => {
    const input = event.target;
    try {
      const result = await BookFiles.fromFiles(input.files, id === 'folder');
      if (!items.length && result.items.length) byId('filename').value = result.title || result.items[0].label.replace(/\.[^.]+$/, '');
      for (const item of result.items) items.push(item);
      render();
      const origin = result.layout ? ' da ' + result.layout : '';
      message(result.items.length ? result.items.length + ' file aggiunti' + origin + '.' : 'Nessun PDF o immagine nella selezione.');
    } catch (err) { message(err.message); }
    finally { input.value = ''; }
  });
}
byId('export').onclick = async () => {
  if (busy) return;
  busy = true;
  updateSaveButton();
  const selected = items.filter(item => item.selected);
  const name = byId('filename').value.trim() || 'Libro';
  try {
    const pdf = await BookFiles.build(selected, name, (index, total, label) =>
      message('Preparazione ' + index + ' di ' + total + ' · ' + label));
    const url = URL.createObjectURL(pdf);
    try {
      const filename = name.replace(/\.pdf$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
        .replace(/^\.+|[. ]+$/g, '').slice(0, 120) || 'Libro';
      await chrome.downloads.download({ url, filename: filename + '.pdf', saveAs: true });
      message('Download avviato.');
    } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  } catch (err) { message('Esportazione interrotta. ' + err.message); }
  finally { busy = false; updateSaveButton(); }
};

async function callSource(action, arg) {
  const target = { tabId: sourceTab, documentIds: [documentId] };
  const [response] = await chrome.scripting.executeScript({
    target, func: (op, key, value) => globalThis.BookSource.run(op, key, value),
    args: [action, source?.key || '', arg ?? null]
  });
  if (!response?.result || response.result.error) throw new Error(response?.result?.error || 'Riapri la scheda del libro.');
  return response.result.value;
}
function externalLink(link) {
  const url = new URL(link.url);
  const local = source?.platform.id === 'ourbooks' && url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || url.username || url.password) return;
  const a = document.createElement('a');
  a.href = url.href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = link.label + ' (' + link.format.toUpperCase() + ')';
  byId('original-links').append(a);
}
async function loadSource() {
  byId('reader').hidden = false;
  byId('reader-info').textContent = 'Lettura della scheda del libro…';
  try {
    const [injected] = await chrome.scripting.executeScript({
      target: { tabId: sourceTab }, files: ['src/reader-platforms.js', 'src/reader-source.js']
    });
    documentId = injected.documentId;
    source = await callSource('describe');
    byId('reader-title').textContent = source.platform.name;
    byId('filename').value = source.title || 'Libro';
    let count = 0;
    const hints = [];
    for (const link of source.links) {
      externalLink(link);
      if (link.format !== 'pdf') continue;
      items.push({
        label: link.label, format: 'pdf', selected: source.platform.id === 'thieme' || source.links.length === 1,
        async read() {
          const { id, size } = await callSource('open-pdf', link.url);
          try {
            const bytes = new Uint8Array(size);
            let offset = 0;
            while (offset < size) {
              const chunk = atob(await callSource('read-chunk', { id, offset }));
              if (!chunk.length) throw new Error('Trasferimento PDF incompleto.');
              for (let index = 0; index < chunk.length; index++) bytes[offset++] = chunk.charCodeAt(index);
            }
            return bytes;
          } finally { await callSource('close-pdf', id).catch(() => {}); }
        }
      });
      count++;
    }
    if (count) hints.push(count + ' PDF disponibili nella scheda.');
    if (source.platform.id === 'google') {
      const add = button(byId('reader-actions'), 'Aggiungi pagine caricate nell’anteprima', async () => {
        add.disabled = true;
        try {
          const pages = await callSource('google-pages');
          if (!pages.length) throw new Error('Apri l’anteprima e scorri fino alle pagine da aggiungere.');
          let added = 0;
          for (const page of pages) {
            if (items.some(item => item.googlePage === page)) continue;
            const data = await callSource('google-page', page);
            items.push({ label: 'Google Books · ' + page, format: 'png', selected: true,
              googlePage: page, read: () => data });
            added++;
          }
          message(added ? added + ' pagine aggiunte.' : 'Le pagine caricate sono già nella selezione.');
        } catch (err) { message('Acquisizione anteprima: ' + err.message); }
        finally { render(); add.disabled = false; }
      });
    }
    if (source.googleId) {
      try {
        const response = await fetch('https://www.googleapis.com/books/v1/volumes/' + encodeURIComponent(source.googleId),
          { credentials: 'omit', signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const volume = await response.json();
        if (volume.volumeInfo?.title) byId('filename').value = volume.volumeInfo.title;
        for (const format of ['pdf', 'epub']) {
          const url = volume.accessInfo?.[format]?.downloadLink;
          if (url) {
            const download = new URL(url);
            if (download.protocol === 'http:') download.protocol = 'https:';
            externalLink({ url: download.href, label: 'Scarica da Google Books', format });
          }
        }
      } catch (err) { hints.push('Catalogo Google Books non disponibile (' + err.message + ').'); }
    }
    if (source.kindle) {
      let stopping = false;
      async function capture(sequence) {
        stopping = false;
        addPage.disabled = start.disabled = true;
        stop.hidden = !sequence;
        let added = 0;
        let first = true;
        try {
          do {
            const data = await callSource('page');
            if (items.some(item => item.kindleData === data)) {
              if (!sequence || !first) throw new Error('Pagina già acquisita.');
            } else {
              const number = items.filter(item => item.kindleData).length + 1;
              items.push({ label: 'Kindle · acquisizione ' + number, format: 'png', selected: true,
                kindleData: data, read: () => data });
              added++;
              render();
              message(added + ' pagine aggiunte in questa acquisizione.');
            }
            first = false;
          } while (sequence && !stopping && await callSource('next'));
        } catch (err) { message(err.message); }
        finally { addPage.disabled = start.disabled = false; stop.hidden = true; }
      }
      const actions = byId('reader-actions');
      const addPage = button(actions, 'Aggiungi pagina corrente', () => capture(false));
      const start = button(actions, 'Acquisisci dalla pagina corrente', () => capture(true));
      const stop = button(actions, 'Ferma acquisizione', () => { stopping = true; });
      stop.hidden = true;
    }
    for (const action of source.proquest) {
      button(byId('reader-actions'), action === 'print' ? 'Stampa con ProQuest' : 'Scarica con ProQuest', async () => {
        try { await callSource('control', action); await chrome.tabs.update(sourceTab, { active: true }); }
        catch (err) { message(err.message); }
      });
    }
    if (!byId('original-links').childElementCount && !byId('reader-actions').querySelector('button:not([hidden])')) {
      hints.push('Nessuna esportazione disponibile nella pagina. Apri il libro o il suo menu PDF, poi riapri l’esportazione.');
    }
    byId('reader-info').textContent = hints.join(' ');
    render();
  } catch (err) { byId('reader-info').textContent = 'Scheda del libro non disponibile. ' + err.message; }
}
if (sourceTab !== null) loadSource();
