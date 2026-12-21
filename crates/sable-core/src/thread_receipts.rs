use std::collections::{BTreeSet, HashMap, HashSet};

use matrix_sdk::Room;
use matrix_sdk::event_cache::ThreadEventCache;
use matrix_sdk::ruma::events::{
    MessageLikeEventType,
    receipt::{ReceiptThread, ReceiptType, SyncReceiptEvent},
};
use matrix_sdk::ruma::{EventId, OwnedEventId, UserId};
use matrix_sdk_base::event_cache::Event;
use matrix_sdk_base::read_receipts::{LatestReadReceipt, ReadReceipts};
use matrix_sdk_common::serde_helpers::{extract_relation, extract_thread_root};

pub(crate) type ThreadUnread = std::collections::BTreeMap<OwnedEventId, u32>;

/// Unread replies per thread, from the receipts the room row counts with.
pub(crate) async fn thread_unread_counts(room: &Room) -> ThreadUnread {
    let events = room_events(room).await;
    thread_receipts_for(room, &events, &[])
        .await
        .into_iter()
        .map(|(root, receipts)| (root, u32::try_from(receipts.num_unread).unwrap_or(u32::MAX)))
        .collect()
}

pub(crate) fn wire_unread(unread: &ThreadUnread) -> std::collections::BTreeMap<String, u32> {
    unread
        .iter()
        .map(|(root, count)| (root.to_string(), *count))
        .collect()
}

/// Threads are found among the events the room's cache holds, so one whose
/// replies have all left the cache is not seen.
pub(crate) async fn room_events(room: &Room) -> Vec<Event> {
    let client = room.client();
    let Some(event_cache) = client.event_cache() else {
        return Vec::new();
    };
    let Ok((cache, _handles)) = event_cache
        .room(room.room_id())
        .await
        .inspect_err(|error| tracing::warn!("thread read state unavailable: {error}"))
    else {
        return Vec::new();
    };
    cache
        .events()
        .await
        .inspect_err(|error| tracing::warn!("room events unavailable: {error}"))
        .unwrap_or_default()
}

pub(crate) async fn thread_receipts_for(
    room: &Room,
    events: &[Event],
    extra_roots: &[OwnedEventId],
) -> Vec<(OwnedEventId, ReadReceipts)> {
    let client = room.client();
    let Some(event_cache) = client.event_cache() else {
        return Vec::new();
    };
    let roots: BTreeSet<_> = events
        .iter()
        .filter_map(|event| extract_thread_root(event.raw()))
        .chain(extra_roots.iter().cloned())
        .collect();
    if roots.is_empty() {
        return Vec::new();
    }
    let positions = event_positions(events);
    let unthreaded = receipt_position(room, &ReceiptThread::Unthreaded, &positions)
        .await
        .flatten();

    let mut threads = Vec::new();
    for root in roots {
        let Ok(Some(info)) = event_cache.thread_info(room.room_id(), &root).await else {
            continue;
        };
        let mut receipts = info.read_receipts;
        // A receipt of the thread itself bounds it too, without an unthreaded one.
        let scoped = receipt_position(room, &ReceiptThread::Thread(root.clone()), &positions)
            .await
            .flatten();
        if let Some(boundary) = unthreaded.max(scoped) {
            apply_room_boundary(
                room,
                Some(&root),
                events,
                &positions,
                boundary,
                &mut receipts,
            );
        }

        threads.push((root, receipts));
    }
    threads
}

/// Replies asked for at once, and how many times, to find the event a thread was read to:
/// the figures of the SDK when it looks for the read receipt of a room.
const READ_SEARCH_BATCH: u16 = 30;
const READ_SEARCH_BATCHES: usize = 20;

/// Whether the SDK counts replies of the thread that are not read.
pub(crate) const fn has_unread(receipts: &ReadReceipts) -> bool {
    receipts.num_unread != 0 || receipts.num_notifications != 0 || receipts.num_mentions != 0
}

/// Whether the SDK counted the unread replies of the thread without the event it was read
/// to, or without the replies between that event and the last one: it holds them on disk,
/// or the homeserver does.
pub(crate) fn misses_read_reply(receipts: &ReadReceipts) -> bool {
    has_unread(receipts)
        && receipts.has_incomplete_unread_count
        && (receipts.latest_active.is_some() || !receipts.pending.is_empty())
}

/// Has the SDK load a thread back to the event it was read to.
///
/// The SDK counts the replies that follow the latest event it holds among the ones of the
/// account's receipts and the ones the account sent. Holding none of them, it cannot tell a
/// reply sent before the read one from a reply sent after it, and counts every reply it
/// holds: a thread read on another device keeps unread replies, and reading it here does
/// not clear them, since the homeserver ignores a receipt it already has. The SDK then
/// looks for that event in a room, with its automatic back-pagination, and never in a thread.
///
/// The homeserver lists the replies of a thread in their order. Once the SDK holds the read
/// one it counts the replies after it alone. `searched` holds the events looked for last:
/// they are not looked for twice.
///
/// The caller keeps the thread open, from before the search and as long as it has unread
/// replies: when the last one who has a thread open closes it, the SDK keeps only its last
/// chunk of events in memory, and each sync that gives a token for the events before its
/// own starts a new chunk. The read reply would leave the memory again, and the replies
/// before that chunk the count.
pub(crate) async fn load_read_reply(
    thread: &ThreadEventCache,
    own_user_id: &UserId,
    searched: &mut HashSet<OwnedEventId>,
) {
    let Ok(receipts) = thread.read_receipts().await else {
        return;
    };
    if !has_unread(&receipts) {
        return;
    }
    let read: HashSet<_> = receipts
        .pending
        .iter()
        .cloned()
        .chain(receipts.latest_active.map(|receipt| receipt.event_id))
        .collect();
    if read.is_empty() || read == *searched {
        return;
    }
    let is_read = |event: &Event| {
        event.event_id().is_some_and(|id| read.contains(id))
            || event.sender().as_deref() == Some(own_user_id)
    };
    let pagination = thread.pagination();
    let (mut requests, mut reached_start) = (0, false);
    loop {
        // What the thread holds now, the chunks loaded so far included.
        let Ok((held, _peek)) = thread.subscribe().await else {
            return;
        };
        if held.iter().any(is_read) || reached_start || requests == READ_SEARCH_BATCHES {
            break;
        }
        // Without a gap to start from, the SDK asks for the end of the thread and puts the
        // answer before what it holds: the answer has to reach back over these replies.
        let batch = READ_SEARCH_BATCH.saturating_add(u16::try_from(held.len()).unwrap_or(u16::MAX));
        // An answer may bring only replies the SDK holds on disk: they come at the next
        // turns, a chunk at a time.
        match pagination.run_backwards_once(batch).await {
            Ok(loaded) => {
                requests += usize::from(loaded.from_network);
                reached_start = loaded.reached_start;
            }
            Err(error) => {
                tracing::debug!(%error, "replies not loaded back to the read one");
                return;
            }
        }
    }
    *searched = read;
}

fn event_positions(events: &[Event]) -> HashMap<&EventId, usize> {
    events
        .iter()
        .enumerate()
        .filter_map(|(index, event)| Some((event.event_id()?, index)))
        .collect()
}

/// A correction to the SDK's main counts, only when all receipt positions are
/// known and the room cache can account for the unread suffix.
pub(crate) async fn corrected_main_receipts(room: &Room, events: &[Event]) -> Option<ReadReceipts> {
    if events.is_empty() {
        return None;
    }
    let positions = event_positions(events);
    let (main, unthreaded) = futures_util::join!(
        receipt_position(room, &ReceiptThread::Main, &positions),
        receipt_position(room, &ReceiptThread::Unthreaded, &positions),
    );
    let boundary = main?.max(unthreaded?)?;
    let mut receipts = room.read_receipts();
    apply_room_boundary(room, None, events, &positions, boundary, &mut receipts).then_some(receipts)
}

pub(crate) async fn corrected_main_marker(
    room: &Room,
    visible_in_snapshot: impl Fn(&EventId) -> bool,
) -> Option<OwnedEventId> {
    // Explicitly marking a room unread can also set m.fully_read.
    if room.is_marked_unread() {
        return None;
    }
    let events = room_events(room).await;
    let boundary = corrected_main_receipts(room, &events)
        .await?
        .latest_active?;
    // The target may be a thread reply that is not in this timeline. Use the
    // last event at or before it that actually exists in the timeline snapshot.
    events
        .iter()
        .rev()
        .filter_map(Event::event_id)
        .skip_while(|id| *id != &*boundary.event_id)
        .find(|id| visible_in_snapshot(id))
        .map(ToOwned::to_owned)
}

/// Compare receipts by event position, not by when they happened to be sent.
/// The outer option distinguishes unknown positions from no stored receipt.
async fn receipt_position(
    room: &Room,
    thread: &ReceiptThread,
    positions: &HashMap<&EventId, usize>,
) -> Option<Option<usize>> {
    let user = room.own_user_id();
    let (public, private) = futures_util::join!(
        room.load_user_receipt(ReceiptType::Read, thread, user),
        room.load_user_receipt(ReceiptType::ReadPrivate, thread, user),
    );
    let mut latest = None;
    for (event, _) in [public.ok()?, private.ok()?].into_iter().flatten() {
        let position = *positions.get::<EventId>(&event)?;
        latest = Some(latest.map_or(position, |previous: usize| previous.max(position)));
    }
    Some(latest)
}

fn apply_room_boundary(
    room: &Room,
    thread_root: Option<&EventId>,
    events: &[Event],
    positions: &HashMap<&EventId, usize>,
    boundary: usize,
    receipts: &mut ReadReceipts,
) -> bool {
    let start = match &receipts.latest_active {
        Some(active) => {
            let Some(&position) = positions.get::<EventId>(&active.event_id) else {
                return false;
            };
            if position >= boundary {
                return false;
            }
            position + 1
        }
        None => 0,
    };
    let mut cached = [0; 3];
    let mut unread = [0; 3];
    let mut last_read = None;
    for (index, event) in events.iter().enumerate().skip(start) {
        if extract_thread_root(event.raw()).as_deref() != thread_root {
            continue;
        }
        let counts = event_counts(room, event);
        for (total, count) in cached.iter_mut().zip(counts) {
            *total += count;
        }
        if index <= boundary {
            if let Some(id) = event.event_id() {
                last_read = Some(id.to_owned());
            }
        } else {
            for (total, count) in unread.iter_mut().zip(counts) {
                *total += count;
            }
        }
    }
    // History can be missing or loaded separately. Do not replace SDK totals
    // unless the room can account for them.
    if cached
        != [
            receipts.num_unread,
            receipts.num_notifications,
            receipts.num_mentions,
        ]
    {
        return false;
    }
    if thread_root.is_none() {
        // Keep the actual room-wide position, even on a thread reply. A
        // consumer that only displays main events can project it to its view.
        last_read = events
            .get(boundary)
            .and_then(Event::event_id)
            .map(ToOwned::to_owned);
    }
    if let Some(event_id) = last_read {
        [
            receipts.num_unread,
            receipts.num_notifications,
            receipts.num_mentions,
        ] = unread;
        receipts.latest_active = Some(LatestReadReceipt { event_id });
        return true;
    }
    false
}

fn is_redacted(event: &Event) -> bool {
    #[derive(serde::Deserialize)]
    struct Unsigned {
        redacted_because: Option<serde_json::Value>,
    }
    event
        .raw()
        .get_field::<Unsigned>("unsigned")
        .ok()
        .flatten()
        .is_some_and(|unsigned| unsigned.redacted_because.is_some())
}

fn event_counts(room: &Room, event: &Event) -> [u64; 3] {
    if is_redacted(event) {
        return [0; 3];
    }
    // Match the pinned SDK's private event-cache unread classifier.
    let unread = event.sender().as_deref() != Some(room.own_user_id())
        && !extract_relation(event.raw()).is_some_and(|(relation, _)| {
            relation == ruma::events::relation::RelationType::Replacement
        })
        && matches!(
            event.raw().get_field::<MessageLikeEventType>("type"),
            Ok(Some(
                MessageLikeEventType::Message
                    | MessageLikeEventType::PollStart
                    | MessageLikeEventType::UnstablePollStart
                    | MessageLikeEventType::PollEnd
                    | MessageLikeEventType::UnstablePollEnd
                    | MessageLikeEventType::RoomEncrypted
                    | MessageLikeEventType::RoomMessage
                    | MessageLikeEventType::Sticker
            ))
        );
    let actions = event.push_actions().unwrap_or_default();
    [
        u64::from(unread),
        u64::from(actions.iter().any(ruma::push::Action::should_notify)),
        u64::from(actions.iter().any(ruma::push::Action::is_highlight)),
    ]
}

pub(crate) fn own_read_receipt(
    event: &SyncReceiptEvent,
    room: &Room,
    unthreaded_only: bool,
) -> bool {
    event.content.values().any(|receipts| {
        [ReceiptType::Read, ReceiptType::ReadPrivate]
            .iter()
            .any(|kind| {
                receipts
                    .get(kind)
                    .and_then(|users| users.get(room.own_user_id()))
                    .is_some_and(|receipt| {
                        !unthreaded_only || receipt.thread == ReceiptThread::Unthreaded
                    })
            })
    })
}

pub(crate) fn room_mentions(
    room: &Room,
    events: &[Event],
    receipts: &ReadReceipts,
    thread_root: Option<&EventId>,
) -> u32 {
    let mut count = 0u32;
    for event in events.iter().rev() {
        if receipts
            .latest_active
            .as_ref()
            .is_some_and(|receipt| event.event_id() == Some(receipt.event_id.as_ref()))
        {
            return count;
        }
        if is_redacted(event)
            || event.sender().as_deref() == Some(room.own_user_id())
            || extract_thread_root(event.raw()).as_deref() != thread_root
        {
            continue;
        }
        let Ok(Some(content)) = event.raw().get_field::<serde_json::Value>("content") else {
            continue;
        };
        let Some(mentions) = content.get("m.mentions") else {
            continue;
        };
        if mentions.get("room").and_then(serde_json::Value::as_bool) == Some(true)
            && !mentions
                .get("user_ids")
                .and_then(serde_json::Value::as_array)
                .is_some_and(|users| {
                    users
                        .iter()
                        .any(|id| id.as_str() == Some(room.own_user_id().as_str()))
                })
            && event
                .push_actions()
                .is_some_and(|actions| actions.iter().any(ruma::push::Action::is_highlight))
        {
            count = count.saturating_add(1);
        }
    }
    if receipts.latest_active.is_none() {
        count
    } else {
        0
    }
}

/// What a read of the main view moves: never a thread.
pub(crate) struct MainRead {
    /// The latest event of the main timeline at or before the read position.
    pub(crate) target: OwnedEventId,
    /// No main or unthreaded receipt of ours covers the target yet.
    pub(crate) unread: bool,
    /// The fully-read marker is not known to be at or after the target.
    pub(crate) marker_behind: bool,
}

/// `None` when the room cache does not order `through`, `Some(None)` when it
/// holds no main event up to it. A thread owns what relates to its replies,
/// as for the server, which refuses a main receipt on such an event.
pub(crate) async fn main_read(
    room: &Room,
    through: &EventId,
    marker: Option<&EventId>,
) -> Option<Option<MainRead>> {
    let events = room_events(room).await;
    let positions = event_positions(&events);
    let end = *positions.get(through)?;
    let mut target = None;
    for (index, event) in events.iter().enumerate().take(end + 1).rev() {
        let Some(event_id) = event.event_id() else {
            continue;
        };
        let thread = crate::timelines::thread_root_of(event.raw(), |id: OwnedEventId| async move {
            room.load_or_fetch_event(&id, None).await.ok()
        })
        .await;
        if thread.is_none() {
            target = Some((index, event_id.to_owned()));
            break;
        }
    }
    let Some((index, target)) = target else {
        return Some(None);
    };
    let (main, unthreaded) = futures_util::join!(
        receipt_position(room, &ReceiptThread::Main, &positions),
        receipt_position(room, &ReceiptThread::Unthreaded, &positions),
    );
    let read = main.flatten().max(unthreaded.flatten());
    Some(Some(MainRead {
        target,
        unread: read.is_none_or(|read| read < index),
        marker_behind: marker
            .and_then(|marker| positions.get(marker))
            .is_none_or(|marker| *marker < index),
    }))
}
