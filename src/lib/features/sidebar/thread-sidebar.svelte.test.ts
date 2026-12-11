// @vitest-environment happy-dom

import { afterEach, expect, test, vi } from 'vitest';
import type { CoreEvent, ThreadSidebarChange } from '#src/generated/protocol';
import type { CoreClient } from '#lib/core/client.svelte.js';
import { createCoreStub } from '#lib/core/__mocks__/context.js';
import { timelineItem } from '../../../../tests/e2e/fixtures/timeline-items';

import { settleFirstRoom } from '#lib/rooms/first-room-gate.js';
import { THREAD_ACTIVITY_WINDOW } from '#lib/rooms/thread-roots.svelte.js';
import { setPreference } from '#lib/settings/preferences.svelte.js';
import { ThreadSidebar } from './thread-sidebar.svelte.js';

settleFirstRoom();

afterEach(() => {
  setPreference('showActiveThreadsInSidebar', true);
  vi.useRealTimers();
});

const room = '!room:example.org';
const other = '!other:example.org';

type Stub = ReturnType<typeof createCoreStub>;

function thread(
  id: string,
  title: string,
  timestamp: number,
  extra: Partial<Extract<ThreadSidebarChange, { op: 'thread' }>> = {}
): ThreadSidebarChange {
  return {
    op: 'thread',
    room_id: room,
    root_id: `$${id}:example.test`,
    timestamp,
    active: true,
    mention: null,
    root: { ...timelineItem(id, title), timestamp },
    ...extra,
  };
}

/** The unread replies the core counts in each thread it holds replies of. */
function threadCounts(counts: Record<string, number>) {
  return {
    main: { unread: 0, notifying: 0, highlight: 0, receipt_event_id: null },
    server_notifications: 0,
    server_highlights: 0,
    unthreaded_receipt_timestamp: null,
    threads: Object.entries(counts).map(([root_event_id, unread]) => ({
      root_event_id,
      unread,
      notifying: 0,
      highlight: 0,
      receipt_event_id: null,
    })),
  };
}

/** The core computed a room's row in the room list again, as when its counts may have moved. */
function roomRowRefreshed(roomId: string): CoreEvent {
  return {
    type: 'room_list_diff',
    subscription: 1,
    diffs: [{ op: 'set', index: 0, value: { room_id: roomId } }],
    sections: null,
  } as CoreEvent;
}

/** How long the sidebar gathers the refreshes of a room before it asks for its counts. */
const COUNT_DELAY = 250;

async function withSidebar(
  setup: (core: Stub) => void,
  run: (
    core: Stub,
    sidebar: ThreadSidebar,
    push: (...changes: ThreadSidebarChange[]) => Promise<void>,
    emit: (event: CoreEvent) => void
  ) => Promise<void> | void
): Promise<void> {
  const core = createCoreStub();
  const listeners: ((event: CoreEvent) => void)[] = [];
  core.subscribeEvents.mockImplementation((listener) => {
    listeners.push(listener);
    return () => {};
  });
  setup(core);
  const sidebar = new ThreadSidebar(core as unknown as CoreClient);
  sidebar.start();
  await vi.advanceTimersByTimeAsync(0);
  const push = async (...changes: ThreadSidebarChange[]) => {
    for (const listener of listeners) {
      listener({ type: 'thread_sidebar_view_diff', subscription: 1, changes });
    }
    await vi.advanceTimersByTimeAsync(0);
  };
  const emit = (event: CoreEvent) => {
    for (const listener of listeners) listener(event);
  };
  try {
    await run(core, sidebar, push, emit);
  } finally {
    sidebar.stop();
  }
}

function titles(sidebar: ThreadSidebar, roomId = room) {
  return sidebar.rows(roomId).map(({ title, pinned, unread }) => [title, pinned, unread]);
}

test('starting opens one view and asks for nothing else', async () => {
  vi.useFakeTimers();
  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$p:example.test' }], dismissed: [] },
      });
    },
    (core, sidebar) => {
      expect(sidebar.ready).toBe(true);
      expect(sidebar.hasPin(room, '$p:example.test')).toBe(true);
      expect(core.rpc.timeline.subscribeThreadSidebar).toHaveBeenCalledOnce();
      expect(core.rpc.timeline.discoverThreads).not.toHaveBeenCalled();
      expect(core.rpc.timeline.listThreads).not.toHaveBeenCalled();
      expect(core.rpc.timeline.eventItems).not.toHaveBeenCalled();
      expect(core.rpc.notifications.inbox).not.toHaveBeenCalled();
      expect(core.rpc.account.setThreadPin).not.toHaveBeenCalled();
    }
  );
});

test('pins survive the activity cutoff and only recent activity adds a row', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$pinned:example.test' }], dismissed: [] },
      });
    },
    async (_core, sidebar, push) => {
      await push(
        thread('pinned', 'Pinned topic', now - THREAD_ACTIVITY_WINDOW - 1, { active: false }),
        thread('active', 'Active topic', now - THREAD_ACTIVITY_WINDOW + 50),
        thread('old', 'Old topic', now - THREAD_ACTIVITY_WINDOW - 1)
      );

      expect(titles(sidebar)).toEqual([
        ['Pinned topic', true, false],
        ['Active topic', false, false],
      ]);

      await vi.advanceTimersByTimeAsync(50);
      expect(titles(sidebar)).toEqual([['Pinned topic', true, false]]);
    }
  );
});

test('a pin without a root yet still has a row', async () => {
  vi.useFakeTimers();
  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$p:example.test' }], dismissed: [] },
      });
    },
    (_core, sidebar) => {
      expect(sidebar.rows(room).map(({ id, title }) => [id, title])).toEqual([
        ['$p:example.test', ''],
      ]);
    }
  );
});

test('a push without a root keeps the title it had', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  await withSidebar(
    () => {},
    async (_core, sidebar, push) => {
      await push(thread('a', 'First title', now - 1000));
      await push(thread('a', '', now - 10, { root: null }));

      expect(sidebar.rows(room)).toMatchObject([{ title: 'First title', timestamp: now - 10 }]);
    }
  );
});

test('a removed or dismissed thread leaves the list', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  await withSidebar(
    () => {},
    async (_core, sidebar, push) => {
      await push(thread('a', 'A', now - 10), thread('b', 'B', now - 20));
      await push({ op: 'removed', room_id: room, root_id: '$a:example.test' });
      expect(titles(sidebar)).toEqual([['B', false, false]]);

      await push(
        { op: 'document', pins: [], dismissed: [{ room_id: room, event_id: '$b:example.test' }] },
        { op: 'removed', room_id: room, root_id: '$b:example.test' }
      );
      expect(sidebar.rows(room)).toEqual([]);
      expect(sidebar.isDismissed(room, '$b:example.test')).toBe(true);
    }
  );
});

test('showActiveThreadsInSidebar keeps only pins', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  setPreference('showActiveThreadsInSidebar', false);
  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$pinned:example.test' }], dismissed: [] },
      });
    },
    async (_core, sidebar, push) => {
      await push(
        thread('pinned', 'Pinned topic', now - 5, { active: false }),
        thread('active', 'Active topic', now - 5)
      );

      expect(titles(sidebar)).toEqual([['Pinned topic', true, false]]);
      expect(sidebar.isAutoListed(room, '$active:example.test')).toBe(false);
    }
  );
});

test('a mention is unread until the open room publishes its read state', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  await withSidebar(
    () => {},
    async (_core, sidebar, push) => {
      await push(
        thread('m', 'Mentioned topic', now - 500, {
          mention: { timestamp: now - 500, unread: true },
        })
      );
      expect(titles(sidebar)).toEqual([['Mentioned topic', false, true]]);
      expect(sidebar.isAutoListed(room, '$m:example.test')).toBe(true);

      await vi.advanceTimersByTimeAsync(1000);
      sidebar.publishUnread(room, new Map());
      expect(titles(sidebar)).toEqual([['Mentioned topic', false, false]]);

      sidebar.publishUnread(room, new Map([['$m:example.test', { fresh: true, replies: 1 }]]));
      expect(titles(sidebar)).toEqual([['Mentioned topic', false, true]]);
    }
  );
});

test('remembered roots title a thread and replies list it at once', async () => {
  vi.useFakeTimers();
  await withSidebar(
    () => {},
    (_core, sidebar) => {
      sidebar.noteReply(room, '$r:example.test', timelineItem('r', 'Reply topic'));
      expect(titles(sidebar)).toEqual([['Reply topic', false, false]]);

      sidebar.remember(room, [{ ...timelineItem('r', 'Renamed topic'), timestamp: Date.now() }]);
      expect(titles(sidebar)).toEqual([['Renamed topic', false, false]]);
    }
  );
});

test('pinning and dismissing are plain writes that the core pushes back', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  await withSidebar(
    (core) => {
      core.rpc.account.setThreadPin.mockResolvedValue({ pins: [], dismissed: [] });
      core.rpc.account.setThreadDismissed.mockResolvedValue({ pins: [], dismissed: [] });
    },
    async (core, sidebar, push) => {
      await sidebar.togglePin(room, '$a:example.test', timelineItem('a', 'A'));
      expect(core.rpc.account.setThreadPin).toHaveBeenCalledExactlyOnceWith({
        room_id: room,
        event_id: '$a:example.test',
        pinned: true,
      });
      expect(sidebar.hasPin(room, '$a:example.test')).toBe(false);

      await push({
        op: 'document',
        pins: [{ room_id: room, event_id: '$a:example.test' }],
        dismissed: [],
      });
      expect(sidebar.hasPin(room, '$a:example.test')).toBe(true);
      expect(titles(sidebar)).toEqual([['A', true, false]]);

      await sidebar.togglePin(room, '$a:example.test');
      expect(core.rpc.account.setThreadPin).toHaveBeenLastCalledWith({
        room_id: room,
        event_id: '$a:example.test',
        pinned: false,
      });

      await push(
        {
          op: 'document',
          pins: [],
          dismissed: [{ room_id: room, event_id: '$b:example.test' }],
        },
        thread('b', 'B', now - 5)
      );
      sidebar.noteReply(room, '$b:example.test', null);
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.account.setThreadDismissed).toHaveBeenCalledExactlyOnceWith({
        room_id: room,
        event_id: '$b:example.test',
        dismissed: false,
      });
    }
  );
});

test('rooms that become visible together are sent in one request', async () => {
  vi.useFakeTimers();
  await withSidebar(
    () => {},
    async (core, sidebar) => {
      sidebar.discover(room, 'a');
      sidebar.discover(other, 'a');
      sidebar.discover('!third:example.org', 'a', false);
      await vi.advanceTimersByTimeAsync(0);

      expect(core.rpc.timeline.discoverThreads.mock.calls.map(([params]) => params)).toEqual([
        { subscription: 1, room_ids: [room, other], include_active: true },
        { subscription: 1, room_ids: ['!third:example.org'], include_active: false },
      ]);
    }
  );
});

test('a new revision of a searched room costs no request unless the room went stale', async () => {
  vi.useFakeTimers();
  await withSidebar(
    () => {},
    async (core, sidebar, push) => {
      sidebar.discover(room, 'a');
      await vi.advanceTimersByTimeAsync(0);
      sidebar.discover(room, 'b');
      sidebar.discover(room, 'c');
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledOnce();

      await push({ op: 'stale', room_ids: [other] });
      sidebar.discover(room, 'd');
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledOnce();

      await push({ op: 'stale', room_ids: [room] });
      sidebar.discover(room, 'd');
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledOnce();
      sidebar.discover(room, 'e');
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledTimes(2);

      await push({ op: 'stale', room_ids: null });
      sidebar.discover(room, 'f');
      await vi.advanceTimersByTimeAsync(0);
      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledTimes(3);
    }
  );
});

test('changing the preference searches the room again', async () => {
  vi.useFakeTimers();
  await withSidebar(
    () => {},
    async (core, sidebar) => {
      sidebar.discover(room, 'a', false);
      await vi.advanceTimersByTimeAsync(0);
      sidebar.discover(room, 'a', true);
      await vi.advanceTimersByTimeAsync(0);

      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledTimes(2);
    }
  );
});

test('a failed request is made again on the next visit', async () => {
  vi.useFakeTimers();
  await withSidebar(
    (core) => {
      core.rpc.timeline.discoverThreads.mockRejectedValueOnce(new Error('gone'));
    },
    async (core, sidebar) => {
      sidebar.discover(room, 'a');
      await vi.advanceTimersByTimeAsync(0);
      sidebar.discover(room, 'a');
      await vi.advanceTimersByTimeAsync(0);

      expect(core.rpc.timeline.discoverThreads).toHaveBeenCalledTimes(2);
    }
  );
});

test('stopping closes the view and forgets every room', async () => {
  vi.useFakeTimers();
  const core = createCoreStub();
  const sidebar = new ThreadSidebar(core as unknown as CoreClient);
  sidebar.start();
  await vi.advanceTimersByTimeAsync(0);
  sidebar.discover(room, 'a');

  sidebar.stop();
  await vi.advanceTimersByTimeAsync(0);

  expect(core.rpc.timeline.unsubscribe).toHaveBeenCalledExactlyOnceWith({ subscription: 1 });
  expect(core.rpc.timeline.discoverThreads).not.toHaveBeenCalled();
  expect(sidebar.ready).toBe(false);
});

test('a thread with unread replies has an unread row in a room that was never opened', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  const setup = (core: Stub) => {
    core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
      threadCounts({ '$active:example.test': 2 })
    );
  };
  const unreadOnLoad = async (
    core: Stub,
    sidebar: ThreadSidebar,
    push: (...changes: ThreadSidebarChange[]) => Promise<void>
  ) => {
    await push(thread('active', 'Active topic', now - 500));

    expect(titles(sidebar)).toEqual([['Active topic', false, true]]);
    expect(core.rpc.timeline.unreadDiagnostics).toHaveBeenCalledExactlyOnceWith({ room_id: room });
  };

  await withSidebar(setup, unreadOnLoad);
  // A reload starts again from what the core counts.
  await withSidebar(setup, unreadOnLoad);
});

test('a pinned thread with unread replies has an unread row in a room that was never opened', async () => {
  vi.useFakeTimers();

  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$pinned:example.test' }], dismissed: [] },
      });
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
        threadCounts({ '$pinned:example.test': 1 })
      );
    },
    async (_core, sidebar) => {
      await vi.advanceTimersByTimeAsync(0);

      expect(sidebar.rows(room).map(({ id, unread }) => [id, unread])).toEqual([
        ['$pinned:example.test', true],
      ]);
    }
  );
});

test('a thread row follows the count of its thread each time the core refreshes the row of its room', async () => {
  vi.useFakeTimers();
  const now = Date.now();

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
        threadCounts({ '$active:example.test': 0 })
      );
    },
    async (core, sidebar, push, emit) => {
      const unreadOnceRoomCounts = async (count: number) => {
        core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
          threadCounts({ '$active:example.test': count })
        );
        emit(roomRowRefreshed(room));
        await vi.advanceTimersByTimeAsync(COUNT_DELAY);
        return sidebar.rows(room).map(({ unread }) => unread);
      };
      await push(thread('active', 'Active topic', now - 500));
      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([false]);

      // A reply arrives through sync, then the thread is read on another device.
      expect(await unreadOnceRoomCounts(1)).toEqual([true]);
      expect(await unreadOnceRoomCounts(0)).toEqual([false]);
    }
  );
});

test('the page of an open room decides for its threads until it lets go of the room', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  // The receipt of a thread read here takes a while to reach the core's counts.
  const stillUnread = threadCounts({ '$active:example.test': 2 });
  const onItsWay = Promise.withResolvers<typeof stillUnread>();

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(stillUnread);
    },
    async (core, sidebar, push, emit) => {
      const refreshed = async () => {
        emit(roomRowRefreshed(room));
        await vi.advanceTimersByTimeAsync(COUNT_DELAY);
        return sidebar.rows(room).map(({ unread }) => unread);
      };
      await push(thread('active', 'Active topic', now - 500));
      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([true]);

      // The room is opened and its thread read while the core is counting:
      // neither that count nor a later refresh undoes what the page publishes.
      core.rpc.timeline.unreadDiagnostics.mockReturnValueOnce(onItsWay.promise);
      await refreshed();
      sidebar.publishUnread(room, new Map());
      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([false]);
      onItsWay.resolve(stillUnread);
      expect(await refreshed()).toEqual([false]);
      expect(core.rpc.timeline.unreadDiagnostics).toHaveBeenCalledTimes(2);

      // The room is left: what its page published stays until the core counts again.
      sidebar.releaseUnread(room);
      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([false]);
      expect(await refreshed()).toEqual([true]);
    }
  );
});

test('an unread mention keeps its row unread only in a thread the core does not count', async () => {
  vi.useFakeTimers();
  const now = Date.now();

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
        threadCounts({ '$counted:example.test': 0 })
      );
    },
    async (_core, sidebar, push) => {
      await push(
        // Read on another device since the inbox was loaded: the core counts it as read.
        thread('counted', 'Counted topic', now - 400, {
          mention: { timestamp: now - 400, unread: true },
        }),
        // Its replies are older than the events the core holds: only the inbox knows.
        thread('uncounted', 'Uncounted topic', now - 500, {
          mention: { timestamp: now - 500, unread: true },
        })
      );

      expect(sidebar.rows(room).map(({ title, unread }) => [title, unread])).toEqual([
        ['Counted topic', false],
        ['Uncounted topic', true],
      ]);
    }
  );
});

test('a mention sent after its room was counted marks its row before the next count', async () => {
  vi.useFakeTimers();
  const at = Date.now() - 400;

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(
        threadCounts({ '$counted:example.test': 0 })
      );
    },
    async (core, sidebar, push) => {
      await push(
        thread('counted', 'Counted topic', at, { mention: { timestamp: at, unread: false } })
      );
      await vi.advanceTimersByTimeAsync(1000);
      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([false]);

      await push(
        thread('counted', 'Counted topic', at, {
          mention: { timestamp: Date.now(), unread: true },
        })
      );

      expect(sidebar.rows(room).map(({ unread }) => unread)).toEqual([true]);
      expect(core.rpc.timeline.unreadDiagnostics).toHaveBeenCalledTimes(1);
    }
  );
});

test('only a room with thread rows is asked for its counts', async () => {
  vi.useFakeTimers();
  const now = Date.now();

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(threadCounts({}));
    },
    async (core, _sidebar, push, emit) => {
      await push(thread('active', 'Active topic', now - 500));
      emit(roomRowRefreshed(other));
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);

      expect(core.rpc.timeline.unreadDiagnostics).toHaveBeenCalledExactlyOnceWith({
        room_id: room,
      });
    }
  );
});

test('rows that come to a room while it is being counted cost no other count', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  const counting = Promise.withResolvers<ReturnType<typeof threadCounts>>();

  await withSidebar(
    (core) => {
      core.rpc.timeline.subscribeThreadSidebar.mockResolvedValue({
        subscription: 1,
        sidebar: { pins: [{ room_id: room, event_id: '$pinned:example.test' }], dismissed: [] },
      });
      core.rpc.timeline.unreadDiagnostics.mockReturnValue(counting.promise);
    },
    async (core, sidebar, push) => {
      await vi.advanceTimersByTimeAsync(0);
      await push(thread('active', 'Active topic', now - 500));
      expect(sidebar.rows(room)).toHaveLength(2);

      counting.resolve(threadCounts({}));
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);
      expect(core.rpc.timeline.unreadDiagnostics).toHaveBeenCalledTimes(1);
    }
  );
});

test('a burst of refreshes of a room costs one count, and one more for those that came during it', async () => {
  vi.useFakeTimers();
  const now = Date.now();
  const slow = Promise.withResolvers<ReturnType<typeof threadCounts>>();

  await withSidebar(
    (core) => {
      core.rpc.timeline.unreadDiagnostics.mockResolvedValue(threadCounts({}));
    },
    async (core, _sidebar, push, emit) => {
      const refresh = (times: number) => {
        for (let count = 0; count < times; count += 1) emit(roomRowRefreshed(room));
      };
      const counts = core.rpc.timeline.unreadDiagnostics;
      await push(thread('active', 'Active topic', now - 500));
      expect(counts).toHaveBeenCalledTimes(1);

      refresh(3);
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);
      expect(counts).toHaveBeenCalledTimes(2);

      counts.mockReturnValueOnce(slow.promise);
      refresh(1);
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);
      refresh(3);
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);
      expect(counts).toHaveBeenCalledTimes(3);

      slow.resolve(threadCounts({}));
      await vi.advanceTimersByTimeAsync(COUNT_DELAY);
      expect(counts).toHaveBeenCalledTimes(4);
    }
  );
});
