// Walks the doctor pages in Sinhala and Tamil. No line may be an English text that has a translation, or show an unfilled {0}.
import fs from 'node:fs';
import path from 'node:path';
import { open, sleep } from './app.mjs';

const strings = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../src/i18n/strings.json'), 'utf8'));
const LANGUAGES = ['si', 'ta'];

async function walk(lang) {
  const a = await open({ lang });
  const t = (key, ...values) => {
    if (!strings[key]) throw new Error(`Not in strings.json: ${key}`);
    return values.reduce((s, x, i) => s.replace(`{${i}}`, x), strings[key][lang]);
  };
  const starts = (s) => new RegExp('^' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const back = async (times) => {
    for (let i = 0; i < times; i++) {
      a.w.history.back();
      await sleep(600);
    }
  };
  const wrong = [];
  const look = async (page) => {
    await sleep(500);
    for (const line of new Set(a.text().split('\n'))) {
      const untranslated = strings[line] && strings[line][lang] !== line;
      if (untranslated || /\{\d\}/.test(line)) wrong.push(`${lang}, ${page}: ${line}`);
    }
  };

  await a.tap(t('Skip the introduction'));
  await a.tap(t('As a family'));
  await a.see(t('See a doctor'));
  await look('home');
  await a.tap(new RegExp(t('Leave home at {0}').replace('{0}', '.*')));
  await a.see(t('Before you'));
  await look('visit');
  await back(1);
  await a.tap(t('See all doctors'));
  await a.see(t('Doctors with their own clinics'));
  await look('doctors');
  await a.tap(/Dr\. Ravi Sample/);
  await a.see(t('All numbers are taken'));
  await look('doctor');
  await a.tap(/Sample Hill Clinic, .*12/);
  await a.tap(t('Take number {0}', '12'));
  await look('take a number');
  await back(2);
  await a.tap(starts(t('I already have a number')));
  await a.see(t('Hospital or clinic'));
  await look('number from elsewhere');
  await back(2);
  await a.tap(t('Profile'));
  await a.tap(starts(t('For doctors: my clinic')));
  await look('for doctors');
  await a.tap(t('Open a sample clinic'));
  await look('my clinic');
  await a.tap(/My Sample Clinic · .*6/);
  await a.see(t('The doctor is not here yet.'));
  await a.tap(t('The doctor is here'));
  await look('running the line');
  if (a.errors.length) wrong.push(`${lang}, console: ${a.errors[0]}`);
  return wrong;
}

export async function languages() {
  const wrong = (await Promise.all(LANGUAGES.map(walk))).flat();
  if (wrong.length) throw new Error(wrong.join('\n'));
}
