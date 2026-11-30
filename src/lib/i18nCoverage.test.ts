import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FR_DICTIONARY } from '../i18n/frDictionary';

/** Every literal passed to t('...') in src/ must have a French entry. */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.tsx?$/.test(name) && !name.endsWith('.test.ts')) out.push(path);
  }
  return out;
}

test('every t() literal has a French translation', () => {
  const missing = new Set<string>();
  const call = /\bt\(\s*(['"])((?:\\.|(?!\1).)+)\1/g;
  for (const file of walk(join(process.cwd(), 'src'))) {
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(call)) {
      const key = match[2].replace(/\\(['"\\])/g, '$1');
      if (!(key in FR_DICTIONARY)) missing.add(`${key}  (${file.replace(process.cwd(), '')})`);
    }
  }
  assert.deepEqual([...missing], [], `Missing FR entries:\n${[...missing].join('\n')}`);
});
