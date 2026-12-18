import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { screen } from 'electron'
import type { Win } from '../shared/bridge'
export async function nativeWindows(action: string, handle?: string): Promise<Win[]> {
  if (process.platform !== 'win32') throw Error('Windows only')
  const output = async (code: string) =>
    (
      await promisify(execFile)('powershell.exe', ['-NonInteractive', '-NoProfile', '-Command', code], {
        timeout: 15000,
        windowsHide: true,
      })
    ).stdout.trim()
  const list = async (): Promise<Win[]> =>
    JSON.parse(
      await output(
        `$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;ConvertTo-Json -InputObject @(Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | ForEach-Object { @{handle=$_.MainWindowHandle.ToString();title=$_.MainWindowTitle} }) -Compress`,
      ),
    )
  if (action === 'list') return list()
  if (!handle || !/^\d+$/.test(handle) || !(await list()).some((w) => w.handle === handle))
    throw Error('Window no longer available.')
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea
  const w = Math.floor(width / 2)
  const method = action === 'focus' ? 'SetForegroundWindow' : 'SetWindowPos'
  const args = action === 'focus' ? '' : ',IntPtr after,int x,int y,int w,int h,uint flags'
  const params =
    action === 'focus'
      ? ''
      : ',[IntPtr]::Zero,' + (x + (action === 'right' ? w : 0)) + ',' + y + ',' + w + ',' + height + ',4'
  const ok = await output(
    `$ErrorActionPreference='Stop';Add-Type -Name Window -Namespace Interlay -MemberDefinition '[DllImport("user32.dll")] public static extern bool ${method}(IntPtr hwnd${args});';[Interlay.Window]::${method}([IntPtr]${handle}${params})`,
  )
  if (ok !== 'True') throw Error('Windows did not allow the operation.')
  return list()
}
