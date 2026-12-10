<script lang="ts">
  import ThreadIcon from 'phosphor-svelte/lib/ScribbleLoopIcon';
  import type { TimelineItemView } from '#src/generated/protocol';
  import { i18n } from '#lib/i18n.js';
  import { senderDisplayName } from '#lib/personas/persona.js';
  import { preferences } from '#lib/settings/preferences.svelte.js';
  import Avatar from '#lib/ui/primitives/Avatar.svelte';
  import { replyText } from '../messages/reply-fallback.js';
  import { replyPreviewBody } from '../messages/reply-preview.js';

  interface Props {
    item: TimelineItemView;
    rootId: string;
    rootItem: TimelineItemView | null;
    showHeader: boolean;
    highlighted: boolean;
    unread: boolean;
    onOpen: (rootId: string, targetId: string | null) => void;
  }

  let { item, rootId, rootItem, showHeader, highlighted, unread, onOpen }: Props = $props();
  const header = $derived(
    (item.in_reply_to?.event_id === rootId ? replyText(item.in_reply_to, i18n.t) : '') ||
      (rootItem === null ? '' : replyPreviewBody(rootItem.content)) ||
      i18n.t('timeline.thread')
  );
  const body = $derived(replyPreviewBody(item.content) || i18n.t('timeline.threadOpen'));
  const open = () => onOpen(rootId, item.event_id);
</script>

{#if showHeader}
  <button type="button" class="line header" onclick={open}>
    <ThreadIcon size={16} aria-hidden="true" />
    <span class="text">{header}</span>
  </button>
{/if}
<button type="button" class="line" class:highlighted class:unread onclick={open}>
  <Avatar
    class="inline-thread-avatar"
    size="tiny"
    id={item.sender}
    name={senderDisplayName(item)}
    src={item.sender_avatar}
  />
  <span class="text" class:mentioned={preferences.highlightMentions && item.mention !== 'none'}
    >{body}</span
  >
</button>

<style>
  .line {
    align-items: center;
    background: transparent;
    border: 0;
    color: color-mix(
      in srgb,
      var(--bg-on-container) var(--read-text-strength, 65%),
      var(--bg-container)
    );
    cursor: pointer;
    display: flex;
    font: inherit;
    font-size: var(--font-size-small);
    gap: var(--space-200);
    padding-block: var(--space-050);
    padding-inline: calc(var(--page-gutter) + var(--avatar-size-small) + var(--timeline-row-gap))
      var(--page-gutter);
    text-align: start;
    width: 100%;
  }

  .header {
    color: var(--primary-main);
  }

  .unread {
    color: var(--bg-on-container);
  }

  .unread::after {
    background: var(--primary-main);
    block-size: 0.375rem;
    border-radius: 50%;
    content: '';
    flex: none;
    inline-size: 0.375rem;
  }

  .line:hover,
  .line.highlighted {
    background: var(--bg-container-active);
  }

  .line :global(svg),
  .line :global(.inline-thread-avatar) {
    --avatar-size: 1rem;

    flex: none;
  }

  .text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mentioned {
    color: var(--crit-main);
  }
</style>
