<script setup lang="ts">
// Renders a legal document's Markdown body (Nuxt Content's minimark tree) as plain HTML elements.
// ContentRenderer would load one script chunk per prose element, and every chunk adds a hash to the
// page's Content-Security-Policy header, which Cloudflare caps at 2,000 characters a line.
import type { VNode } from 'vue'

type MinimarkNode = string | [string, Record<string, unknown>, ...MinimarkNode[]]

const props = defineProps<{ nodes: MinimarkNode[] }>()
const { t } = useI18n()

// Only the elements the legal Markdown uses. Anything else renders its text alone. Links keep their href
// only when it is a path on this site; external links need adding here when a document first uses one.
const allowed = new Set(['h3', 'h4', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'br'])

const render = (node: MinimarkNode): VNode | string => {
  if (typeof node === 'string') return node
  const [tag, attrs, ...children] = node
  const kids = children.map(render)
  if (!allowed.has(tag)) return h('span', kids)
  if (tag === 'table') {
    // On a phone a table is wider than the card, so it scrolls sideways in a region keyboard users can focus.
    return h('div', { 'class': 'rv-legal-table', 'role': 'region', 'tabindex': 0, 'aria-label': t('legal.table') }, [h('table', kids)])
  }
  const safe: Record<string, unknown> = {}
  if (typeof attrs.id === 'string') safe.id = attrs.id
  if (tag === 'a' && typeof attrs.href === 'string' && /^\/(?!\/)/.test(attrs.href)) safe.href = attrs.href
  return h(tag, safe, kids)
}

const Body = () => h('div', { class: 'rv-legal-body' }, props.nodes.map(render))
</script>

<template>
  <Body />
</template>
