<script setup lang="ts">
import { ref } from 'vue'
import BaseButton from '@sentinel/ui/base/BaseButton.vue'
import { getConfigExports } from '@sentinel/shell-api/shell/configExports'

// "Export everything" control. Writes the app's settings, plus every file that
// another part of the app keeps outside them and registered
// (`registerConfigExport`: the SDR section's data files, this machine's SDR
// Manager config), into a single user-chosen directory. Core names only its own
// file, so an app without a part never asks for that part's.
const SETTINGS_EXPORT = {
  url: '/api/settings/config/preview',
  filename: 'sentinel_config.json',
}

// Transient confirmation/error text shown beside the button.
const status = ref('')

// Briefly surface a status message, then clear it. Errors are held longer than
// the success line so the user has time to read what failed.
function showStatus(message: string, isError: boolean): void {
  status.value = message
  setTimeout(() => (status.value = ''), isError ? 6000 : 3000)
}

// Fetch one config endpoint and return it as a pretty-printed JSON string ready
// to write to disk, matching the single-file EXPORT formatting elsewhere.
async function fetchConfigJson(url: string): Promise<string> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return JSON.stringify(await res.json(), null, 2)
}

// Export the settings and every registered file together into a single
// user-chosen directory. Prefers the File System Access directory picker so
// they land side by side in one folder; where that API is unavailable
// (Firefox/Safari) it falls back to downloading the files individually.
async function exportAllConfigs(): Promise<void> {
  status.value = ''
  let files: { filename: string; content: string }[]
  try {
    files = [
      {
        filename: SETTINGS_EXPORT.filename,
        content: await fetchConfigJson(SETTINGS_EXPORT.url),
      },
    ]
  } catch (err) {
    showStatus('Export failed: ' + (err as Error).message, true)
    return
  }
  // Another part's file is a bonus, not a requirement: one that can't be read
  // now (its service down, or its console signed out) is left out and named in
  // the status line, rather than failing the settings file.
  const skipped: string[] = []
  for (const extra of getConfigExports()) {
    try {
      files.push({
        filename: extra.filename,
        content: JSON.stringify(await extra.read(), null, 2),
      })
    } catch (err) {
      skipped.push(`skipped ${extra.filename}: ${(err as Error).message}`)
    }
  }
  const fileCount = files.length === 1 ? '1 file' : `${files.length} files`
  const skippedNote = skipped.length > 0 ? ` — ${skipped.join('; ')}` : ''

  if ('showDirectoryPicker' in window) {
    try {
      // The File System Access API isn't in the TS DOM lib; cast to its shape.
      const pickDirectory = (
        window as unknown as {
          showDirectoryPicker: () => Promise<FileSystemDirectoryHandle>
        }
      ).showDirectoryPicker
      const directoryHandle = await pickDirectory()
      for (const file of files) {
        const fileHandle = await directoryHandle.getFileHandle(file.filename, { create: true })
        const writable = await fileHandle.createWritable()
        await writable.write(file.content)
        await writable.close()
      }
      showStatus(`Exported ${fileCount}${skippedNote}`, skipped.length > 0)
      return
    } catch (err) {
      // A user cancelling the directory picker is not an error — say nothing.
      if (err instanceof DOMException && err.name === 'AbortError') return
      showStatus('Export failed: ' + (err as Error).message, true)
      return
    }
  }

  // Fallback: no directory picker, so trigger one download per file. The browser
  // routes them all to the same Downloads folder — a single directory in spirit.
  for (const file of files) {
    const blob = new Blob([file.content], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = file.filename
    anchor.click()
    URL.revokeObjectURL(url)
  }
  showStatus(`Downloaded ${fileCount}${skippedNote}`, skipped.length > 0)
}
</script>

<template>
  <div class="settings-export-all-wrap">
    <div class="settings-export-all-action">
      <BaseButton
        variant="ghost"
        class="settings-config-btn"
        style="--ba-ghost-hover-color: rgba(var(--ink-rgb), 0.95)"
        @click="exportAllConfigs"
        >EXPORT ALL</BaseButton
      >
      <span v-if="status" class="settings-export-all-status" role="status">{{ status }}</span>
    </div>
  </div>
</template>

<style scoped>
.settings-export-all-wrap {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.settings-export-all-action {
  display: flex;
  align-items: center;
  gap: 10px;
}

.settings-export-all-status {
  font-family: 'Barlow', 'Helvetica Neue', Arial, sans-serif;
  font-size: var(--settings-text-small);
  color: rgba(var(--ink-rgb), 0.5);
}
</style>
