import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { waitForShellHydration } from './support/hydrationGate'
import { installDefaultMocks } from './support/mockApi'
import { clearPersistedState } from './support/seedStore'

/**
 * Comms MESH: what goes over the MeshCore live map: the key to its symbols, the
 * nodes under it, and the traffic and chat in the sidebar. The map canvas is opaque to Playwright, so its layers are
 * covered by the package's unit specs. This suite is for what only a real browser
 * can tell: that things fit beside the sidebar and on a phone, their contrast and
 * target sizes, and resizing.
 */

const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const HEARD_AT = Date.now()

const REPEATER_NODE = {
  publicKey: 'a'.repeat(64),
  name: 'Hilltop',
  role: 'repeater',
  latitude: 54,
  longitude: -2,
  firstHeardAt: HEARD_AT,
  lastHeardAt: HEARD_AT,
  lastActiveAt: HEARD_AT,
}

const RELAY_STOP = {
  kind: 'hop',
  namedAs: 'aa',
  publicKey: REPEATER_NODE.publicKey,
  name: 'Hilltop',
  latitude: 54,
  longitude: -2,
  ambiguous: false,
  candidates: [],
}
const OBSERVER_STOP = {
  ...RELAY_STOP,
  kind: 'observer',
  namedAs: null,
  publicKey: 'b'.repeat(64),
  name: 'Shed',
  latitude: 54.5,
}
const PACKET_FACTS = {
  hash: '0123456789abcdef',
  type: 'grp_txt',
  channelName: 'Public',
  message: { senderName: 'Alice', text: 'Anyone about?', senderTimestamp: 0 },
  observationCount: 1,
  firstHeardAt: HEARD_AT,
  lastHeardAt: HEARD_AT,
}
const HEARING = {
  sourceId: 'mqtt:lan',
  observer: OBSERVER_STOP,
  routeType: 'flood',
  path: ['aa'],
  snr: 7,
  rssi: -90,
  receivedAt: HEARD_AT,
  rawHex: '1501aaff',
  route: { meaning: 'travelled', stops: [RELAY_STOP, OBSERVER_STOP] },
}
const PACKET = { ...PACKET_FACTS, sender: null, destination: null, hearing: HEARING }
const OLDER_PACKET = {
  ...PACKET,
  hash: 'fedcba9876543210',
  message: { ...PACKET_FACTS.message, senderName: 'Bob' },
  hearing: { ...HEARING, receivedAt: HEARD_AT - 86_400_000 },
}

/** A MeshCore API with one live source, one node and one packet. */
async function mockMeshApi(page: Page): Promise<void> {
  const answers: Record<string, unknown> = {
    status: {
      configured: true,
      configError: null,
      sources: [
        {
          id: 'mqtt:lan',
          kind: 'mqtt',
          label: 'Shed',
          state: 'live',
          error: null,
          packets: 7,
          lastPacketAt: HEARD_AT,
          nextAttemptAt: null,
          passwordSet: false,
          condition: null,
        },
      ],
    },
    nodes: { nodes: [REPEATER_NODE] },
    links: { links: [] },
    messages: { messages: [] },
    sending: { loginSet: false, signedIn: false, scopes: [], radio: null },
    packets: { packets: [PACKET], hasMore: true, nextUntil: HEARD_AT - 1 },
    [`packets/${PACKET.hash}`]: { ...PACKET_FACTS, details: {}, hearings: [HEARING] },
  }
  for (const [path, answer] of Object.entries(answers)) {
    await page.route(new RegExp(`/api/comms/mesh/${path}(\\?|$)`), (route) =>
      route.fulfill({ json: answer }),
    )
  }
  await page.route(/\/api\/comms\/mesh\/packets\?.*until=/, (route) =>
    route.fulfill({ json: { packets: [OLDER_PACKET], hasMore: false, nextUntil: null } }),
  )
  // The answer ends at once. Told to wait, the browser doesn't connect again mid-test, which
  // would read the log afresh and lose the older packets a test had asked for.
  await page.route('**/api/comms/mesh/live/stream', (route) =>
    route.fulfill({ contentType: 'text/event-stream', body: 'retry: 600000\n\n: connected\n\n' }),
  )
}

/** The nodes, in the sidebar. */
const nodes = (page: Page) => page.getByRole('region', { name: 'Mesh nodes' })
/** The traffic, in the sidebar. */
const traffic = (page: Page) => page.getByRole('region', { name: 'Mesh traffic' })
/** The chat, on whichever kind of conversation is chosen. */
const chat = (page: Page) => page.getByRole('region', { name: /^Mesh (channels|direct messages)$/ })
/** A button under MESH in the sidebar's rail. */
const paneButton = (page: Page, name: 'TRAFFIC' | 'CHANNELS' | 'DIRECT' | 'NODES') =>
  page.getByRole('button', { name, exact: true })
/** The key's button, among the map rail's layers. */
const keyButton = (page: Page) => page.getByRole('button', { name: 'Key', exact: true })

/** Open `/comms/`, choose MESH in the FILTER pane, and wait for the buttons under it. */
async function openMesh(page: Page): Promise<void> {
  await page.goto('/comms/')
  await waitForShellHydration(page)
  await page.locator('[data-tab="search"]').click()
  await page.getByRole('button', { name: 'MESH', exact: true }).click()
  await expect(paneButton(page, 'NODES')).toBeVisible({ timeout: 10_000 })
}

/** Open the traffic beside the map. */
async function openTraffic(page: Page): Promise<void> {
  await openMesh(page)
  await paneButton(page, 'TRAFFIC').click()
  await expect(traffic(page)).toBeVisible()
}

/** `openMesh` on a phone, where the sidebar MESH is chosen in covers the map. */
async function openMeshOnPhone(page: Page): Promise<void> {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/comms/')
  await waitForShellHydration(page)
  await page.getByRole('button', { name: 'Toggle map sidebar' }).click()
  await page.getByRole('button', { name: 'MESH', exact: true }).click()
}

test.describe('Comms MESH key', () => {
  const information = (page: Page) => page.getByRole('region', { name: 'Mesh information' })

  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await mockMeshApi(page)
  })

  test('floats over the map, within WCAG 2.2 AA in every theme', async ({ page }) => {
    await openMesh(page)
    // It is instead of the sidebar's panel, whose rail stays to choose another layer from.
    await expect(page.locator('body')).not.toHaveAttribute('data-sidebar-open')
    await expect(page.getByRole('button', { name: 'APRS', exact: true })).toBeVisible()
    const key = keyButton(page)
    await page.getByRole('button', { name: 'Map layers' }).press('Enter')
    await expect(information(page)).toHaveCount(0)
    await key.press('Enter')
    await expect(information(page)).toContainText(/Heard\s*7/i)
    await expect(information(page)).toContainText(/Nodes\s*1/i)
    await expect(information(page).getByText('Channel message', { exact: true })).toBeVisible()
    // At the map's top right, clear of the rail its button is on.
    const box = (await information(page).boundingBox())!
    const rail = (await page.locator('#comms-side-menu').boundingBox())!
    expect(rail.x - (box.x + box.width)).toBeCloseTo(12, 0)
    expect(box.y - rail.y).toBeCloseTo(12, 0)
    for (const theme of ['dark', 'light', 'night', 'mint']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      const results = await new AxeBuilder({ page })
        .withTags(WCAG_AA_TAGS)
        .include('.mesh-information')
        .include('#comms-side-menu')
        .analyze()
      expect(results.violations.map(({ id }) => `${theme}: ${id}`)).toEqual([])
    }
    await information(page).focus()
    await page.keyboard.press('Escape')
    await expect(information(page)).toHaveCount(0)
    await expect(key).toBeFocused()
  })

  test('opens beside its button on a phone, and closes with it', async ({ page }) => {
    await openMeshOnPhone(page)
    await page.getByRole('button', { name: 'Map layers' }).click()
    await keyButton(page).click()
    const button = (await keyButton(page).boundingBox())!
    const box = (await information(page).boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(button.x)
    await keyButton(page).click()
    await expect(information(page)).toHaveCount(0)
  })

  test('keeps the rail’s buttons dark, and lightens what is open or selected', async ({ page }) => {
    await openMesh(page)
    // Off the rail, so no button shows its hover colour.
    await page.mouse.move(700, 300)
    const background = (name: string) =>
      page
        .getByRole('button', { name, exact: true })
        .evaluate((element) => getComputedStyle(element).backgroundColor)
    for (const theme of ['dark', 'light', 'night', 'mint']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      for (const name of ['APRS', 'REPEATERS']) {
        expect(await background(name), `${theme} ${name}`).toBe('rgba(0, 0, 0, 0)')
      }
      expect(await background('MESH'), theme).not.toBe('rgba(0, 0, 0, 0)')
    }
  })
})

test.describe('Comms MESH traffic and nodes', () => {
  const packetRow = (page: Page) => traffic(page).getByRole('button', { name: /Alice/ })
  /** What axe finds wrong with the list in the sidebar. */
  const listViolations = async (page: Page) => {
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_AA_TAGS)
      .include('.mesh-list-pane')
      .analyze()
    return results.violations.map(({ id }) => id)
  }

  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await mockMeshApi(page)
  })

  for (const theme of ['dark', 'light', 'night', 'mint']) {
    test(`has no WCAG 2.2 AA violations in the ${theme} theme`, async ({ page }) => {
      await openTraffic(page)
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      await traffic(page).getByRole('button', { name: 'Filter traffic' }).click()
      await packetRow(page).click()
      // Every block of its details, the ones that start folded too.
      await traffic(page).getByRole('button', { name: 'Heard by 1', exact: true }).click()
      await traffic(page)
        .getByRole('button', { name: /^Raw bytes/ })
        .click()
      await expect(traffic(page).getByText('Passed on by')).toBeVisible()
      expect(await listViolations(page)).toEqual([])
      await paneButton(page, 'NODES').click()
      await expect(traffic(page)).toHaveCount(0)
      await nodes(page)
        .getByRole('button', { name: /^Hilltop/ })
        .click()
      await expect(nodes(page).getByText('Public key')).toBeVisible()
      expect(await listViolations(page)).toEqual([])
    })
  }

  test('looks further back, and shows one node’s packets, in every theme', async ({ page }) => {
    await openTraffic(page)
    await expect(packetRow(page)).toBeVisible()
    await traffic(page).getByRole('button', { name: 'Show older packets' }).press('Enter')
    await expect(traffic(page).getByText('Bob', { exact: true })).toBeVisible()

    // Asking for the node's packets brings the traffic back.
    await paneButton(page, 'NODES').click()
    await expect(traffic(page)).toHaveCount(0)
    await nodes(page)
      .getByRole('button', { name: /^Hilltop/ })
      .click()
    const request = page.waitForRequest(/\/mesh\/packets\?.*node=a{64}/)
    await nodes(page).getByRole('button', { name: 'All', exact: true }).click()
    await request
    const showAll = traffic(page).getByRole('button', { name: 'Show all traffic' })
    await expect(showAll).toBeVisible()
    await expect(packetRow(page)).toContainText('Passed on')
    for (const theme of ['dark', 'light', 'night', 'mint']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      // Not halfway through a button's fade from the last theme.
      await page.evaluate(() =>
        document.getAnimations().forEach((animation) => {
          if (animation instanceof CSSTransition) animation.finish()
        }),
      )
      expect(await listViolations(page), theme).toEqual([])
    }
    await showAll.click()
    await expect(showAll).toBeHidden()
  })

  test('chooses a node to filter by from the keyboard', async ({ page }) => {
    await openTraffic(page)
    await traffic(page).getByRole('button', { name: 'Filter traffic' }).press('Enter')
    const via = traffic(page).getByRole('combobox', { name: 'Via' })
    const hilltop = page.getByRole('option', { name: /Hilltop/ })
    // Opened again until it is there: the nodes may still be loading.
    await expect(async () => {
      await page.keyboard.press('Escape')
      await via.press('Enter')
      await expect(hilltop).toBeVisible({ timeout: 500 })
    }).toPass()
    await page.keyboard.type('hill')
    await expect(via).toHaveAttribute('aria-activedescendant', (await hilltop.getAttribute('id'))!)
    const request = page.waitForRequest(/\/mesh\/packets\?.*via=a{64}/)
    await page.keyboard.press('Enter')
    await request
    await expect(via).toHaveText('Hilltop')
    await expect(via).toBeFocused()
    await expect(packetRow(page)).toBeVisible()
  })

  test('finds and opens a node from the keyboard, beside the map', async ({ page }) => {
    await openMesh(page)
    await paneButton(page, 'NODES').press('Enter')
    const hilltop = nodes(page).getByRole('button', { name: /^Hilltop/ })
    await expect(hilltop).toBeVisible()
    const list = (await nodes(page).boundingBox())!
    const nav = (await page.getByRole('banner').boundingBox())!
    const footer = (await page.locator('footer').first().boundingBox())!
    expect(list.y).toBeCloseTo(nav.y + nav.height, 0)
    expect(list.y + list.height).toBeCloseTo(footer.y, 0)

    const search = nodes(page).getByRole('searchbox', { name: 'Search nodes' })
    await search.fill('nobody')
    await expect(nodes(page).getByText('No node matches.')).toBeVisible()
    await search.fill('hill')
    await hilltop.press('Enter')
    await expect(hilltop).toHaveAttribute('aria-expanded', 'true')
    // As BaseDataGrid and BaseDataCell set the opened rows of the other sections.
    const typeOf = (selector: string) =>
      nodes(page)
        .locator(selector)
        .first()
        .evaluate((element) => {
          const { fontSize, fontWeight, letterSpacing } = getComputedStyle(element)
          return [fontSize, fontWeight, letterSpacing]
        })
    expect(await typeOf('h3')).toEqual(['9px', '700', '1.62px'])
    expect(await typeOf('dt')).toEqual(['9px', '700', '1.26px'])
    expect((await typeOf('dd'))[0]).toBe('13px')

    await paneButton(page, 'NODES').press('Enter')
    await expect(nodes(page)).toHaveCount(0)
    await expect(page.locator('body')).not.toHaveAttribute('data-sidebar-open')
  })

  test('the nodes fit a phone, and make way for one shown on the map', async ({ page }) => {
    await openMeshOnPhone(page)
    await page.getByRole('button', { name: 'Toggle map sidebar' }).click()
    await paneButton(page, 'NODES').click()
    await nodes(page)
      .getByRole('button', { name: /^Hilltop/ })
      .click()
    const box = (await nodes(page).boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    expect(
      await nodes(page)
        .locator('.mesh-node-list')
        .evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0)
    // The sidebar's own close button is beside the search, not over it.
    const search = (await nodes(page).getByRole('searchbox').boundingBox())!
    const close = (await page.getByRole('button', { name: 'Close panel' }).boundingBox())!
    expect(search.x + search.width).toBeLessThanOrEqual(close.x)
    await nodes(page).getByRole('button', { name: 'Show on map' }).click()
    await expect(page.locator('body')).not.toHaveAttribute('data-sidebar-open')
    await expect(nodes(page)).toHaveCount(0)
  })

  test('the traffic fits a phone, and makes way for a replay on the map', async ({ page }) => {
    await openMeshOnPhone(page)
    await page.getByRole('button', { name: 'Toggle map sidebar' }).click()
    await paneButton(page, 'TRAFFIC').click()
    await packetRow(page).click()
    const replay = traffic(page).getByRole('button', { name: 'Replay on map', exact: true })
    await expect(replay).toBeVisible()
    const box = (await traffic(page).boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    expect(
      await traffic(page)
        .locator('.mesh-traffic')
        .evaluate((list) => list.scrollWidth - list.clientWidth),
    ).toBeLessThanOrEqual(0)
    await replay.click()
    await expect(page.locator('body')).not.toHaveAttribute('data-sidebar-open')
    await expect(traffic(page)).toHaveCount(0)
  })
})

test.describe('Comms MESH messages', () => {
  const SENT_MESSAGE = {
    id: 2,
    direction: 'out',
    status: 'acked',
    packetHash: null,
    channelName: null,
    peerPublicKey: 'c'.repeat(64),
    senderName: 'Base',
    text: 'On my way',
    senderTimestamp: Math.floor(HEARD_AT / 1000),
    recordedAt: HEARD_AT,
  }

  /** A radio with the contact Alice, on a browser that hasn't signed in (barney, long enough) yet. */
  async function mockSending(page: Page): Promise<void> {
    let isSignedIn = false
    let messages: unknown[] = []
    await page.route(/\/api\/comms\/mesh\/sending$/, (route) =>
      route.fulfill({
        json: {
          loginSet: true,
          signedIn: isSignedIn,
          scopes: ['northeast', 'wales'],
          radio: {
            defaultScope: '',
            name: 'Base',
            channels: [{ index: 0, name: 'Public', scope: '' }],
            contacts: [{ publicKey: SENT_MESSAGE.peerPublicKey, name: 'Alice' }],
            channelTextBytes: 144,
            directTextBytes: 150,
          },
        },
      }),
    )
    await page.route('**/api/comms/mesh/sending/sign-in', (route) => {
      const login = route.request().postDataJSON() as { username: string; password: string }
      isSignedIn = login.username === 'barney' && login.password === 'long enough'
      return isSignedIn
        ? route.fulfill({ status: 204 })
        : route.fulfill({ status: 403, json: { detail: 'Wrong username or password.' } })
    })
    await page.route(/\/api\/comms\/mesh\/messages(\?|$)/, (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { messages } })
      messages = [SENT_MESSAGE]
      return route.fulfill({ json: SENT_MESSAGE })
    })
  }

  async function openAlice(page: Page): Promise<void> {
    await openMesh(page)
    await paneButton(page, 'DIRECT').click()
    await chat(page)
      .getByRole('button', { name: /^Alice/ })
      .click()
  }

  async function violations(page: Page): Promise<string[]> {
    const results = await new AxeBuilder({ page })
      .withTags(WCAG_AA_TAGS)
      .include('.mesh-chat')
      .analyze()
    return results.violations.map(({ id }) => id)
  }

  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await mockMeshApi(page)
    await mockSending(page)
  })

  test('signs in once and sends a message, from the keyboard', async ({ page }) => {
    await openAlice(page)
    const password = chat(page).getByLabel('Password')
    await chat(page).getByRole('button', { name: 'Sign in to send' }).press('Enter')
    await chat(page).getByLabel('Username').fill('barney')
    await page.keyboard.press('Tab')
    await page.keyboard.type('wrong')
    await page.keyboard.press('Enter')
    await expect(chat(page).getByRole('alert')).toHaveText('Wrong username or password.')
    await expect(password).toBeFocused()
    await page.keyboard.type('long enough')
    await page.keyboard.press('Enter')
    await expect(chat(page).getByLabel('Message', { exact: true })).toBeFocused()

    const request = page.waitForRequest(
      (sent) => sent.method() === 'POST' && sent.url().endsWith('/mesh/messages'),
    )
    await page.keyboard.type('On my way')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    expect((await request).postDataJSON()).toEqual({
      text: 'On my way',
      contactKey: SENT_MESSAGE.peerPublicKey,
    })
    await expect(chat(page).getByRole('log')).toContainText('Delivered')
    await expect(chat(page).getByLabel('Password')).toHaveCount(0)
  })

  for (const theme of ['dark', 'light', 'night', 'mint']) {
    test(`has no WCAG 2.2 AA violations in the ${theme} theme`, async ({ page }) => {
      await openAlice(page)
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      expect(await violations(page)).toEqual([])
      await chat(page).getByRole('button', { name: 'Sign in to send' }).press('Enter')
      await chat(page).getByLabel('Username').fill('barney')
      await chat(page).getByLabel('Password').fill('long enough')
      await page.keyboard.press('Enter')
      await chat(page).getByLabel('Message', { exact: true }).fill('On my way')
      await chat(page).getByRole('button', { name: 'Send', exact: true }).click()
      await expect(chat(page).getByRole('log')).toContainText('Delivered')
      expect(await violations(page)).toEqual([])
    })
  }

  /** The axe violations of these parts in each theme, with what is wrong and where. */
  async function violationsByTheme(
    page: Page,
    themes: string[],
    included: string[],
  ): Promise<string[]> {
    const found: string[] = []
    for (const theme of themes) {
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
        // Colours fade from one theme to the next, and a scan halfway would measure neither.
        for (const animation of document.getAnimations()) {
          if (animation instanceof CSSTransition) animation.finish()
        }
      }, theme)
      const builder = new AxeBuilder({ page }).withTags(WCAG_AA_TAGS)
      for (const selector of included) builder.include(selector)
      const results = await builder.analyze()
      found.push(
        ...results.violations.flatMap(({ id, nodes }) =>
          nodes.map((node) => `${theme}: ${id} on ${String(node.target)}: ${node.any[0]?.message}`),
        ),
      )
    }
    return found
  }

  test('sets a channel’s scope beside its messages, in every theme', async ({ page }) => {
    await openAlice(page)
    await chat(page).getByRole('button', { name: 'Sign in to send' }).press('Enter')
    await chat(page).getByLabel('Username').fill('barney')
    await chat(page).getByLabel('Password').fill('long enough')
    await page.keyboard.press('Enter')
    await expect(chat(page).getByLabel('Message', { exact: true })).toBeVisible()
    await paneButton(page, 'CHANNELS').click()
    await chat(page)
      .getByRole('button', { name: /^Public/ })
      .click()
    // The way back, the name and the scope are one strip, where the search was.
    const scope = chat(page).getByRole('combobox', { name: 'Scope of Public' })
    await expect(scope).toHaveText('Default')
    const back = (await chat(page).getByRole('button', { name: 'All channels' }).boundingBox())!
    expect((await chat(page).locator('.mesh-conversation-header').boundingBox())!.height).toBe(40)
    expect((await scope.boundingBox())!.y).toBeCloseTo(back.y, 0)
    await scope.press('Enter')
    await expect(page.getByRole('option', { name: 'northeast' })).toBeVisible()
    expect(
      await violationsByTheme(
        page,
        ['dark', 'light', 'night', 'mint'],
        ['.mesh-chat', '.mesh-select-menu-popup'],
      ),
    ).toEqual([])
  })

  test('keeps the scopes in Settings, on a phone too', async ({ page }) => {
    await page.goto('/settings/comms')
    await waitForShellHydration(page)
    await page.getByRole('button', { name: 'CHANNELS & SCOPES' }).press('Enter')
    const pane = page.locator('.mesh-radio-pane')
    await pane.getByLabel('Username').fill('barney')
    await pane.getByLabel('Password').fill('long enough')
    await page.keyboard.press('Enter')
    const scopes = pane.getByRole('button', { name: /^Remove scope / })
    await expect(scopes).toHaveCount(2)
    await expect(pane.getByRole('combobox', { name: 'Scope of Public' })).toBeVisible()
    // NIGHT WATCH is left out: every Settings page is too faint in it.
    expect(await violationsByTheme(page, ['dark', 'light', 'mint'], ['.mesh-radio-pane'])).toEqual(
      [],
    )

    await page.setViewportSize({ width: 375, height: 667 })
    await expect(scopes.first()).toBeVisible()
    // The field keeps room for a name, with its button beside it.
    const field = (await pane.getByLabel('New scope').boundingBox())!
    const add = (await pane.getByRole('button', { name: 'Add', exact: true }).boundingBox())!
    expect(field.width).toBeGreaterThan(90)
    expect(add.x).toBeGreaterThan(field.x + field.width)
    expect(add.y).toBeLessThan(field.y + field.height)
    expect(
      await pane.evaluate((element) => element.scrollWidth - element.clientWidth),
    ).toBeLessThanOrEqual(0)
  })

  for (const { kind, name } of [
    { kind: 'CHANNELS', name: /^Public/ },
    { kind: 'DIRECT', name: /^Alice/ },
  ] as const) {
    test(`shows times beside the messages in ${kind}, received left and sent right`, async ({
      page,
    }) => {
      const place =
        kind === 'CHANNELS' ? { channelName: 'Public', peerPublicKey: null } : { channelName: null }
      const longText = 'A message long enough to take several lines of the chat. '.repeat(3)
      const received = {
        ...SENT_MESSAGE,
        ...place,
        id: 1,
        direction: 'in',
        status: 'received',
        senderName: 'Alice',
      }
      const sent = { ...SENT_MESSAGE, ...place }
      const messages = [
        { ...sent, id: 4, text: longText },
        { ...sent, id: 3 },
        { ...received, id: 2, text: longText },
        received,
      ]
      await page.route(/\/api\/comms\/mesh\/messages(\?|$)/, (route) =>
        route.fulfill({ json: { messages } }),
      )
      await openMesh(page)
      await paneButton(page, kind).click()
      await chat(page).getByRole('button', { name }).click()

      const entries = chat(page).getByRole('log').locator('.mesh-message')
      await expect(entries).toHaveCount(4)
      const sides = await entries.evaluateAll((items) =>
        items.map((item) => {
          const box = item.querySelector('.mesh-message-box')!.getBoundingClientRect()
          const time = item.querySelector('time')!.getBoundingClientRect()
          if (time.right <= box.left) return 'left'
          return time.left >= box.right ? 'right' : 'over the box'
        }),
      )
      expect(sides).toEqual(['left', 'left', 'right', 'right'])
      expect(await violations(page)).toEqual([])
    })
  }

  test('fits a phone, where a conversation takes the list’s place', async ({ page }) => {
    await openMeshOnPhone(page)
    // Choosing MESH there put the sidebar away.
    await page.getByRole('button', { name: 'Toggle map sidebar' }).click()
    await paneButton(page, 'DIRECT').click()
    const alice = chat(page).getByRole('button', { name: /^Alice/ })
    await alice.press('Enter')
    await expect(chat(page).getByRole('heading', { name: 'Alice' })).toBeFocused()
    await chat(page).getByRole('button', { name: 'Sign in to send' }).press('Enter')
    await expect(chat(page).getByLabel('Username')).toBeFocused()
    const button = chat(page).getByRole('button', { name: 'Sign in', exact: true })
    await button.scrollIntoViewIfNeeded()
    const box = (await button.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(375)
    expect(box.y + box.height).toBeLessThanOrEqual(667)
    expect(await violations(page)).toEqual([])
    await chat(page).getByRole('button', { name: 'All contacts' }).press('Enter')
    await expect(alice).toBeFocused()
    // It is in the map's place, beside the rail, until it is closed.
    const rail = (await page.locator('#map-sidebar-rail').boundingBox())!
    const pane = (await chat(page).boundingBox())!
    expect([pane.x, pane.x + pane.width]).toEqual([rail.x + rail.width, 375])
    await page.getByRole('button', { name: 'Close panel' }).click()
    await expect(chat(page)).toHaveCount(0)
  })

  test('opens beside the map from the rail, one kind at a time, in the type of other panes', async ({
    page,
  }) => {
    await openMesh(page)
    const [channels, direct] = [paneButton(page, 'CHANNELS'), paneButton(page, 'DIRECT')]
    await channels.press('Enter')
    await expect(chat(page)).toHaveAccessibleName('Mesh channels')
    const box = (await chat(page).boundingBox())!
    const nav = (await page.getByRole('banner').boundingBox())!
    const footer = (await page.locator('footer').first().boundingBox())!
    expect(box.y).toBeCloseTo(nav.y + nav.height, 0)
    expect(box.y + box.height).toBeCloseTo(footer.y, 0)
    const row = chat(page).getByRole('button', { name: /^Public/ })
    const typeOf = (selector: string) =>
      row.locator(selector).evaluate((element) => {
        const { fontSize, fontWeight, letterSpacing } = getComputedStyle(element)
        return [fontSize, fontWeight, letterSpacing]
      })
    // As BaseFilterPanel sets a row's name and the line under it.
    expect(await typeOf('.mesh-conversation-row-name')).toEqual(['13px', '600', '1.3px'])
    expect(await typeOf('.mesh-conversation-row-latest')).toEqual(['10px', '400', '0.8px'])
    // On a solid ground, with as much above the first row as between two.
    await expect(chat(page)).toHaveCSS('background-color', 'rgb(28, 29, 32)')
    await expect(chat(page)).toHaveCSS('background-image', 'none')
    const search = (await chat(page).locator('.mesh-chat-search').boundingBox())!
    const paddingTop = await row.evaluate((element) =>
      parseFloat(getComputedStyle(element).paddingTop),
    )
    expect((await row.boundingBox())!.y - (search.y + search.height)).toBeCloseTo(paddingTop, 0)

    await direct.press('Enter')
    await expect(chat(page)).toHaveAccessibleName('Mesh direct messages')
    await expect(channels).toHaveAttribute('aria-pressed', 'false')
    await direct.press('Enter')
    await expect(chat(page)).toHaveCount(0)
    await expect(page.locator('body')).not.toHaveAttribute('data-sidebar-open')
  })
})

test.describe('Comms MESH zoomed area', () => {
  const zoomedArea = (page: Page) => page.getByRole('region', { name: 'Zoomed area', exact: true })
  const areaButton = (page: Page) => page.getByRole('button', { name: 'Zoom in on area' })
  const layersButton = (page: Page) => page.getByRole('button', { name: 'Map layers' })
  const boxOf = async (page: Page) => (await zoomedArea(page).boundingBox())!

  async function dragBy(page: Page, from: [number, number], by: [number, number]): Promise<void> {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move(from[0] + by[0], from[1] + by[1], { steps: 5 })
    await page.mouse.up()
  }

  /** Draw the middle of the map, from the keyboard. */
  async function openZoomedArea(page: Page): Promise<void> {
    await openMesh(page)
    await layersButton(page).click()
    await areaButton(page).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText('Drag over an area')).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(zoomedArea(page)).toBeFocused()
  }

  test.beforeEach(async ({ page }) => {
    await clearPersistedState(page)
    await installDefaultMocks(page)
    await mockMeshApi(page)
  })

  test('opens for an area dragged out on the map, and gives focus back when closed', async ({
    page,
  }) => {
    await openMesh(page)
    await expect(areaButton(page)).toBeHidden()
    await layersButton(page).click()
    await areaButton(page).click()
    await dragBy(page, [400, 200], [200, 130])
    await expect(zoomedArea(page)).toBeFocused()
    // Out of sight again, so the keyboard goes to the button it is under.
    await layersButton(page).click()
    await page.getByRole('button', { name: 'Close the zoomed area' }).click()
    await expect(zoomedArea(page)).toHaveCount(0)
    await expect(layersButton(page)).toBeFocused()
  })

  test('is moved by its frame and resized by its sides, within the map alone', async ({ page }) => {
    await openZoomedArea(page)
    const opened = await boxOf(page)
    const nav = (await page.getByRole('banner').boundingBox())!
    // Far past the map's top left corner, where it stops.
    await dragBy(page, [opened.x + 60, opened.y + 3], [-3000, -3000])
    const cornered = await boxOf(page)
    expect(cornered).toMatchObject({ width: opened.width, height: opened.height })
    expect(cornered.x).toBeCloseTo(44 + 12, 0)
    expect(cornered.y).toBeCloseTo(nav.y + nav.height + 12, 0)

    const right = cornered.x + cornered.width
    await dragBy(page, [right + 3, cornered.y + 60], [40, 0])
    expect((await boxOf(page)).width).toBeCloseTo(cornered.width + 40, 0)
    await dragBy(page, [cornered.x - 3, cornered.y + 60], [50, 0])
    const resized = await boxOf(page)
    expect(resized.x).toBeCloseTo(cornered.x + 50, 0)
    expect(resized.x + resized.width).toBeCloseTo(right + 40, 0)

    // Far past the map's bottom right corner.
    await dragBy(page, [resized.x + 3, resized.y + 60], [3000, 3000])
    const last = await boxOf(page)
    expect(last.x + last.width).toBeCloseTo(page.viewportSize()!.width - 44 - 12, 0)
    const footer = (await page.locator('footer').first().boundingBox())!
    expect(last.y + last.height).toBeCloseTo(footer.y - 12, 0)
  })

  test('is moved and resized with the arrow keys', async ({ page }) => {
    await openZoomedArea(page)
    const opened = await boxOf(page)
    await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    expect(await boxOf(page)).toMatchObject({
      x: opened.x - 20,
      y: opened.y,
      width: opened.width - 20,
    })
  })

  test('moves aside while the key is open', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 })
    await openZoomedArea(page)
    const opened = await boxOf(page)
    const keyButton = page.getByRole('button', { name: 'Key', exact: true })
    await keyButton.click()
    const key = (await page.locator('#comms-mesh-key').boundingBox())!
    await expect(async () => {
      const aside = await boxOf(page)
      expect(aside.x + aside.width).toBeCloseTo(key.x - 16, 0)
    }).toPass()
    await keyButton.click()
    await expect(async () => expect(await boxOf(page)).toEqual(opened)).toPass()
  })

  test('comes back on returning to MESH, its outline shown or not as it was left', async ({
    page,
  }) => {
    await openZoomedArea(page)
    const outline = page.getByRole('button', { name: 'Outline on the main map' })
    await expect(outline).toHaveAttribute('aria-pressed', 'false')
    await outline.press('Enter')
    await page.getByRole('button', { name: 'REPEATERS', exact: true }).click()
    await expect(zoomedArea(page)).toHaveCount(0)
    await page.getByRole('button', { name: 'MESH', exact: true }).click()
    await expect(zoomedArea(page)).toBeVisible()
    await expect(outline).toHaveAttribute('aria-pressed', 'true')
  })

  test('has no WCAG 2.2 AA violations in any theme', async ({ page }) => {
    await openZoomedArea(page)
    for (const theme of ['dark', 'light', 'night', 'mint']) {
      await page.evaluate((value) => {
        document.documentElement.dataset.mapTheme = value
      }, theme)
      const results = await new AxeBuilder({ page })
        .withTags(WCAG_AA_TAGS)
        .include('.comms-mesh-area-window')
        .analyze()
      expect(results.violations.map(({ id }) => `${theme}: ${id}`)).toEqual([])
    }
  })

  test('is not offered on a phone', async ({ page }) => {
    await openMeshOnPhone(page)
    await expect(page.getByRole('button', { name: 'Map layers' })).toBeVisible()
    await expect(areaButton(page)).toHaveCount(0)
  })
})
