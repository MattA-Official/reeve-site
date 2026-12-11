<script setup lang="ts">
// Citation SiteHeader, from the Chrome-Citation boards. On inner pages it is one tile across the grid
// (Chrome-Citation-Inner). On the home page it is the top of the masthead card (Chrome-Citation-Home): the
// same logo, nav and Menu, but inside the hero, so it isn't the page's banner and its menu floats.
const props = withDefaults(defineProps<{ masthead?: boolean }>(), { masthead: false })
const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { launched, header, action, signIn } = useSiteLinks()

// The menu repeats the nav and the actions; with nothing to list there is no Menu button.
const hasMenu = computed(() => header.value.length > 0 || Boolean(action.value || signIn.value))
const menuOpen = ref(false)
const menuId = useId()

const menuButton = useTemplateRef<HTMLButtonElement>('menuButton')
const menu = useTemplateRef<HTMLElement>('menu')

function closeMenu() {
  menuOpen.value = false
  // The masthead's menu is a popover: it opens and closes in the browser, and reports both with `toggle`.
  if (props.masthead && menu.value?.matches(':popover-open')) menu.value.hidePopover()
}

// The masthead's Menu button opens its popover without script (popovertarget); this keeps aria-expanded in step.
// It also moves focus into the menu on opening, since the open menu covers the Menu button.
function onToggle(event: Event) {
  menuOpen.value = (event as ToggleEvent).newState === 'open'
  if (menuOpen.value) menu.value?.querySelector<HTMLElement>('.rv-menu-close')?.focus()
}

// The open popover covers the Menu button and the page behind it, so the menu closes when focus leaves it:
// Shift+Tab back to the Menu button, or Tab past its last link.
function onFocusOut(event: FocusEvent) {
  if (!props.masthead || !menuOpen.value) return
  const next = event.relatedTarget
  if (next instanceof Node && menu.value?.contains(next)) return
  closeMenu()
}

// Close the menu when the page changes, and on Escape (focus returns to the Menu button).
watch(() => route.fullPath, closeMenu)

// The menu only shows below breakpoint-nav. If the page widens past it while the menu is open, close the
// menu so it doesn't reappear open, with aria-expanded still true, when the page narrows again.
const headerEl = useTemplateRef<HTMLElement>('headerEl')
let observer: ResizeObserver | undefined
onMounted(() => {
  const page = headerEl.value?.closest<HTMLElement>('.rv-page')
  if (!headerEl.value || !page) return
  const navBreakpoint = Number.parseFloat(getComputedStyle(headerEl.value).getPropertyValue('--breakpoint-nav'))
  observer = new ResizeObserver(([entry]) => {
    if (menuOpen.value && entry && entry.contentRect.width >= navBreakpoint) closeMenu()
  })
  observer.observe(page)
})
onBeforeUnmount(() => observer?.disconnect())

function closeOnEscape() {
  if (!menuOpen.value) return
  closeMenu()
  menuButton.value?.focus()
}
</script>

<template>
  <component
    :is="masthead ? 'div' : 'header'"
    ref="headerEl"
    :class="masthead ? 'rv-masthead-bar' : 'rv-header'"
    @keydown.escape="closeOnEscape"
  >
    <div class="rv-header-tile">
      <div class="rv-header-in">
        <SiteLogo>
          <span
            v-if="!launched"
            class="rv-badge"
          >{{ t('header.badge') }}</span>
        </SiteLogo>
        <nav
          v-if="header.length"
          class="rv-nav"
          :aria-label="t('header.navLabel')"
        >
          <NuxtLink
            v-for="link in header"
            :key="link.to"
            :to="localePath(link.to)"
          >
            {{ t(link.label) }}
          </NuxtLink>
        </nav>
        <div
          v-if="action || signIn"
          class="rv-header-actions"
        >
          <NuxtLink
            v-if="signIn"
            class="rv-signin"
            :to="localePath(signIn.to)"
          >
            {{ t(signIn.label) }}
          </NuxtLink>
          <NuxtLink
            v-if="action"
            class="rv-btn rv-btn-primary rv-btn-s"
            :to="localePath(action.to)"
          >
            {{ t(action.label) }}
          </NuxtLink>
        </div>
        <button
          v-if="hasMenu"
          ref="menuButton"
          type="button"
          class="rv-menu-btn"
          :aria-expanded="menuOpen"
          :aria-controls="menuId"
          :popovertarget="masthead ? menuId : undefined"
          @click="masthead || (menuOpen = !menuOpen)"
        >
          {{ t('header.menu') }}
        </button>
      </div>
      <nav
        v-if="hasMenu"
        :id="menuId"
        ref="menu"
        class="rv-menu"
        :aria-label="t('header.menuLabel')"
        :hidden="masthead ? undefined : !menuOpen"
        :popover="masthead ? '' : undefined"
        @toggle="onToggle"
        @focusout="onFocusOut"
      >
        <button
          v-if="masthead"
          type="button"
          class="rv-menu-close"
          :popovertarget="menuId"
          popovertargetaction="hide"
        >
          {{ t('header.closeMenu') }}
        </button>
        <NuxtLink
          v-for="link in header"
          :key="link.to"
          :to="localePath(link.to)"
        >
          {{ t(link.label) }}
        </NuxtLink>
        <NuxtLink
          v-if="signIn"
          :to="localePath(signIn.to)"
        >
          {{ t(signIn.label) }}
        </NuxtLink>
        <NuxtLink
          v-if="action"
          class="rv-btn rv-btn-primary rv-btn-s"
          :to="localePath(action.to)"
        >
          {{ t(action.label) }}
        </NuxtLink>
      </nav>
    </div>
  </component>
</template>
