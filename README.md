# Flatbed

A free document scanner for phones and tablets. No account, no adverts, no watermark, no upload: pages are processed and stored on your own device.

**Scan**
- Finds the edges of the page live in the camera, and can take the photo by itself when the page holds still
- Modes for documents, ID cards (both sides on one A4 page at true size), passports, books (one photo becomes two pages) and QR codes
- Straightens the page, removes shadows, and keeps the true proportions of A4 and Letter
- Imports photos and PDFs, including PDFs with a password

**Edit**
- Clean, Vivid, Original, Grey and B&W looks, brightness and contrast, all changeable later because the first photo is kept
- Crop with a magnifier, rotate, reorder by dragging, move or copy pages between documents
- Pen, highlighter, text, saved signatures, black out and white out. Blacked-out words are removed from the exported file, not just covered

**Organise**
- Folders inside folders, tags, search through names and recognised text, sorting, grid or list
- Offers the first line of the text as the document name
- Merge documents, and a bin that keeps deleted ones for 30 days

**Export and convert**
- PDF, JPG, one long image, Word, Excel or plain text
- Password (AES-256), watermark and page numbers
- Two or four pages on each sheet, and printing straight from the app
- Reads text in English and Bangla. English text in the PDF can be searched and copied
- Merge PDFs, extract pages, compress, add or remove a password

**Look after**
- Back up everything to one zip file and restore it on another device
- App lock with a PIN
- Works offline

## Install

Flatbed is a web app. It needs to be served over HTTPS for the camera to work.

Tap **Install** on the home page. If the browser has no install prompt, Flatbed shows the steps:

- iPhone and iPad: open it in Safari, tap Share, then Add to Home Screen
- Android: open it in Chrome, open the menu, then Install app

## Good to know

- Scans live only in this browser on this device. Clearing the browser's data deletes them, so make a backup now and then (Settings, Back up).
- The app lock keeps other people out of the app. It does not encrypt the stored files, and neither is a backup encrypted.
- Black out hides words in exports. The first photo stays on your device, so the mark can still be undone there, and a backup includes that photo.
- Word and Excel exports contain the recognised text, not the original layout.
- The text reader (7 to 10 MB) is downloaded the first time you use it. After that it works offline.
- Bangla text can be copied or exported as a text file. It is not embedded in the PDF.
- Text recognition is meant for print. Handwriting mostly will not work.
- The camera light button appears only where the browser supports it, which usually means Android.

## Run it locally

Needs Node 20 or newer. There is nothing to install or build.

    node tools/serve.js 8080
    node --test

The service worker is left off on localhost. Open `http://localhost:8080/?sw` to try offline use.

## Licence

MIT. It includes these libraries, each under its own licence in `vendor/`:

- [tesseract.js](https://github.com/naptha/tesseract.js) and Tesseract language data, Apache License 2.0
- [PDF.js](https://github.com/mozilla/pdf.js), Apache License 2.0
- [pdf-lib](https://github.com/Hopding/pdf-lib), MIT
- [jsQR](https://github.com/cozmo/jsQR), Apache License 2.0
