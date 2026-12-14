<script setup lang="ts">
import { isDark } from '../logics'

defineProps<{
  conversation?: 'none'
}>()

// Twitter's script comes only to a page with a tweet on it (none has one now), not to every page
onMounted(() => {
  const w = window as Window & { twttr?: { widgets: { load: () => void } } }
  if (w.twttr)
    return w.twttr.widgets.load()
  // a second tweet before the script has run: the one on its way reads every tweet on the page
  if (document.querySelector('script[src="https://platform.twitter.com/widgets.js"]'))
    return
  const s = document.createElement('script')
  s.async = true
  s.src = 'https://platform.twitter.com/widgets.js'
  document.head.append(s)
})
</script>

<template>
  <div class="flex items-center justify-center">
    <blockquote
      class="twitter-tweet"
      :data-theme="isDark ? 'dark' : 'light'"
      :data-conversation="conversation ? conversation : undefined"
    >
      <slot />
    </blockquote>
  </div>
</template>
