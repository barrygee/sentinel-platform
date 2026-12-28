import { ref } from 'vue'
import type { SidebarPaneId } from '@sentinel/shell-api/constants/sidebarPanes'

/**
 * The sidebar pane on screen, or null while the sidebar is shut. `MapSidebar`
 * keeps it. A pane's contents stay mounted while it is hidden, so a section
 * reads this when it matters whether they can be seen (what counts as read).
 */
export const shownSidebarPane = ref<SidebarPaneId | null>(null)
