import { sentinelSectionViteConfig } from '@sentinel/web-config/vite'

// Builds this package as a Module Federation remote into
// the web build, at remotes/sdr-manager-remote/. Its `./register` entry is
// src/register.ts: it adds settings and a capability, never a map section.
export default sentinelSectionViteConfig('sdr-manager-remote', {
  registerEntry: './src/register.ts',
})
