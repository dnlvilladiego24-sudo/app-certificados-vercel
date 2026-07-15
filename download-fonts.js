const fs = require('fs');
const https = require('https');
const path = require('path');

const fonts = [
  { name: 'Bodoni.ttf', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/bodonimoda/BodoniModa%5Bopsz%2Cwght%5D.ttf' },
  { name: 'Montserrat.ttf', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/montserrat/Montserrat%5Bwght%5D.ttf' },
  { name: 'GreatVibes.ttf', url: 'https://raw.githubusercontent.com/google/fonts/main/ofl/greatvibes/GreatVibes-Regular.ttf' }
];

const download = (url, dest) => {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (response) => {
      if (response.statusCode === 302 || response.statusCode === 301) {
        download(response.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
};

async function run() {
  for (const font of fonts) {
    const dest = path.join(__dirname, 'public', 'fonts', font.name);
    console.log('Downloading', font.name);
    await download(font.url, dest);
    console.log('Saved', font.name);
  }
}

run();
