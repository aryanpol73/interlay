import { downloadArtifact } from '@electron/get'
import { extract } from '@electron-internal/extract-zip'
import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile, rename, cp, mkdtemp } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { finished } from 'node:stream/promises'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { ZipArchive } from 'archiver'
import { NtExecutable, NtExecutableResource, Data, Resource } from 'resedit'
const require = createRequire(import.meta.url)
const meta = require('../package.json')
const version = require('electron/package.json').version
const checksums = require('electron/checksums.json')
const runtime = await downloadArtifact({
  version,
  artifactName: 'electron',
  platform: 'win32',
  arch: 'x64',
  checksums,
})
const sha = async (file) =>
  createHash('sha256')
    .update(await readFile(file))
    .digest('hex')
if ((await sha(runtime)) !== checksums['electron-v' + version + '-win32-x64.zip'])
  throw Error('Wrong Electron checksum')
await mkdir('out', { recursive: true })
const root = await mkdtemp(resolve('out/win32-'))
await extract(runtime, { dir: root })
const dir = join(root, 'resources/app')
await mkdir(dir, { recursive: true })
for (const src of ['dist', 'build', 'LICENSE', 'README.md'])
  await cp(src, join(dir, src), { recursive: true })
const { name, main, author, description, license } = meta
await writeFile(
  join(dir, 'package.json'),
  JSON.stringify({
    name,
    productName: 'Interlay',
    main,
    version: meta.version,
    author,
    description,
    license,
  }),
)
const exePath = join(root, 'electron.exe')
const exe = NtExecutable.from(await readFile(exePath), { ignoreCert: true })
const res = NtExecutableResource.from(exe)
const icons = Data.IconFile.from(await readFile('public/interlay.ico'))
const group = Resource.IconGroupEntry.fromEntries(res.entries)[0]
Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  group.id,
  group.lang,
  icons.icons.map((i) => i.data),
)
const vi = Resource.VersionInfo.fromEntries(res.entries)[0]
vi.setFileVersion(meta.version + '.0', 1033)
vi.setProductVersion(meta.version + '.0', 1033)
vi.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    FileDescription: 'Interlay',
    ProductName: 'Interlay',
    CompanyName: author,
    OriginalFilename: 'Interlay.exe',
    InternalName: 'Interlay',
  },
)
vi.outputToResourceEntries(res.entries)
res.outputResource(exe)
await writeFile(exePath, Buffer.from(exe.generate()))
await rename(exePath, join(root, 'Interlay.exe'))
const path = 'out/Interlay-' + meta.version + '-win-x64.zip'
const zip = new ZipArchive({ zlib: { level: 6 } })
const stream = createWriteStream(path)
zip.pipe(stream)
zip.directory(root, 'Interlay')
await zip.finalize()
await finished(stream)
const checksum = await sha(path)
await writeFile(path + '.sha256', checksum + '  ' + path.slice(4) + '\n')
console.log(path, checksum)
