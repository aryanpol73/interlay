import { readFile, readdir, writeFile } from 'node:fs/promises'
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const notices = [
  'Third-party software included in Interlay',
  'Electron and Chromium notices are distributed with the Windows runtime.',
]
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir || meta.dev || meta.optional || !meta.version) continue
  const file = (await readdir(dir)).find((n) => /^(license|licence|copying)(\.txt|\.md)?$/i.test(n))
  const notice = file ? await readFile(dir + '/' + file, 'utf8') : meta.license
  notices.push(dir.slice(13) + ' ' + meta.version + '\n' + notice)
}
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notices.join('\n\n'))
