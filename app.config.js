// Adds the Firebase file that Android push alerts need, once it exists.
// Everything else lives in app.json.
//
// - Local builds: put google-services.json (from the Firebase console) in this folder.
// - EAS builds: or upload it as a file environment variable named GOOGLE_SERVICES_JSON.
// Without it the app still builds and runs; alerts just cannot be turned on.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const local = path.join(process.cwd(), 'google-services.json');
  const file = process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync(local) ? './google-services.json' : undefined);
  if (!file) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};
