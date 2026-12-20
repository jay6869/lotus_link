// Everything else lives in app.json. This file only adds settings that depend on the build:
//
// - Android push alerts need the Firebase file once it exists.
//   Local builds: put google-services.json (from the Firebase console) in this folder.
//   EAS builds: or upload it as a file environment variable named GOOGLE_SERVICES_JSON.
//   Without it the app still builds and runs; alerts just cannot be turned on.
// - The website build (npm run build:site) serves the web app under /app, next to the homepage.
//   It sets WEB_BASE_URL=/app, which becomes Expo's experiments.baseUrl. Phone builds ignore it.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  let out = config;
  const local = path.join(process.cwd(), 'google-services.json');
  const file = process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? './google-services.json' : undefined);
  if (file) out = { ...out, android: { ...out.android, googleServicesFile: file } };
  const base = process.env.WEB_BASE_URL;
  if (base) out = { ...out, experiments: { ...out.experiments, baseUrl: base } };
  return out;
};
