#!/usr/bin/env node
/**
 * 重新生成中文展示字子集（public/fonts/noto-sans-sc-{700,900}.woff2）
 *
 * 展示字只用于标题级文字（--font-display）。本脚本从 index.html 里把这些元素的
 * 文字抽出来，向字体服务请求对应的子集，覆盖 public/fonts/ 下两个文件。
 *
 * 用法：node scripts/update-display-font.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const html = readFileSync(resolve(root, 'index.html'), 'utf8')

// 展示字会落在这些元素里：标题、强调字、引用，以及带以下类名的元素
const BLOCK_RE = /<(h1|h2|h3|strong|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/g
const CLASS_RE = /<(\w+)[^>]*class="[^"]*\b(hero__tag|vision__quote|about__promise|nav__name|footer__brand|boot__word|dial__glyph)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/g
const MENU_RE = /<nav class="menu__nav"[^>]*>([\s\S]*?)<\/nav>/g

const chunks = []
for (const re of [BLOCK_RE, CLASS_RE, MENU_RE]) {
  for (const m of html.matchAll(re)) chunks.push(m.at(-1))
}
// 拉丁字母由 Archivo 承担，这里只取非 ASCII 字符
const text = [...new Set(chunks.join('').replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ''))]
  .filter((ch) => ch.codePointAt(0) > 0x7f && /\S/.test(ch))
  .join('')

if (!text) {
  console.error('没有抽取到展示字，请检查 index.html 的标题结构')
  process.exit(1)
}

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
// 用 Google Fonts 的 text= 接口：一次请求返回按字定制的单个子集文件。
// （自托管镜像会按 unicode-range 分片返回多个文件，不适合这里的“单文件子集”用法。）
const CSS_URL = 'https://fonts.googleapis.com/css2'

// 校验返回的子集确实覆盖了全部展示字
function coversAll(css) {
  const ranges = [...css.matchAll(/unicode-range:\s*([^;]+);/g)].flatMap((m) =>
    m[1].split(',').map((r) => r.trim().replace(/^U\+/i, '')),
  )
  const inRange = (cp, r) => {
    const [a, b = a] = r.split('-').map((x) => parseInt(x, 16))
    return cp >= a && cp <= b
  }
  return [...text].every((ch) => ranges.some((r) => inRange(ch.codePointAt(0), r)))
}

console.log(`展示字 ${text.length} 个：${text}`)
for (const weight of [700, 900]) {
  const url = `${CSS_URL}?family=Noto+Sans+SC:wght@${weight}&text=${encodeURIComponent(text)}&display=swap`
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`字体服务返回 HTTP ${res.status}`)
  const css = await res.text()
  const urls = [...css.matchAll(/url\((https:\/\/[^)]+)\)/g)].map((m) => m[1])
  if (urls.length !== 1) throw new Error(`权重 ${weight} 返回了 ${urls.length} 个字体文件，预期 1 个`)
  if (!coversAll(css)) throw new Error(`权重 ${weight} 的子集没有覆盖全部展示字`)
  const buf = Buffer.from(await (await fetch(urls[0], { headers: { 'User-Agent': UA } })).arrayBuffer())
  const out = resolve(root, `public/fonts/noto-sans-sc-${weight}.woff2`)
  writeFileSync(out, buf)
  console.log(`noto-sans-sc-${weight}.woff2  ${(buf.length / 1024).toFixed(1)} KB  ← ${urls[0].split('/')[2]}`)
}
