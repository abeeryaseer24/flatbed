# Flatbed

A free document scanner for phones and tablets. No account, no adverts, no watermark, no upload: pages are processed and stored on your own device.

- Finds the edges of the page live in the camera, and can take the photo by itself when the page holds still
- Straightens the page, removes shadows, and keeps the true proportions of A4 and Letter
- Clean, Original, Grey and B&W looks, changeable at any time because the first photo is kept
- Adjust corners by hand with a magnifier
- Reads text in English and Bangla
- Exports PDF, JPG or plain text. English text in the PDF can be searched and copied
- Works offline

## Install

Flatbed is a web app. It needs to be served over HTTPS for the camera to work.

- iPhone and iPad: open it in Safari, tap Share, then Add to Home Screen
- Android: open it in Chrome, open the menu, then Install app

## Good to know

- Scans live only in this browser on this device. Clearing the browser's data deletes them, so export what matters.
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

MIT. Text recognition uses [tesseract.js](https://github.com/naptha/tesseract.js) and Tesseract language data, under the Apache License 2.0 in `vendor/ocr/LICENSE.txt`.
