<script setup lang="ts">
// Renders a docs page's Markdown body (Nuxt Content's minimark tree) as plain HTML elements, for the same
// reason as LegalBody: ContentRenderer would add a script chunk, and a CSP hash, per prose element.
// A heading written "2. Title" shows its number as a bracketed citation, as on the DocsPage board.
import type { VNode } from 'vue'

type MinimarkNode = string | [string, Record<string, unknown>, ...MinimarkNode[]]

const props = defineProps<{ nodes: MinimarkNode[] }>()
const { t } = useI18n()

// Only the elements the docs Markdown uses. Anything else renders its text alone. Links keep their href
// only when it is a path on this site or a heading on the page.
const allowed = new Set(['h2', 'h3', 'p', 'ul', 'ol', 'li', 'strong', 'em', 'a', 'code', 'pre', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'br', 'blockquote'])

const numbered = /^(\d+)\.\s+/

const text = (node: MinimarkNode): string => (typeof node === 'string' ? node : node.slice(2).map(child => text(child as MinimarkNode)).join(''))

// Tables and code blocks are regions, so each is named after the heading above it: screen reader users can
// tell them apart in the landmarks list. A second one under the same heading gets a number.
let heading = ''
const used = new Map<string, number>()
const regionLabel = (kind: 'table' | 'code') => {
  const base = heading ? t(`docs.${kind}Under`, { heading }) : t(`docs.${kind}`)
  const count = (used.get(base) ?? 0) + 1
  used.set(base, count)
  return count > 1 ? `${base} (${count})` : base
}

const render = (node: MinimarkNode): VNode | string => {
  if (typeof node === 'string') return node
  const [tag, attrs, ...children] = node
  if (tag === 'h2' || tag === 'h3') heading = text(node).replace(numbered, '')
  const kids = children.map(render)
  if (!allowed.has(tag)) return h('span', kids)
  if (tag === 'table') {
    // On a phone a table is wider than the column, so it scrolls sideways in a region keyboard users can focus.
    return h('div', { 'class': 'rv-docs-table', 'role': 'region', 'tabindex': 0, 'aria-label': regionLabel('table') }, [h('table', kids)])
  }
  if (tag === 'pre') {
    // Code scrolls sideways on a phone too, so it is a focusable region like a table.
    return h('pre', { 'role': 'region', 'tabindex': 0, 'aria-label': regionLabel('code') }, kids)
  }
  const safe: Record<string, unknown> = {}
  if (typeof attrs.id === 'string') safe.id = attrs.id
  if (tag === 'a' && typeof attrs.href === 'string' && /^(\/(?!\/)|#)/.test(attrs.href)) safe.href = attrs.href
  if (tag === 'h2' && typeof children[0] === 'string') {
    const match = numbered.exec(children[0])
    if (match) {
      return h('h2', safe, [
        h('span', { class: 'rv-docs-n' }, `[${match[1]}]`),
        ' ',
        h('span', [children[0].slice(match[0].length), ...kids.slice(1)]),
      ])
    }
  }
  return h(tag, safe, kids)
}

const Body = () => {
  heading = ''
  used.clear()
  return h('div', { class: 'rv-docs-body' }, props.nodes.map(render))
}
</script>

<template>
  <Body />
</template>
