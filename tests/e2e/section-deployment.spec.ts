import { test, expect, type Page } from './support/test';
import { isDeployed } from './support/sectionDeployment';
import { isSdrManagerLocalOnly } from './support/appMode';

/**
 * What the platform installs on its own: no section, and the radio hub and the
 * two SDR Manager services as SENTINEL_E2E_SECTIONS says (see
 * support/sectionDeployment.ts). The sections' own deployment checks are for
 * the apps that have them.
 */

// SDR Manager-only mode runs one service and has no map app to check.
test.skip(isSdrManagerLocalOnly, 'SDR Manager-only mode has no map app');

const SECTION_IDS = ['air', 'space', 'sea', 'comms', 'sdr'] as const;
const PLATFORM_SERVICE_IDS = ['radio', 'sdr-manager-local', 'sdr-manager-remote'] as const;

interface DeployedService {
    id: string;
    kind: string;
    remoteEntry: string;
}

/** Waits until the Vue shell is fully mounted (its footer is up) and the router has settled. */
async function waitForShellHydration(page: Page): Promise<void> {
    // Not the section nav: an install with no section has none.
    await expect(page.locator('#settings-btn')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main#main')).toBeAttached();
}

test('/api/app/sections lists the platform services that run, and no section', async ({
    request,
}) => {
    const response = await request.get('/api/app/sections');
    expect(response.status()).toBe(200);
    const { sections } = (await response.json()) as { sections: DeployedService[] };

    expect(sections.map((service) => service.id).sort()).toEqual(
        PLATFORM_SERVICE_IDS.filter((serviceId) => isDeployed(serviceId)),
    );
    for (const service of sections) {
        expect(service.kind).not.toBe('section');
    }
});

for (const serviceId of PLATFORM_SERVICE_IDS) {
    test(`the ${serviceId} remote is served uncached when deployed, and withheld when not`, async ({
        request,
    }) => {
        const response = await request.get(`/remotes/${serviceId}/remoteEntry.js`);
        if (!isDeployed(serviceId)) {
            expect(response.status()).toBe(404);
            return;
        }
        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toContain('javascript');
        expect(response.headers()['cache-control']).toContain('no-cache');
    });
}

for (const sectionId of SECTION_IDS) {
    test(`${sectionId} leaves no trace: no remote, no nav, and its route falls back`, async ({
        page,
        request,
    }) => {
        expect((await request.get(`/remotes/${sectionId}/remoteEntry.js`)).status()).toBe(404);

        await page.goto(`/${sectionId}/`);
        await waitForShellHydration(page);

        await expect(page).toHaveURL(/:\d+\/$/);
        await expect(page.getByRole('navigation', { name: /domains/i })).toHaveCount(0);
    });
}

test('the radio API answers with JSON when the hub runs, and is not served when it does not', async ({
    request,
}) => {
    const response = await request.get('/api/sdr/radios');
    const isJson = (response.headers()['content-type'] ?? '').includes('application/json');
    if (!isDeployed('radio')) {
        // Never a radio list: at most the app's own page, for an unknown path.
        expect(response.ok() && isJson).toBe(false);
        return;
    }
    expect(response.status()).toBe(200);
    expect(isJson).toBe(true);
    expect(Array.isArray(await response.json())).toBe(true);
});
