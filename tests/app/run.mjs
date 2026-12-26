// Drives the built app the way a person would. Run with: npm run test:app
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const home = mkdtempSync(join(tmpdir(), 'planner-app-'))
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
// PLANNER_EXE runs the same steps on the packaged app instead of the source build.
const packaged = process.env.PLANNER_EXE
const sandbox = process.platform === 'linux' ? ['--no-sandbox'] : []
const launch = () => _electron.launch({
  executablePath: packaged ?? electronPath, args: [...sandbox, ...(packaged ? [] : ['.'])], env: { ...process.env, TRAVEL_PLANNER_HOME: home }
})
const step = async (name, work) => {
  try {
    await work()
    console.log('ok   ' + name)
  } catch (error) {
    console.error('FAIL ' + name)
    if (page) await page.screenshot({ path: join(shots ?? home, 'failure.png'), fullPage: true }).catch(() => {})
    console.error(error)
    await app.close().catch(() => {})
    process.exit(1)
  }
}
const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, name + '.png'), fullPage: true }) }
/** Answers the next file dialogs, which a test can't click. */
const answerDialogs = (open, save) => app.evaluate(({ dialog, shell }, [o, s]) => {
  dialog.showOpenDialog = async () => ({ canceled: !o, filePaths: o ? [o] : [] })
  dialog.showSaveDialog = async () => ({ canceled: !s, filePath: s ?? '' })
  globalThis.opened = []
  shell.openPath = async (p) => { globalThis.opened.push(p); return '' }
  shell.openExternal = async (p) => { globalThis.opened.push(p) }
}, [open, save])

let app = await launch()
let page = await app.firstWindow()
const errors = []
const listen = () => {
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
}
listen()
const button = (name, exact = true) => page.getByRole('button', { name, exact })
const year = new Date().getFullYear() + 1

await step('starts empty', async () => {
  await page.getByText('Where to first?').waitFor()
  await shot('1-first-start')
})

await step('starts a trip', async () => {
  await button('Start your first trip').click()
  await button('Start planning').click()
  await page.getByRole('alert').getByText('Give the trip a name first.').waitFor()
  await page.getByLabel('Name', { exact: true }).fill('Lake week')
  await page.getByLabel('First day').fill(`${year}-06-12`)
  await page.getByLabel('Last day').fill(`${year}-06-19`)
  await page.getByLabel('People going').fill('8')
  await page.getByLabel('Time zone there').selectOption('Europe/Oslo')
  await shot('2-trip-form')
  await button('Start planning').click()
  await page.getByRole('heading', { name: 'Lake week' }).waitFor()
  await page.getByText('Seven nights without a booked stay').waitFor()
})

await step('adds with one sentence', async () => {
  await button('Calendar').click()
  const box = page.getByLabel('Add something in one sentence')
  await box.fill('concert nov 22 20:00')
  await page.getByText(`22 November is outside this trip, which runs from 12 to 19 June ${year}.`).waitFor()
  assert(await button('Add').isDisabled())
  await box.fill('concert jun 17 20:00')
  await shot('3-quick-add')
  await box.press('Enter')
  await page.getByText('Concert added on').waitFor()
  await box.fill('flight from Riga to Oslo jun 12 10:40 €95 each booked')
  await box.press('Enter')
  await page.locator('.event.booked', { hasText: 'Flight from Riga to Oslo' }).waitFor()
})

await step('compares stays with nothing picked', async () => {
  const box = page.getByLabel('Add something in one sentence')
  await box.fill('hotel in Lakeside jun 12-15 €600 for 8')
  await box.press('Enter')
  await page.getByText('Hotel in Lakeside added to the Stays tab.').waitFor()
  await page.getByText('No stay booked yet').waitFor()
  await button('Open Stays').click()
  const stop = page.getByRole('region', { name: 'Lakeside' })
  await stop.getByText('Nothing picked for Lakeside yet.').waitFor()
  await stop.getByRole('button', { name: 'Add a stay you found' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Name').fill('Guesthouse')
  await form.getByLabel('Price in euros').fill('480')
  await form.getByText('€480 for 8 people').waitFor()
  await form.getByText('€60 per person, €160 a night for 3 nights, €20 per person a night').waitFor()
  await form.getByLabel('Rating').fill('8.9 / 10')
  await form.getByLabel('Payment').selectOption('online')
  await shot('4-stay-form')
  await form.getByRole('button', { name: 'Add to compare' }).click()
  await button('Pick Guesthouse').click()
  await page.locator('.sum', { hasText: '€480' }).getByText('1 of 1 picked').waitFor()
  await button('Unpick Guesthouse').click()
  await page.locator('.sum', { hasText: '€0' }).getByText('0 of 1 picked').waitFor()
  await button('Calendar').click()
  assert.equal(await page.locator('.night:not(.none)').count(), 0)
  await button('Stays').click()
})

await step('compares two plans', async () => {
  await button('Add the next stay').click()
  const next = page.getByRole('region', { name: 'New stay' })
  await next.getByLabel('Place').fill('Fjordtown')
  await next.getByLabel('Place').press('Enter')
  await page.getByText('Every night is covered.', { exact: true }).waitFor()
  await button('Pick Guesthouse').click()
  await answerDialogs(null, null)
  await page.getByRole('region', { name: 'Fjordtown' }).getByRole('button', { name: 'Search Booking.com' }).click()
  assert((await app.evaluate(() => globalThis.opened))[0].includes(`ss=Fjordtown&checkin=${year}-06-15&checkout=${year}-06-19&group_adults=8`))
  await button('Copy this plan').click()
  await button('Plan B, €480').waitFor()
  await page.getByRole('region', { name: 'Lakeside' }).getByRole('button', { name: 'One night more' }).click()
  await page.getByRole('region', { name: 'Fjordtown' }).getByText('Wed 16 June').or(page.getByRole('region', { name: 'Fjordtown' }).getByText('16 June')).first().waitFor()
  await page.getByText('The number of nights changed.').waitFor()
  await shot('5-stays')
  await button('Remove plan B').click()
  await button('Plan A, €480').waitFor()
})

await step('puts a stay in the calendar once it is booked', async () => {
  await button('Confirm as booked').click()
  await page.getByRole('region', { name: 'Booked stays' }).getByText('The other option is kept in case you cancel.').waitFor()
  await button('Not booked after all').click()
  await button('Confirm as booked').click()
  await shot('6-stays-booked')
  await button('Show in the calendar').click()
  await page.locator('.night', { hasText: 'Lakeside, Guesthouse' }).waitFor()
  await shot('6-calendar')
})

await step('attaches and opens a ticket', async () => {
  const pdf = join(home, 'boarding pass.pdf')
  writeFileSync(pdf, 'sample')
  await answerDialogs(pdf, null)
  await page.locator('.event', { hasText: 'Flight from Riga' }).click()
  await button('Attach a file').click()
  await button('boarding pass.pdf').click()
  assert.equal((await app.evaluate(() => globalThis.opened)).length, 1)
})

await step('removes and undoes', async () => {
  await page.locator('.event', { hasText: 'Concert' }).click()
  await button('Remove').click()
  await page.locator('.event', { hasText: 'Concert' }).waitFor({ state: 'detached' })
  await button('Undo').click()
  await page.locator('.event', { hasText: 'Concert' }).waitFor()
})

await step('exports a calendar file', async () => {
  const file = join(home, 'Lake week.ics')
  await answerDialogs(null, file)
  await button('Export to Google Calendar').click()
  await button('Save the file').click()
  await page.getByText('Lake week.ics').waitFor()
  await shot('6-export')
  const text = readFileSync(file, 'utf8')
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 2)
  assert(text.includes(`DTSTART:${year}0612T084000Z`))
})

await step('shows the overview', async () => {
  await button('Overview').click()
  await page.getByText('Four nights without a booked stay').waitFor()
  // €60 of the stay and €95 for the flight. The flight is not multiplied by eight.
  await page.locator('.costs .total', { hasText: '€155' }).waitFor()
  await page.getByText('The booked stays cost €480 for the whole group.').waitFor()
  await shot('7-overview')
})

let aiFolder
await step('takes additions from an AI chat', async () => {
  aiFolder = join(home, 'ai documents')
  await app.evaluate(({ app }, p) => app.setPath('documents', p), aiFolder)
  await button('Settings').click()
  await button('Turn on').click()
  await page.getByText('The folder is on').waitFor()
  const root = join(aiFolder, 'Travel planner for AI')
  const copy = JSON.parse(readFileSync(join(root, 'trips', readdirSync(join(root, 'trips'))[0]), 'utf8'))
  const concert = copy.items.find((i) => i.title === 'Concert')
  writeFileSync(join(root, 'inbox', 'ideas.json'), JSON.stringify({
    add: [{ type: 'item', trip: 'Lake week', kind: 'hike', title: 'Ridge walk', startDate: `${year}-06-14`, startTime: '09:00' }, { type: 'item', trip: 'Lake week', kind: 'x', title: 'Bad' }],
    change: [{ id: concert.id, set: { startTime: '21:00', price: 30 } }]
  }))
  await page.getByText('The AI chat added 1, suggested 1 change for you to approve, got 1 wrong').waitFor({ timeout: 15_000 })
  await shot('8-settings')
  assert(existsSync(join(root, 'results', 'ideas.result.json')))
  await button('Lake week').click()
  await page.getByText('Change Concert').waitFor()
  await shot('9-ai-suggestion')
  await button('Change it').click()
  await page.getByText('Change Concert').waitFor({ state: 'detached' })
  await page.locator('.entry', { hasText: 'Ridge walk' }).waitFor()
})

await step('undoes an AI file', async () => {
  await button('Settings').click()
  await button('Undo this file').click()
  await page.getByText('Everything from that file is taken back.').waitFor()
})

await step('backs up and restores', async () => {
  const folder = join(home, 'backups')
  mkdirSync(folder)
  await answerDialogs(folder, null)
  await button('Back up now').click()
  await page.getByText('Last backup on').waitFor()
  await button('Lake week').click()
  await button('Edit trip').click()
  await button('Remove this trip').click()
  await button('Remove the trip').click()
  await page.getByText('Where to first?').waitFor()
  await answerDialogs(join(folder, readdirSync(folder)[0]), null)
  await button('Settings').click()
  await button('Restore').click()
  await button('Choose the backup').click()
  await button('Lake week').waitFor()
})

await step('keeps everything after a restart', async () => {
  await button('Larger').click()
  await page.getByText('What was new in 0.2.0').waitFor()
  await app.close()
  // As if the last start was on the version before this one.
  const db = new DatabaseSync(join(home, 'data', 'trips.db'))
  db.exec(`UPDATE settings SET value = '"0.2.0"' WHERE key = 'seenVersion'`)
  db.close()
  app = await launch()
  page = await app.firstWindow()
  listen()
  await page.getByRole('heading', { name: /What's new in/ }).waitFor()
  await shot('9-patch-notes')
  await button('Got it').click()
  await page.getByRole('heading', { name: 'Lake week' }).waitFor()
  assert.equal(Math.round((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())) * 100), 115)
  await button('Settings').click()
  await button('Normal').click()
})

await step('shows a sample trip and a long trip', async () => {
  await button('All trips').click()
  await button('Start a new trip').click()
  await page.getByLabel('Name', { exact: true }).fill('Šķērsojot Alpus ar ļoti garu nosaukumu')
  await page.getByLabel('First day').fill(`${year}-08-02`)
  await page.getByLabel('Last day').fill(`${year}-08-18`)
  await button('Start planning').click()
  await button('Calendar').click()
  assert.equal(await page.locator('.week').count(), 3)
  assert.equal(await page.locator('.night.none').count(), 3)
  await page.getByLabel('Add something in one sentence').fill('cabin in Zermatt aug 7 4 nights €900 booked')
  await page.keyboard.press('Enter')
  await page.locator('.night', { hasText: 'Zermatt' }).first().waitFor()
  assert.equal(await page.locator('.night', { hasText: 'Zermatt' }).count(), 2)
  await shot('10-long-trip')
  await page.getByLabel('Add something in one sentence').fill('hotel in Grindelwald aug 2-7 €150 per night')
  await page.keyboard.press('Enter')
  await button('Open Stays').click()
  await page.getByText('Nothing yet for the nights of 11, 12, 13, 14, 15, 16 and 17 August.').waitFor()
  await shot('10-long-trip-stays')
  await button('All trips').click()
  await shot('11-trips')
  await button('Lake week').first().click()
  await page.setViewportSize({ width: 760, height: 700 })
  await shot('12-small-window')
  await button('Stays').click()
  await page.getByRole('region', { name: 'Fjordtown' }).waitFor()
  await shot('13-small-stays')
})

await step('had no errors on the way', async () => assert.deepEqual(errors, []))
await app.close()
console.log('\nThe app works.')
