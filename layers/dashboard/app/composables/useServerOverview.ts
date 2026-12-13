// One server's overview from /api/servers/<id>/overview, fetched again whenever the switcher changes.
import type { OwnerOverview } from '~~/server/utils/owner-store'

type Wire<T> = T extends Date ? string : T extends object ? { [K in keyof T]: Wire<T[K]> } : T
export type Overview = Wire<OwnerOverview>

export function useServerOverview(serverId: Ref<string | null>) {
  const overview = ref<Overview | null>(null)
  const failed = ref<number | null>(null)
  const { statusOf, announcement, selected } = useDashboard()
  const { t } = useI18n()

  watch(serverId, async (id) => {
    overview.value = null
    failed.value = null
    if (!id) return
    const server = selected.value?.name ?? ''
    announcement.value = t('dashboard.state.loadingServer', { server })
    try {
      overview.value = await $fetch<Overview>(`/api/servers/${id}/overview`)
      announcement.value = t('dashboard.state.loaded', { server })
    }
    catch (error) {
      failed.value = statusOf(error) ?? 500
      announcement.value = ''
    }
  }, { immediate: true })

  return { overview, failed }
}
