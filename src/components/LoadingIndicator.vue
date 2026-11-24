<script setup>
defineProps({ message: { type: String, required: true } })
</script>

<template>
  <span class="loading-indicator" role="status" aria-live="polite">
    <span class="loading-spinner" aria-hidden="true"></span>
    <span>{{ message }}</span>
  </span>
</template>
