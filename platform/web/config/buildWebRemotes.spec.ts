import { execSync } from 'node:child_process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readAppLayout, type AppLayout, type WebRemote } from './appLayout.ts'

vi.mock('node:child_process', () => ({ execSync: vi.fn() }))
vi.mock('./appLayout.ts', () => ({ readAppLayout: vi.fn() }))

/** Runs scripts/build-web-remotes.mts for an app with these remotes; returns what it printed. */
async function runScript(remoteIds: string[]): Promise<string> {
  const remotes = remoteIds.map((id) => ({ id, packageDirectory: `/app/${id}` }) as WebRemote)
  vi.mocked(readAppLayout).mockReturnValue({
    remotes,
    spaDistDirectory: '/app/spa-dist',
  } as AppLayout)
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.resetModules()
  await import('../../../scripts/build-web-remotes.mts')
  return log.mock.calls.flat().join('\n')
}

describe('scripts/build-web-remotes', () => {
  beforeEach(() => {
    vi.mocked(execSync).mockReset()
  })

  it("builds each remote in its own package's folder, in order", async () => {
    const printed = await runScript(['air', 'sdr-manager-local'])

    expect(vi.mocked(execSync).mock.calls).toEqual([
      ['npm run build', { cwd: '/app/air', stdio: 'inherit' }],
      ['npm run build', { cwd: '/app/sdr-manager-local', stdio: 'inherit' }],
    ])
    expect(printed).toBe('Building 2 remotes into /app/spa-dist: air, sdr-manager-local')
  })

  it('builds nothing for an app with no remotes, and says so', async () => {
    expect(await runScript([])).toBe('Building 0 remotes into /app/spa-dist: none')
    expect(execSync).not.toHaveBeenCalled()
  })

  it('fails at the first remote that does not build', async () => {
    vi.mocked(execSync).mockImplementationOnce(() => {
      throw new Error('vite build failed')
    })

    await expect(runScript(['air', 'sea'])).rejects.toThrow('vite build failed')
    expect(execSync).toHaveBeenCalledTimes(1)
  })
})
