use crate::{Error, Network, Result, routes::Matrix};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Score {
    pub covered: i32,
    pub priority: i32,
    pub seconds: i32,
    pub exposure: i32,
}
pub(super) struct Solution {
    pub score: Score,
    pub assigned: Vec<Vec<i32>>,
}
#[derive(Debug)]
struct Arc {
    to: usize,
    reverse: usize,
    remaining: i32,
    cost: i64,
}
type Graph = Vec<Vec<Arc>>;
fn add(g: &mut Graph, a: usize, b: usize, capacity: i32, cost: i64) -> usize {
    let slot = g[a].len();
    let back = g[b].len();
    g[a].push(Arc {
        to: b,
        reverse: back,
        remaining: capacity,
        cost,
    });
    g[b].push(Arc {
        to: a,
        reverse: slot,
        remaining: 0,
        cost: -cost,
    });
    slot
}

const INF: i64 = i64::MAX / 4;

// Successive shortest augmenting paths. Reverse arcs undo a poor early
// assignment. Feasible potentials keep every reachable reduced cost >= 0.
fn flow(g: &mut Graph, source: usize, sink: usize) -> Result<()> {
    let size = g.len();
    let mut potential = vec![0i64; size];
    let mut prev = vec![(0usize, 0usize); size];
    let mut dist = vec![INF; size];
    let mut heap = BinaryHeap::new();
    let mut total_work = 0;
    loop {
        dist.fill(INF);
        dist[source] = 0;
        heap.push(Reverse((0i64, source)));
        while let Some(Reverse((length, u))) = heap.pop() {
            if dist[u] != length {
                continue;
            }
            for (idx, arc) in g[u].iter().enumerate() {
                if arc.remaining <= 0 {
                    continue;
                }
                total_work += 1;
                if total_work > 2_000_000 {
                    return Err(Error::SearchLimit);
                }
                let v = arc.to;
                let step = arc.cost + potential[u] - potential[v];
                if step < 0 {
                    return Err(Error::Unbalanced);
                }
                let next = length + step;
                if next < dist[v] {
                    dist[v] = next;
                    prev[v] = (u, idx);
                    heap.push(Reverse((next, v)));
                }
            }
        }
        if dist[sink] == INF {
            break;
        }
        for i in 0..size {
            if dist[i] != INF {
                potential[i] += dist[i]
            }
        }
        let mut chunk = i32::MAX;
        let mut v = sink;
        while v != source {
            let (u, i) = prev[v];
            chunk = chunk.min(g[u][i].remaining);
            v = u
        }
        let mut v = sink;
        while v != source {
            let (u, i) = prev[v];
            let rev = g[u][i].reverse;
            g[u][i].remaining -= chunk;
            g[v][rev].remaining += chunk;
            v = u
        }
    }
    Ok(())
}
pub(super) fn solve(n: &Network, scene: usize, mask: u32, table: &Matrix) -> Result<Solution> {
    let m = n.areas.len();
    let k = n.sites.len();
    let source = m + k;
    let sink = source + 1;
    let mut g: Graph = (0..sink + 1).map(|_| vec![]).collect();
    let total: i32 = n.areas.iter().map(|x| x.people).sum();
    // Any one extra priority place outranks *all* possible travel savings.
    let premium = i64::from(total) * n.cost(n.walk, n.sun) + 1;
    let mut slots = vec![];
    for (j, site) in n.sites.iter().enumerate() {
        if n.active(j, scene, mask) {
            add(&mut g, m + j, sink, site.capacity, 0);
        }
    }
    for (i, area) in n.areas.iter().enumerate() {
        add(
            &mut g,
            source,
            i,
            area.people,
            if !area.priority && n.prioritize {
                premium
            } else {
                0
            },
        );
        for (j, route) in table[i].iter().enumerate() {
            if !n.active(j, scene, mask) {
                continue;
            }
            if let Some(path) = &route.best {
                let slot = add(&mut g, i, m + j, area.people, n.cost(path.walk, path.sun));
                slots.push((i, j, slot));
            }
        }
    }
    flow(&mut g, source, sink)?;
    let mut out = Solution {
        score: Score::default(),
        assigned: vec![vec![0; k]; m],
    };
    for (i, j, index) in slots {
        let people = n.areas[i].people - g[i][index].remaining;
        if people <= 0 {
            continue;
        }
        let cost = table[i][j].best.as_ref().ok_or(Error::Unbalanced)?;
        out.assigned[i][j] = people;
        out.score.covered += people;
        if n.areas[i].priority {
            out.score.priority += people
        }
        out.score.seconds += cost.walk as i32 * people;
        out.score.exposure += cost.sun as i32 * people;
    }
    Ok(out)
}
