import { sentinelSectionViteConfig } from '@sentinel/web-config/vite'

// Builds this package as a Module Federation remote into the web build, at
// remotes/radio/. Its `./register` entry is src/register.ts: it adds settings
// and a capability, never a map section, and draws no map.
export default sentinelSectionViteConfig('radio', {
  registerEntry: './src/register.ts',
  usesMap: false,
})
