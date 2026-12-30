// Stands in for the sample data (demo.ts, demo-doctors.ts, demo-pharmacy.ts) in every build that has a database:
// see metro.config.js. None of this is ever used there, because isDemo is false. It only has to exist.
// A new export of one of those files that the app uses needs a line here; scripts/check-no-demo.mjs says so.
const nothing = () => {};

export const createDemoClient = (): never => {
  throw new Error('This build has no sample data.');
};
export const demoFailNext = nothing;
export const demoLocationTick = nothing;
export const demoSignIn = nothing;
export const onDemoChange = () => nothing;
export const openSampleCounter = nothing;
export const openSampleDesk = nothing;
export const rememberDemoFile = nothing;
