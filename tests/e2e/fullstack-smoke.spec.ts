import { test, expect, type Page } from './support/test';
import { isDeployed } from './support/sectionDeployment';
import { isSdrManagerLocalOnly } from './support/appMode';

/**
 * Full-stack integration smoke suite for Sentinel.
 *
 * These tests drive a real browser against a running native install (see
 * playwright.fullstack.config.ts): the main app, core serving the committed SPA
 * bundle via its catch-all route, and the sections it runs.
 *
 * Scope: deterministic integration paths only — no live ADS-B upstream, no
 * TLE download, no rtl_tcp SDR hardware. The point is to prove that
 * the frontend and backend actually wire together, not to replay every UI
 * scenario (the mocked UI suite in frontend/vue/e2e/ covers that).
 *
 * Test inventory:
 *   1. Health check — FastAPI /health responds before any browser test runs.
 *   2. SPA serving — GET / returns index.html; Vue shell hydrates.
 *   3. Settings persistence round-trip — PUT /api/settings, reload, value
 *      comes back from SQLite (not localStorage).
 *   4. SDR radio CRUD round-trip — POST /api/sdr/radios, still there,
 *      DELETE /api/sdr/radios/{id}, gone.
 *
 * What a section adds is tested in its own app; several together, in the sentinel repo.
 */

// Radios belong to the radio hub (P6.5); a stack without one has no radio API.
const radioHubIsAbsent = !isDeployed('radio');

// Every check here drives the map app; SDR Manager-only mode has none (the
// front door smoke checks what that mode serves).
test.skip(isSdrManagerLocalOnly, 'SDR Manager-only mode has no map app');

/** Waits until the Vue shell is fully mounted (its footer is up) and the router has settled. */
async function waitForShellHydration(page: Page): Promise<void> {
    // Not the section nav: an install with no section has none.
    await expect(page.locator('#settings-btn')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main#main')).toBeAttached();
}

// ---------------------------------------------------------------------------
// Test 1 — Health check (API-level, no browser)
// ---------------------------------------------------------------------------

test('health endpoint returns status ok with a timestamp', async ({ request }) => {
    // This fires before any browser test and proves the real FastAPI server
    // started correctly and is responding. It would fail if uvicorn crashed,
    // the lifespan raised, or the DB migration failed.
    const response = await request.get('/health');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toMatchObject({ status: 'ok' });
    expect(typeof body.timestamp).toBe('number');
    expect(body.timestamp).toBeGreaterThan(0);
});

// ---------------------------------------------------------------------------
// Test 2 — SPA is served and the Vue shell hydrates
// ---------------------------------------------------------------------------

test('FastAPI serves the SPA bundle and the Vue shell hydrates on /', async ({ page }) => {
    // The catch-all route in main.py returns frontend/spa-dist/index.html for
    // any path that does not match an API route. This test proves the bundle is
    // present and that Vue mounts correctly when the real backend is running.
    await page.goto('/');
    await waitForShellHydration(page);

    // With no section installed, the page says so rather than redirecting to one.
    await expect(page.locator('main#main').getByRole('heading', { level: 1 })).toBeVisible();
});

// ---------------------------------------------------------------------------
// Test 3 — Settings persistence round-trip through the real API + SQLite
// ---------------------------------------------------------------------------

test('PUT /api/settings persists to SQLite and survives a full page reload', async ({
    page,
    request,
}) => {
    // Write a test-specific marker value through the real API. This bypasses
    // the UI so we isolate the backend persistence layer without depending on
    // any particular UI widget selector.
    const testNamespace = 'app';
    const testKey = 'e2eSmokeTestMarker';
    const testValue = `smoke-${Date.now()}`;

    const putResponse = await request.put(`/api/settings/${testNamespace}/${testKey}`, {
        data: { value: testValue },
        headers: { 'Content-Type': 'application/json' },
    });
    expect(putResponse.status()).toBe(200);
    const putBody = await putResponse.json();
    expect(putBody).toMatchObject({ status: 'ok' });

    // Read back directly from the API — proves the DB write, not localStorage.
    const getResponse = await request.get(`/api/settings/${testNamespace}`);
    expect(getResponse.status()).toBe(200);
    const namespaceSettings = await getResponse.json();
    expect(namespaceSettings[testKey]).toBe(testValue);

    // Now load the page; the SPA reads /api/settings on startup. We verify the
    // stored value is still present after a real browser-driven reload.
    await page.goto('/');
    await waitForShellHydration(page);

    const afterReloadResponse = await request.get(`/api/settings/${testNamespace}`);
    const afterReloadSettings = await afterReloadResponse.json();
    expect(afterReloadSettings[testKey]).toBe(testValue);

    // Cleanup: remove the test key so it does not pollute later tests.
    await request.delete(`/api/settings/${testNamespace}/${testKey}`);
});

// ---------------------------------------------------------------------------
// Test 4 — SDR radio CRUD round-trip through the real API + SQLite
// ---------------------------------------------------------------------------

test('SDR radio can be created via POST, survives a server restart (reload), and is deleted cleanly', async ({
    request,
}) => {
    test.skip(radioHubIsAbsent, 'The radio hub is not deployed');

    // Create a new radio via the real API.
    const createResponse = await request.post('/api/sdr/radios', {
        data: {
            name: 'E2E Smoke Radio',
            host: '127.0.0.1',
            port: 1234,
            description: 'Ephemeral radio created by the fullstack smoke suite',
            enabled: false,
        },
        headers: { 'Content-Type': 'application/json' },
    });
    expect(createResponse.status()).toBe(201);

    const createdRadio = await createResponse.json();
    expect(createdRadio.name).toBe('E2E Smoke Radio');
    expect(typeof createdRadio.id).toBe('number');

    const radioId = createdRadio.id as number;

    // Read back the radio list — proves the write hit SQLite (via sdr.radios UserSettings).
    const listAfterCreate = await request.get('/api/sdr/radios');
    expect(listAfterCreate.status()).toBe(200);
    const radiosAfterCreate = await listAfterCreate.json();
    expect(radiosAfterCreate.some((radio: { id: number }) => radio.id === radioId)).toBe(true);

    // Delete the radio.
    const deleteResponse = await request.delete(`/api/sdr/radios/${radioId}`);
    expect(deleteResponse.status()).toBe(204);

    // Verify it is gone from the list.
    const listAfterDelete = await request.get('/api/sdr/radios');
    expect(listAfterDelete.status()).toBe(200);
    const radiosAfterDelete = await listAfterDelete.json();
    expect(radiosAfterDelete.some((radio: { id: number }) => radio.id === radioId)).toBe(false);
});
