import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { xhsExport } from './md2/packages/cli/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const settings = JSON.parse(readFileSync(resolve(root, 'publishing-settings.json'), 'utf8')).xiaohongshu;
const [input, output] = process.argv.slice(2);
const cardHeight = Number(process.env.XHS_CARD_HEIGHT || 720);
if (!input || !output) throw new Error('Usage: node tools/render-xhs.mjs input.md output-directory');
mkdirSync(output, { recursive: true });
const { template, templateName, description, ...style } = settings;
const result = await xhsExport({ file: resolve(input) }, {
  fontSize: 16.5,
  lineHeight: 1.58,
  paragraphSpacing: 0.65,
  ...style,
  outDir: resolve(output),
  cover: false,
  hrPageBreak: false,
  customCss: `.xhs-card{height:${cardHeight}px}.md2{letter-spacing:0}.md2 hr{margin:12px 0;opacity:.28;border:none;border-top:1px solid currentColor}.md2 figure,.md2 pre,.md2 table,.md2 blockquote,.md2 li,.md2 .katex-display{break-inside:avoid}.md2 h2,.md2 h3{break-after:avoid}.md2 table{font-size:14px;width:100%;table-layout:fixed}.md2 td,.md2 th{padding:7px 5px}.md2 th:first-child,.md2 td:first-child{text-align:left}.md2 figcaption{font-style:normal}.md2 pre{font-size:13px;line-height:1.45}.md2 pre code{font-size:13px;line-height:inherit}.md2 h1{font-size:28px;letter-spacing:.03em;margin-bottom:.5em}.md2 h2{font-size:22px;letter-spacing:.03em}.md2 h3{font-size:19px;margin-top:.8em}.md2 p{overflow-wrap:anywhere}.md2 img{max-height:310px;object-fit:contain}`,
});
writeFileSync(resolve(output, 'manifest.json'), JSON.stringify({template, templateName, ...result}, null, 2));
console.log(JSON.stringify({template, templateName, files: result.files, text: result.text, warnings: result.warnings}, null, 2));
process.exit(0);
