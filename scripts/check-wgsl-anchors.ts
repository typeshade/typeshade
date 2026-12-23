import {
  WGSL_ATTRIBUTE_ANCHORS,
  WGSL_BUILTIN_VALUE_ANCHORS,
  WGSL_FUNCTION_ANCHORS,
  WGSL_TYPE_ANCHORS,
} from '../src/language-service/wgsl-spec/anchors.js';
import { WGSL_SPEC_URL } from '../src/language-service/ambient/reference-links.js';
import { missingAnchors } from './wgsl-spec/missing-anchors.js';

const tables = {
  WGSL_FUNCTION_ANCHORS,
  WGSL_TYPE_ANCHORS,
  WGSL_ATTRIBUTE_ANCHORS,
  WGSL_BUILTIN_VALUE_ANCHORS,
};

async function page(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
  return await response.text();
}

const total = Object.values(tables).reduce((n, table) => n + Object.keys(table).length, 0);

try {
  const missing = missingAnchors(await page(WGSL_SPEC_URL), tables);
  console.log(`${String(missing.length)} of ${String(total)} anchors are not in ${WGSL_SPEC_URL}`);
  for (const { table, name, anchor } of missing) console.log(`  ${table}.${name}: #${anchor}`);
} catch (error) {
  console.log(`The anchors were not checked: ${WGSL_SPEC_URL} was not read (${String(error)}).`);
}
