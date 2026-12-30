// Two things the usual settings don't do:
//
// 1. An app that has a database carries no sample data. demo.ts, demo-doctors.ts and demo-pharmacy.ts hold
//    made-up families, carers, doctors and pharmacies for trying the app without one. With the two Supabase
//    values set (.env.local, or the settings of EAS or the web host), src/lib/no-demo.ts takes their place,
//    so nobody who installs Lotus Link can ever get to see them, and the app is smaller.
// 2. A build for the stores without those values stops, instead of making an app that shows sample data.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const live = !!(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
if (!live && process.env.EAS_BUILD && process.env.DEMO !== '1') {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are not set for this build, so the app would only show sample data. ' +
      'Add both to the environment of this build profile on expo.dev (Project settings, Environment variables), then build again.'
  );
}

const config = getDefaultConfig(__dirname);
if (live) {
  const lib = path.join(__dirname, 'src', 'lib');
  const samples = new Set(['demo.ts', 'demo-doctors.ts', 'demo-pharmacy.ts'].map((f) => path.join(lib, f)));
  const usual = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    const found = (usual ?? context.resolveRequest)(context, name, platform);
    return found.type === 'sourceFile' && samples.has(found.filePath) ? { type: 'sourceFile', filePath: path.join(lib, 'no-demo.ts') } : found;
  };
}

module.exports = config;
