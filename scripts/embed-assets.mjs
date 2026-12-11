// dist/ のファイルを Worker に埋め込むためのモジュール（worker/static.gen.ts）を作る。
// 静的ファイルを Worker から直接返すので、デプロイは API トークンだけで完結する。
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

const DIST = 'dist';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const type = TYPES[extname(p)];
      if (!type) throw new Error(`埋め込めない種類のファイルです: ${p}`);
      files['/' + relative(DIST, p).split('\\').join('/')] = { type, body: readFileSync(p, 'utf8') };
    }
  }
};
walk(DIST);

writeFileSync(
  'worker/static.gen.ts',
  `// 自動生成（npm run build）。編集しないでください\nexport const STATIC: Record<string, { type: string; body: string }> = ${JSON.stringify(files)};\n`,
);
console.log(`embedded ${Object.keys(files).length} files into worker/static.gen.ts`);
