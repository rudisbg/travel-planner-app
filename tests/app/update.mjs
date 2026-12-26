// Updates the installed Windows app to a newer build, the way it happens for real.
// Usage: node tests/app/update.mjs <installed exe> <folder with the newer build> <its version>
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createReadStream, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { _electron } from 'playwright-core'

const [exe, newer, version] = process.argv.slice(2)
const powershell = (command) => execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim()
const installed = () => { try { return powershell(`(Get-Item '${exe}').VersionInfo.ProductVersion`) } catch { return '' } }
const running = () => execFileSync('tasklist', ['/FI', `IMAGENAME eq ${basename(exe)}`], { encoding: 'utf8' }).includes(basename(exe))

const server = createServer((request, response) => {
  const file = join(newer, basename(decodeURIComponent(new URL(request.url, 'http://localhost').pathname)))
  try {
    response.setHeader('Content-Length', statSync(file).size)
    createReadStream(file).pipe(response)
  } catch {
    response.writeHead(404).end()
  }
})
await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
// Points this installed copy at the newer build instead of GitHub.
writeFileSync(join(dirname(exe), 'resources', 'app-update.yml'),
  `provider: generic\nurl: http://127.0.0.1:${server.address().port}\nupdaterCacheDirName: travel-planner-updater\n`)

console.log('Installed version', installed())
assert(!installed().startsWith(version))
let app = await _electron.launch({ executablePath: exe })
let page = await app.firstWindow()
await page.getByRole('button', { name: 'Look around a sample trip' }).click()
await page.getByRole('heading', { name: 'Norway by train (sample)' }).waitFor()
await page.getByText(`Version ${version} is ready.`).waitFor({ timeout: 90_000 })
console.log('ok   found and downloaded', version)
const closed = app.waitForEvent('close')
await page.getByRole('button', { name: 'Restart and update' }).click()
await closed

const end = Date.now() + 120_000
while (!(installed().startsWith(version) && running())) {
  if (Date.now() > end) throw new Error(`Still on version ${installed()}, running: ${running()}`)
  await wait(2000)
}
console.log('ok   installed', installed(), 'and opened again')

// Take over the copy that opened itself, to look inside it.
await wait(3000)
execFileSync('taskkill', ['/F', '/T', '/IM', basename(exe)])
await wait(2000)
app = await _electron.launch({ executablePath: exe })
page = await app.firstWindow()
await page.getByRole('heading', { name: 'Norway by train (sample)' }).waitFor()
await page.getByRole('button', { name: 'Settings', exact: true }).click()
await page.getByText(`Travel planner ${version}`).waitFor()
console.log('ok   kept the trips')
await app.close()
server.close()
