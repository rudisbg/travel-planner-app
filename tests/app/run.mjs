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
// The map needs a graphics card, or a stand-in for one on a test computer.
const drawing = ['--enable-unsafe-swiftshader']
const launch = () => _electron.launch({
  executablePath: packaged ?? electronPath, args: [...sandbox, ...drawing, ...(packaged ? [] : ['.'])], env: { ...process.env, TRAVEL_PLANNER_HOME: home }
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
// Without internet the map says so itself, which is not a fault of the app.
const listen = () => {
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
}
listen()
page.setDefaultTimeout(15_000)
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
  // The time zone follows the name until it is chosen by hand.
  await page.getByLabel('Name', { exact: true }).fill('Week in Vienna')
  await page.getByText('Picked from Vienna.').waitFor()
  assert.equal(await page.getByLabel('Time zone there').inputValue(), 'Europe/Vienna')
  await page.getByLabel('Name', { exact: true }).fill('Lake week')
  // Day first, whatever language the computer uses. The slashes come by themselves.
  await page.getByLabel('First day').pressSequentially(`1206${year}`)
  assert.equal(await page.getByLabel('First day').inputValue(), `12/06/${year}`)
  assert.equal(await page.getByLabel('Last day').inputValue(), `12/06/${year}`)
  await page.getByLabel('Last day').fill('19/06')
  await button('Start planning').click()
  assert(await page.getByRole('dialog').isVisible(), 'a half-typed date is not saved')
  await page.getByLabel('Last day').fill(`19/06/${year}`)
  await page.getByLabel('People going').fill('8')
  await page.getByLabel('Time zone there').selectOption('Europe/Oslo')
  await shot('2-trip-form')
  await button('Start planning').click()
  await page.getByRole('heading', { name: 'Lake week', level: 1 }).waitFor()
  await page.getByText('No stays added yet').waitFor()
})

await step('adds with one sentence', async () => {
  await button('Calendar').click()
  const box = page.getByLabel('Add something in one sentence')
  await box.fill('concert nov 22 20:00')
  await page.getByText(`22/11 is outside this trip, which runs from 12/06/${year} to 19/06/${year}.`).waitFor()
  assert(await button('Add').isDisabled())
  await box.fill('concert jun 17 20:00')
  await shot('3-quick-add')
  await box.press('Enter')
  await page.getByText('Concert added on').waitFor()
  await box.fill('flight from Riga to Oslo jun 12 10:40 €95 each booked')
  await box.press('Enter')
  await page.locator('.event.booked', { hasText: 'Flight from Riga to Oslo' }).waitFor()
  await box.fill('hotel in Lakeside jun 12-15 €600')
  await page.getByText('Add places to sleep in the Stays tab.').waitFor()
  assert(await button('Add').isDisabled())
  await box.fill('')
})

await step('compares stays with nothing picked', async () => {
  await page.getByText('No stay booked yet').click()
  await button('Add your first stay').click()
  const fresh = page.getByRole('region', { name: 'New stay' })
  await fresh.getByLabel('Place').fill('Lakeside')
  await fresh.getByLabel('Place').press('Enter')
  const stop = page.getByRole('region', { name: 'Lakeside' })
  for (let nights = 7; nights > 3; nights--) {
    await stop.getByRole('button', { name: 'One night less' }).click()
    await stop.getByText(String(nights - 1), { exact: true }).waitFor()
  }
  const form = page.getByRole('dialog')
  await stop.getByRole('button', { name: 'Add a stay you found' }).click()
  await form.getByLabel('Name').fill('Hotel')
  await form.getByLabel('Price', { exact: true }).fill('600')
  await form.getByRole('button', { name: 'Add to compare' }).click()
  await stop.getByText('Nothing picked for Lakeside yet.').waitFor()
  await stop.getByRole('button', { name: 'Add a stay you found' }).click()
  await form.getByLabel('Name').fill('Guesthouse')
  await form.getByLabel('Price', { exact: true }).fill('480')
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
  const search = new URL((await app.evaluate(() => globalThis.opened))[0]).searchParams
  assert.deepEqual(['ss', 'checkin', 'checkout', 'group_adults', 'aid', 'label'].map((k) => search.get(k)),
    ['Fjordtown', `${year}-06-15`, `${year}-06-19`, '8', '381407', 'abaltic-hp-navtab'])
  await button('Copy this plan').click()
  await button('Plan B, €480').waitFor()
  await page.getByRole('region', { name: 'Lakeside' }).getByRole('button', { name: 'One night more' }).click()
  await page.getByRole('region', { name: 'Fjordtown' }).getByText('16/06').waitFor()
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

await step('starts an empty plan next to a booked stay', async () => {
  await button('Stays').click()
  await button('Start an empty plan').click()
  await page.getByText('Every night is free to plan again here. Guesthouse stays booked').waitFor()
  await page.getByText(`Nothing yet for the nights of 12/06 to 18/06.`).waitFor()
  assert.equal(await page.locator('.strip-bar').count(), 0)
  await shot('6-empty-plan')
  await button('Count with it in this plan too').click()
  await page.locator('.strip-bar.booked').waitFor()
  await button('Remove plan B').click()
  await button('Calendar').click()
  await page.locator('.night', { hasText: 'Lakeside, Guesthouse' }).waitFor()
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
  await page.getByText('No transport from Lakeside yet').waitFor()
  await page.locator('.place', { hasText: 'Fjordtown' }).getByText('No stays added yet').waitFor()
  // €60 of the stay and €95 for the flight. The flight is not multiplied by eight.
  await page.locator('.sums .total', { hasText: '€155' }).waitFor()
  await shot('7-overview')
})

await step('saves places on the map', async () => {
  await button('Map').click()
  await button('Show where it is').first().waitFor()
  const map = page.getByRole('group', { name: 'Map of Lake week' })
  await map.getByRole('button', { name: 'Closer' }).waitFor()
  await button('Add a place').click()
  await map.locator('canvas').click({ position: { x: 420, y: 300 } })
  const form = page.getByRole('dialog')
  await form.getByLabel('Name').fill('Cinnamon buns')
  await form.getByLabel('Type').selectOption('food')
  await form.getByLabel('Kind').selectOption('Café')
  await form.getByRole('button', { name: 'Add to the map' }).click()
  await map.getByRole('button', { name: 'Cinnamon buns, Café' }).waitFor()
  await button('Close').click()

  const gpx = join(home, 'ridge.gpx')
  const points = Array.from({ length: 60 }, (_, i) => `<trkpt lat="${47 + i * 0.001}" lon="${12 + i * 0.001}"><ele>${900 + i * 10}</ele></trkpt>`).join('')
  writeFileSync(gpx, `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk><name>Ridge path</name><trkseg>${points}</trkseg></trk></gpx>`)
  await button('Add a place').click()
  await page.getByLabel('Trail file').setInputFiles(gpx)
  assert.equal(await form.getByLabel('Name').inputValue(), 'Ridge path')
  await form.getByText('7.9 km, 590 m up').waitFor()
  await form.getByRole('button', { name: 'Add to the map' }).click()
  await page.getByText('2 saved places').waitFor()
  await button('Put it on a day').click()
  assert.equal(await form.getByLabel('What is it').inputValue(), 'hike')
  await form.getByLabel('Day', { exact: true }).fill(`13/06/${year}`)
  await form.getByRole('button', { name: 'Add to the trip' }).click()
  await button('In the calendar, Sun 13').or(page.getByRole('button', { name: /^In the calendar, \w{3} 13$/ })).first().waitFor()

  const file = join(home, 'Lake week.kml')
  await answerDialogs(null, file)
  await button('Send to Google Maps').click()
  await button('Open Google My Maps').click()
  assert.deepEqual(await app.evaluate(() => globalThis.opened), ['https://www.google.com/maps/d/'])
  const text = readFileSync(file, 'utf8')
  assert(text.includes('<name>Cinnamon buns</name>') && text.includes('<name>Ridge path, trail</name>'))
  await button('Done').click()
  await shot('8-map')
})

await step('shows prices, dates and distances the chosen way', async () => {
  await button('Settings').click()
  await page.getByLabel('Currency').selectOption('USD')
  await button('12/31/2027').click()
  await button('Miles').click()
  await shot('8-units')
  await button('Home').click()
  await button('Lake week').click()
  await page.getByText(`06/12/${year} to 06/19/${year}`).waitFor()
  // Without a rate the prices are left out of the sum, and never shown as if they were dollars.
  await page.locator('.sums').getByText(/US\$\d|2 prices left out, no exchange rate yet/).first().waitFor()
  await button('Calendar').click()
  await page.locator('.event', { hasText: 'Flight from Riga' }).click()
  await page.getByText(/^(€95 per person|US\$\d+(\.\d\d)? per person)/).waitFor()
  await button('Map').click()
  await button('Ridge path, Hike').click()
  await page.getByText('4.9 miles, 1,936 ft up').waitFor()
  await button('Settings').click()
  await page.getByLabel('Currency').selectOption('EUR')
  await button('31/12/2027').click()
  await button('Kilometers').click()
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
  await button('Home').click()
  await button('Lake week').click()
  await page.getByText('Change Concert').waitFor()
  await shot('9-ai-suggestion')
  await button('Change it').click()
  await page.getByText('Change Concert').waitFor({ state: 'detached' })
  await page.locator('.thing', { hasText: 'Ridge walk' }).waitFor()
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
  await page.getByText(/Last backup on \d\d\/\d\d\/\d{4}/).waitFor()
  await button('Home').click()
  await button('Lake week').click()
  await button('Edit trip').click()
  await button('Remove this trip').click()
  await button('Remove the trip').click()
  await page.getByText('Where to first?').waitFor()
  await answerDialogs(join(folder, readdirSync(folder)[0]), null)
  await button('Settings').click()
  await button('Restore').click()
  await button('Choose the backup').click()
  await button('Home').click()
  await button('Lake week').waitFor()
  await button('Settings').click()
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

await step('shows a long trip by week', async () => {
  await button('Home').click()
  await button('Start a new trip').click()
  await page.getByLabel('Name', { exact: true }).fill('Šķērsojot Alpus ar ļoti garu nosaukumu')
  await page.getByLabel('First day').fill(`02/08/${year}`)
  await page.getByLabel('Last day').fill(`18/08/${year}`)
  await button('Start planning').click()
  await button('Calendar').click()
  assert.deepEqual(await page.locator('.week-days > div').allTextContents(), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  await page.locator('.night.none').first().click()
  // The weekdays, and at least three weeks.
  assert(await page.locator('.strip-row').count() >= 4)
  await button('Add a stay you already booked').click()
  await page.getByLabel('Name').fill('Zermatt cabin')
  await page.getByLabel('Arrive').fill(`04/08/${year}`)
  await page.getByLabel('Leave').fill(`13/08/${year}`)
  await button('Add to the calendar').click()
  await page.getByText('Nothing yet for the nights of 02/08, 03/08 and 13/08 to 17/08.').waitFor()
  assert(await page.locator('.strip-bar.booked').count() >= 2)
  await shot('10-long-trip-stays')
})

await step('adds every sample trip', async () => {
  await button('Settings').click()
  await button('Add all of them').click()
  await button('Open Lisbon last season (sample)').waitFor({ timeout: 30_000 })
  assert.equal(await page.getByRole('button', { name: /^Open .*\(sample\)$/ }).count(), 7)
  await shot('11-settings')
  await button('Open A month in Japan (sample)').click()
  await page.getByRole('heading', { name: 'A month in Japan (sample)' }).waitFor()
  await page.locator('.route .stop-dot', { hasText: 'Hiroshima' }).waitFor()
  if (shots) await page.waitForTimeout(4000)
  await shot('11-month-overview')
  await button('Calendar').click()
  await shot('11-month-calendar')
  await button('Map').click()
  await button('Himeji castle, Architecture or ruins').click()
  await page.waitForTimeout(3000)
  await shot('11-month-map')
  await button('Stays').click()
  await button('Plan A, €570').waitFor()
  await shot('11-month-stays')
  await button('Home').click()
  await page.getByRole('heading', { name: 'Past trips' }).waitFor()
  await shot('11-trips')
  if (shots) await page.screenshot({ path: join(shots, '11-trips-window.png') })
  await button('Lake week').click()
  await page.setViewportSize({ width: 760, height: 700 })
  await shot('12-small-window')
  await button('Stays').click()
  await page.getByRole('region', { name: 'Fjordtown' }).waitFor()
  await shot('13-small-stays')
})

// These services belong to others, so one that is down is written here and does not stop a release.
await step('asks the internet services', async () => {
  const call = (...args) => page.evaluate((a) => window.planner.call(...a), args)
  const rates = await call('refreshRates')
  const found = await call('searchPlaces', 'Vintgar gorge', { lat: 46.4, lon: 14.1 })
  const { value: { settings } } = await call('load')
  console.log('     rates:', rates.ok ? `${settings.rates.day}, ${Object.keys(settings.rates.perEuro).length} currencies, 1 EUR = ${settings.rates.perEuro.USD} USD` : rates.error)
  console.log('     place search:', found.ok ? found.value.slice(0, 2) : found.error)
  await page.setViewportSize({ width: 1280, height: 874 })
  await button('Home').click()
  await button('Hut to hut in the Alps (sample)').click()
  await button('Map').click()
  await button('Closer').waitFor()
  await page.waitForTimeout(6000)
  console.log('     map:', await page.getByText('The map needs the internet.').count() ? 'not reached' : 'drawn')
  await shot('14-alps-map')
})

await step('had no errors on the way', async () => assert.deepEqual(errors, []))
await app.close()
console.log('\nThe app works.')
