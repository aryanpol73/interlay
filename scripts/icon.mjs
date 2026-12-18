import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import pngToIco from 'png-to-ico'
const symbol = (await readFile('public/mark.svg', 'utf8')).replace(
  '<svg ',
  '<svg x="78" y="78" width="356" height="356" ',
)
const svg =
  '<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect x="8" y="8" width="496" height="496" rx="118" fill="#17122c" stroke="#322b49" stroke-width="8"/>' +
  symbol +
  '</svg>'
const image = sharp(Buffer.from(svg))
await image.clone().png().toFile('public/icon.png')
await writeFile(
  'public/interlay.ico',
  await pngToIco(
    await Promise.all(
      [16, 32, 48, 64, 128, 256].map((n) => image.clone().resize(n, n).png().toBuffer()),
    ),
  ),
)
