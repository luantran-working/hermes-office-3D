//! Shared snapshot cache: single producer, many readers (poller emit / SSE / HTTP).
//!
//! `collect_snapshot()` scans fs + SQLite — expensive. Exactly one producer
//! thread (the telemetry poller in `lib.rs`) calls [`SnapshotCache::update`];
//! SSE `/api/stream` and `/api/snapshot` only read the cached JSON.

use crate::hermes::LabSnapshot;
use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::{
    atomic::{AtomicU64, AtomicUsize, Ordering},
    Arc, RwLock,
};

/// Shared, cheaply-readable snapshot store.
pub struct SnapshotCache {
    snapshot: RwLock<Option<LabSnapshot>>,
    json: RwLock<String>,
    fingerprint: AtomicU64,
    /// Total `collect_snapshot()` calls since boot (single producer only).
    pub collects: AtomicU64,
    /// Live SSE `/api/stream` connections (for tray-only emit gating).
    pub sse_clients: AtomicUsize,
}

impl SnapshotCache {
    pub fn new() -> Self {
        Self {
            snapshot: RwLock::new(None),
            json: RwLock::new(String::new()),
            fingerprint: AtomicU64::new(0),
            collects: AtomicU64::new(0),
            sse_clients: AtomicUsize::new(0),
        }
    }

    /// Store a freshly collected snapshot.
    /// Returns `(changed, fingerprint)`. Serializes JSON once here so every
    /// reader (emit / SSE / HTTP) reuses the same string.
    /// NOTE: `host_metrics`/`collected_at` are excluded from the fingerprint,
    /// so the cached snapshot keeps the values from the last *changed* tick —
    /// idle ticks produce zero emit traffic by design.
    pub fn update(&self, snapshot: LabSnapshot) -> (bool, u64) {
        let fp = fingerprint(&snapshot);
        let prev = self.fingerprint.swap(fp, Ordering::SeqCst);
        let empty = self.snapshot.read().map(|g| g.is_none()).unwrap_or(true);
        let changed = empty || prev != fp;
        self.collects.fetch_add(1, Ordering::Relaxed);
        if changed {
            if let Ok(payload) = serde_json::to_string(&snapshot) {
                if let Ok(mut guard) = self.json.write() {
                    *guard = payload;
                }
            }
            if let Ok(mut guard) = self.snapshot.write() {
                *guard = Some(snapshot);
            }
        }
        (changed, fp)
    }

    /// Seed the cache on boot and force-store even if fingerprint is 0.
    pub fn seed(&self, snapshot: LabSnapshot) -> u64 {
        let fp = fingerprint(&snapshot);
        self.fingerprint.store(fp, Ordering::SeqCst);
        self.collects.fetch_add(1, Ordering::Relaxed);
        if let Ok(payload) = serde_json::to_string(&snapshot) {
            if let Ok(mut guard) = self.json.write() {
                *guard = payload;
            }
        }
        if let Ok(mut guard) = self.snapshot.write() {
            *guard = Some(snapshot);
        }
        fp
    }

    pub fn fingerprint(&self) -> u64 {
        self.fingerprint.load(Ordering::SeqCst)
    }

    pub fn collects(&self) -> u64 {
        self.collects.load(Ordering::Relaxed)
    }

    pub fn snapshot_json(&self) -> String {
        self.json.read().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn snapshot_clone(&self) -> Option<LabSnapshot> {
        self.snapshot.read().ok().and_then(|g| g.clone())
    }
}

impl Default for SnapshotCache {
    fn default() -> Self {
        Self::new()
    }
}

pub type SharedSnapshotCache = Arc<SnapshotCache>;

/// Cheap change fingerprint. Deliberately EXCLUDES `host_metrics`
/// (cpu/mem jitters every tick) and `collected_at` so an idle lab
/// yields fingerprint == previous and zero emit traffic.
pub fn fingerprint(snap: &LabSnapshot) -> u64 {
    let mut h = DefaultHasher::new();
    snap.hermes_found.hash(&mut h);
    snap.gateway.running.hash(&mut h);
    snap.gateway.pid.hash(&mut h);
    snap.gateway.version.hash(&mut h);
    snap.gateway.active_agents.hash(&mut h);
    for p in &snap.gateway.platforms {
        p.name.hash(&mut h);
        p.state.hash(&mut h);
    }
    for a in &snap.agents {
        a.id.hash(&mut h);
        a.status.hash(&mut h);
        a.last_activity_at.to_bits().hash(&mut h);
        a.message_count.hash(&mut h);
        a.tool_call_count.hash(&mut h);
        a.has_active_lease.hash(&mut h);
        a.has_error.hash(&mut h);
        a.current_tool.hash(&mut h);
        a.current_thought.hash(&mut h);
        a.input_tokens.hash(&mut h);
        a.output_tokens.hash(&mut h);
        a.title.hash(&mut h);
        a.model.hash(&mut h);
        a.active_processes.len().hash(&mut h);
        for pr in &a.active_processes {
            pr.session_id.hash(&mut h);
            pr.pid.hash(&mut h);
            pr.command.hash(&mut h);
        }
        a.recent_steps.len().hash(&mut h);
        if let Some(last) = a.recent_steps.last() {
            last.id.hash(&mut h);
            last.preview.hash(&mut h);
            last.timestamp.to_bits().hash(&mut h);
        }
    }
    snap.flows.len().hash(&mut h);
    for f in &snap.flows {
        f.from_id.hash(&mut h);
        f.to_id.hash(&mut h);
        f.kind.hash(&mut h);
        f.active.hash(&mut h);
    }
    snap.processes.len().hash(&mut h);
    for p in &snap.processes {
        p.session_id.hash(&mut h);
        p.pid.hash(&mut h);
        p.command.hash(&mut h);
    }
    snap.delegations.len().hash(&mut h);
    for d in &snap.delegations {
        d.delegation_id.hash(&mut h);
        d.state.hash(&mut h);
        d.summary.hash(&mut h);
    }
    for t in &snap.kanban_tasks {
        t.id.hash(&mut h);
        t.status.hash(&mut h);
        t.title.hash(&mut h);
        t.priority.hash(&mut h);
    }
    for c in &snap.cron_jobs {
        c.id.hash(&mut h);
        c.enabled.hash(&mut h);
        c.state.hash(&mut h);
        c.last_status.hash(&mut h);
    }
    snap.projects.len().hash(&mut h);
    for p in &snap.projects {
        p.id.hash(&mut h);
        p.name.hash(&mut h);
    }
    snap.errors.len().hash(&mut h);
    for e in &snap.errors {
        e.timestamp.hash(&mut h);
        e.session_id.hash(&mut h);
        e.summary.hash(&mut h);
    }
    snap.events.len().hash(&mut h);
    if let Some(last) = snap.events.last() {
        last.timestamp.hash(&mut h);
        last.session_id.hash(&mut h);
        last.summary.hash(&mut h);
    }
    snap.stats.total_sessions.hash(&mut h);
    snap.stats.total_messages.hash(&mut h);
    snap.stats.total_tool_calls.hash(&mut h);
    snap.stats.total_input_tokens.hash(&mut h);
    snap.stats.total_output_tokens.hash(&mut h);
    snap.stats.in_flight_tokens.hash(&mut h);
    snap.stats.today_tokens.hash(&mut h);
    h.finish()
}

/// True when any agent holds an active turn lease → fast cadence.
pub fn has_active_lease(snap: &LabSnapshot) -> bool {
    snap.agents.iter().any(|a| a.has_active_lease)
        || snap
            .agents
            .iter()
            .any(|a| matches!(a.status.as_str(), "thinking" | "tool_use" | "working"))
}
