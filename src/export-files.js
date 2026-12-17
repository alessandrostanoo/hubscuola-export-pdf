globalThis.BookFiles = (() => {
  const sortNames = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
  async function fromFiles(files, folder) {
    const path = f => f.webkitRelativePath || f.name;
    const list = Array.from(files).sort((a, b) => sortNames.compare(path(a), path(b)));
    const metadata = folder && list.find(f => /^[^/]+\/metadata\.json$/i.test(path(f)));
    const pages = metadata && list.filter(f => /^[^/]+\/pages\/[^/]+\.png$/i.test(path(f)));
    let title = '';
    if (pages?.length) {
      try {
        const info = JSON.parse(await metadata.text());
        if (typeof info.title === 'string') title = info.title;
      } catch { /* I PNG sono utilizzabili anche senza metadati. */ }
    }
    let chosen = list.filter(f => /\.(pdf|png|jpe?g)$/i.test(f.name));
    let layout = '';
    if (pages?.length) {
      chosen = pages;
      layout = 'kindle-ai-export';
    } else if (folder) {
      // Strutture di output quando viene scelta la radice del progetto.
      const layouts = [
        ['schoolbook_to_pdf', /^[^/]+\/files\/[^/]+\/.+\.pdf$/i],
        ['ourbooks', /^[^/]+\/downloads\/[^/]+\/[^/]+\.pdf$/i],
        ['hub-young-downloader', /^[^/]+\/temp\/build\/[^/]+\/.+\.pdf$/i]
      ];
      for (const [name, pattern] of layouts) {
        const outputs = chosen.filter(f => pattern.test(path(f)));
        if (outputs.length) {
          chosen = outputs;
          layout = name;
          break;
        }
      }
    }
    return {
      layout,
      title: title || (folder && list.length ? path(list[0]).split('/')[0] : ''),
      items: chosen.map(file => ({
        label: path(file), format: file.name.split('.').pop().toLowerCase(),
        selected: !folder || Boolean(pages?.length) || layout === 'hub-young-downloader' || chosen.length === 1,
        read: () => file.arrayBuffer()
      }))
    };
  }
  async function build(items, title, progress) {
    if (!items.length) throw new Error('Seleziona almeno un file.');
    const doc = await PDFLib.PDFDocument.create();
    for (const [index, item] of items.entries()) {
      progress(index + 1, items.length, item.label);
      try {
        const data = await item.read();
        if (item.format === 'pdf') {
          const source = await PDFLib.PDFDocument.load(data);
          if (!source.getPageCount()) throw new Error('PDF senza pagine');
          // Per un unico documento conserva anche segnalibri, link e metadati.
          if (items.length === 1) return new Blob([data], { type: 'application/pdf' });
          for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
        } else {
          const image = item.format === 'png' ? await doc.embedPng(data) : await doc.embedJpg(data);
          doc.addPage([image.width, image.height]).drawImage(image, { x: 0, y: 0 });
        }
      } catch (err) { throw new Error(item.label + ' — ' + err.message); }
    }
    doc.setTitle(title);
    return new Blob([await doc.save()], { type: 'application/pdf' });
  }
  return { fromFiles, build };
})();
