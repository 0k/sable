//! Counting the unread messages a limited sync left out.
//!
//! A sync that holds fewer events of a room than the room got is `limited`: the SDK puts a
//! gap before its events. The SDK counts the unread messages from the events it holds after
//! the read receipt, and when it handles that sync it still holds the event of the receipt,
//! from before the gap. It finds it, counts the events of the sync alone, and never looks
//! into the gap: a mention there is not counted.
//!
//! Once the sync is handled the SDK only holds the events after the gap. A count asked then
//! does not find the receipt, which is what makes a client built with
//! `EventCacheOptions::fill_sync_gaps` fetch the events before, back to the receipt.

use std::collections::HashSet;

use matrix_sdk::event_cache::EventCache;
use matrix_sdk::executor::spawn;
use matrix_sdk::ruma::{OwnedRoomId, RoomId};
use matrix_sdk::sync::RoomUpdates;
use tokio::sync::broadcast::error::{RecvError, TryRecvError};

use crate::SignedIn;
use crate::tasks::JoinHandleExt;

impl SignedIn {
    /// Asks for one more count of a room each time the event cache is done with a limited
    /// sync of it. Does nothing for a client that does not fill sync gaps.
    pub(crate) fn watch_sync_gaps(&self) {
        let client = self.client();
        let Some(cache) = client
            .event_cache()
            .filter(|cache| cache.back_pagination_queue().is_some())
            .cloned()
        else {
            return;
        };
        let mut synced = client.subscribe_to_all_room_updates();
        let mut handled = cache.subscribe_to_room_generic_updates();
        self.track_session_task(
            spawn(async move {
                let mut limited = HashSet::new();
                loop {
                    tokio::select! {
                        biased;
                        updates = synced.recv() => match updates {
                            Ok(updates) => limited.extend(limited_rooms(updates)),
                            Err(RecvError::Lagged(_)) => {}
                            Err(RecvError::Closed) => break,
                        },
                        update = handled.recv() => match update {
                            Ok(update) => {
                                // The client announced the sync before the event cache
                                // handled it, so it is at worst still waiting here.
                                loop {
                                    match synced.try_recv() {
                                        Ok(updates) => limited.extend(limited_rooms(updates)),
                                        Err(TryRecvError::Lagged(_)) => {}
                                        Err(TryRecvError::Empty | TryRecvError::Closed) => break,
                                    }
                                }
                                if limited.remove(&update.room_id) {
                                    count_again(&cache, &update.room_id).await;
                                }
                            }
                            Err(RecvError::Lagged(_)) => {}
                            Err(RecvError::Closed) => break,
                        },
                    }
                }
            })
            .abort_on_drop(),
        );
    }
}

fn limited_rooms(updates: RoomUpdates) -> impl Iterator<Item = OwnedRoomId> {
    updates
        .joined
        .into_iter()
        .filter(|(_, update)| update.timeline.limited)
        .map(|(room_id, _)| room_id)
}

async fn count_again(cache: &EventCache, room_id: &RoomId) {
    let counted = async {
        let (room, _handles) = cache.room(room_id).await?;
        room.refresh_unread_counts().await
    };
    if let Err(error) = counted.await {
        tracing::debug!(%room_id, %error, "unread messages not counted again after a limited sync");
    }
}

#[cfg(test)]
mod tests {
    use std::time::{Duration, Instant};

    use matrix_sdk::ruma::events::Mentions;
    use matrix_sdk::ruma::events::receipt::{ReceiptThread, ReceiptType};
    use matrix_sdk::ruma::{event_id, room_id};
    use matrix_sdk::test_utils::mocks::{MatrixMockServer, RoomMessagesResponseTemplate};
    use matrix_sdk_test::{JoinedRoomBuilder, User, event_factory::EventFactory};

    use crate::Core;
    use crate::session::{self, EventCacheOptions};
    use crate::store::MemorySessionStore;

    /// What the room's row shows: unread messages, unread mentions; then the `/messages`
    /// requests the homeserver got.
    type Counts = (u64, u64, usize);

    /// How long a count that must not change is watched. The count that must change does
    /// so within 7 ms of the sync (measured: 6.4 and 6.5 ms).
    const SETTLED: Duration = Duration::from_millis(500);
    /// A change expected and not seen by then is a failure.
    const OVERDUE: Duration = Duration::from_secs(10);

    struct Room {
        server: MatrixMockServer,
        client: matrix_sdk::Client,
        factory: EventFactory,
        /// Keeps the session, and with it the watcher, alive.
        _core: std::sync::Arc<Core>,
    }

    /// A room the account read to `$read`, its last event here. The homeserver got four
    /// more since, `$e1` to `$e4`, the first one mentioning the account: it gives them to
    /// who asks for the events before the token `gap`.
    async fn room_read_to_its_end(fill_sync_gaps: bool) -> Room {
        let server = MatrixMockServer::new().await;
        let client = server
            .client_builder()
            .on_builder(move |builder| {
                builder
                    .with_threading_support(session::THREADING_SUPPORT)
                    .with_enable_automatic_back_pagination(fill_sync_gaps)
            })
            .build()
            .await;
        let (core, _events) = Core::new("sync-gaps", Box::new(MemorySessionStore::default()));
        crate::test_support::sign_in(&core, &server, client.clone()).await;
        core.signed_in().unwrap().watch_sync_gaps();

        let room_id = room_id!("!busy:example.org");
        let me = client.user_id().unwrap().to_owned();
        let factory = EventFactory::new().room(room_id).sender(User::Alice);
        server.mock_room_state_encryption().plain().mount().await;
        server
            .mock_sync()
            .ok_and_run(&client, |builder| {
                builder.add_global_account_data(
                    factory.push_rules(ruma::push::Ruleset::server_default(&me)),
                );
                builder.add_joined_room(
                    JoinedRoomBuilder::new(room_id)
                        .add_state_event(factory.member(&me))
                        .add_state_event(factory.power_levels())
                        .add_timeline_event(factory.text_msg("old").event_id(event_id!("$old")))
                        .add_timeline_event(factory.text_msg("read").event_id(event_id!("$read")))
                        .add_receipt(
                            factory
                                .read_receipts()
                                .add(
                                    event_id!("$read"),
                                    &me,
                                    ReceiptType::Read,
                                    ReceiptThread::Unthreaded,
                                )
                                .into_event(),
                        ),
                );
            })
            .await;
        server
            .mock_room_messages()
            .match_from("gap")
            .ok(RoomMessagesResponseTemplate::default().events(vec![
                factory.text_msg("e4").event_id(event_id!("$e4")),
                factory.text_msg("e3").event_id(event_id!("$e3")),
                factory.text_msg("e2").event_id(event_id!("$e2")),
                factory
                    .text_msg("hey, you")
                    .mentions(Mentions::with_user_ids([me.clone()]))
                    .event_id(event_id!("$e1")),
                factory.text_msg("read").event_id(event_id!("$read")),
                factory.text_msg("old").event_id(event_id!("$old")),
            ]))
            .mount()
            .await;

        let room = Room {
            server,
            client,
            factory,
            _core: core,
        };
        assert_eq!(room.counts().await, (0, 0, 0), "read to its end");
        room
    }

    impl Room {
        async fn counts(&self) -> Counts {
            let room = self.client.get_room(room_id!("!busy:example.org")).unwrap();
            let requests = self.server.server().received_requests().await.unwrap();
            let paginations = requests
                .iter()
                .filter(|request| request.url.path().ends_with("/messages"))
                .count();
            (
                room.num_unread_messages(),
                room.num_unread_mentions(),
                paginations,
            )
        }

        /// The sync of a start after five new messages: the last one only, `$e5`.
        async fn sync_the_last_of_five(&self) {
            self.server
                .sync_room(
                    &self.client,
                    JoinedRoomBuilder::new(room_id!("!busy:example.org"))
                        .set_timeline_limited()
                        .set_timeline_prev_batch("gap")
                        .add_timeline_event(self.factory.text_msg("e5").event_id(event_id!("$e5"))),
                )
                .await;
        }

        /// The counts once they are `expected`, else what they still are when overdue.
        async fn counts_becoming(&self, expected: Counts) -> Counts {
            let start = Instant::now();
            loop {
                let counts = self.counts().await;
                if counts == expected || start.elapsed() >= OVERDUE {
                    return counts;
                }
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        }
    }

    #[tokio::test]
    async fn a_mention_a_limited_sync_left_out_is_counted_when_sync_gaps_are_filled() {
        let room = room_read_to_its_end(true).await;

        room.sync_the_last_of_five().await;

        assert_eq!(
            room.counts_becoming((5, 1, 1)).await,
            (5, 1, 1),
            "(unread messages, mentions, /messages requests)"
        );
        tokio::time::sleep(SETTLED).await;
        assert_eq!(room.counts().await, (5, 1, 1), "and no request follows");
    }

    #[tokio::test]
    async fn a_limited_sync_counts_its_own_events_only_when_sync_gaps_are_not_filled() {
        let room = room_read_to_its_end(false).await;

        room.sync_the_last_of_five().await;

        assert_eq!(room.counts_becoming((1, 0, 0)).await, (1, 0, 0));
        tokio::time::sleep(SETTLED).await;
        assert_eq!(
            room.counts().await,
            (1, 0, 0),
            "(unread messages, mentions, /messages requests)"
        );
    }

    #[tokio::test]
    async fn only_a_client_asked_to_fill_sync_gaps_fetches_events_on_its_own() {
        let homeserver = url::Url::parse("https://endpoint.invalid").unwrap();
        let stores = tempfile::tempdir().unwrap();
        let mut fetches = Vec::new();
        for (store, fill_sync_gaps) in [("off", false), ("on", true)] {
            let client = session::build_client_at(
                stores.path().join(store).to_str().unwrap(),
                &homeserver,
                EventCacheOptions {
                    persistent: true,
                    fill_sync_gaps,
                },
            )
            .await
            .unwrap();
            let cache = client.event_cache().unwrap();
            fetches.push(cache.back_pagination_queue().is_some());
        }

        assert_eq!(fetches, [false, true]);
    }

    #[tokio::test]
    async fn the_setting_reaches_the_clients_built_after_it() {
        let (core, _events) = Core::new("sync-gaps", Box::new(MemorySessionStore::default()));
        let before = core.event_cache_options().fill_sync_gaps;

        core.call("session.set_fill_sync_gaps", r#"{"enabled":true}"#)
            .await
            .unwrap();

        assert_eq!(
            (before, core.event_cache_options().fill_sync_gaps),
            (false, true)
        );
    }
}
