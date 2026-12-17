# HUB Scuola · Local PDF Export

A Chromium extension for combining local PDFs, PNGs and JPEGs into one PDF. This edition packages the local-file exporter from the HUB Scuola project. It works with documents already on your computer. The toolbar also captures the currently visible reader page as a PNG.

![Local document export screen](docs/anteprima.png)

## Install

Extract the source, enable **Developer mode** at `chrome://extensions` or `edge://extensions`, and select **Load unpacked**. Choose the directory containing `manifest.json`. Click the extension toolbar icon and choose **Open PDF exporter**.

## Build a PDF

1. Select **Scegli file** for individual documents or **Scegli cartella** for a folder.
2. Review the imported items. Use numbered names such as `01-cover.jpg`, `02-chapter.pdf` and `03-notes.png` to make the intended sequence explicit.
3. Enter the output name, choose **Salva PDF**, and select where to save the result.

Folder import recognizes numbered file names and can use page images from supported export layouts. If the save control is disabled, check that the selection contains at least one supported file.

## How it works

`capture.js` uses the browser capture API after a click in the toolbar popup. `src/export-files.js` collects and sorts the inputs. `export.js` builds the output using the bundled PDF library in `lib/`. The extension requests the browser's downloads permission to save the result. The screenshot shows the original Italian interface.

## Capture a reader page

Open the reader and display the page you want. Click the extension icon and choose **Save visible page as PNG**. The image includes the visible tab viewport. To build a multi-page PDF, capture the pages you need, open the exporter and select the saved images in reading order. This flow requires no access to reader cookies or decryption keys.
