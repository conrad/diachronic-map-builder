/** pnpm schema: regenerates map.schema.json from src/core/schema.ts. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { mapJsonSchema } from '../src/core/schema.ts';
import { ROOT } from './lib.ts';

writeFileSync(join(ROOT, 'map.schema.json'), `${JSON.stringify(mapJsonSchema(), null, 2)}\n`);
