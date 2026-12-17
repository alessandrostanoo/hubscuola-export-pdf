const capture = document.getElementById('capture');
capture.addEventListener('click', async () => {
  capture.disabled = true;
  const status = document.getElementById('status');
  try {
    const current = await chrome.windows.getCurrent();
    const url = await chrome.tabs.captureVisibleTab(current.id, { format: 'png' });
    await chrome.downloads.download({ url, filename: 'reader-page.png', saveAs: true });
    status.textContent = 'Page sent to downloads.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    capture.disabled = false;
  }
});
document.getElementById('export').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('export.html') });
});
