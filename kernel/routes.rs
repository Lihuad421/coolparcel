use super::{Area, Error, Network, Result, Road};
use std::cmp::Reverse;
use std::collections::BinaryHeap;

const MAX_LABELS: usize = 80_000;
const MAX_WORK: usize = 8_000_000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub(super) struct Path {
    pub walk: u32,
    pub sun: u32,
    pub roads: Vec<usize>,
}
#[derive(Clone, Debug, Default)]
pub(super) struct Pair {
    pub best: Option<Path>,
    pub fast: Option<Path>,
    pub cool: Option<Path>,
    pub in_time: bool,
}
pub(super) type Matrix = Vec<Vec<Pair>>;

struct Label {
    node: usize,
    walk: u32,
    sun: u32,
    previous: Option<(usize, usize)>,
    alive: bool,
}

impl Road {
    pub(super) fn times(&self, group: &Area, scene: usize) -> (u32, u32) {
        let seconds = (self.meters * 100).div_ceil(group.speed) + self.wait;
        // An exposed second counts fully. Canopy can remove at most 80%.
        // A hot afternoon adds a 30% stress factor to this illustrative index.
        let sun =
            (seconds * (500 - self.canopy * 4) * if scene == 1 { 13 } else { 10 }).div_ceil(5000);
        (seconds, sun)
    }
}

pub(super) fn matrix(n: &Network, scene: usize, details: bool) -> Result<Matrix> {
    let mut adjacency = vec![vec![]; n.nodes];
    for (idx, road) in n.roads.iter().enumerate() {
        if road.open & (1 << scene) == 0 {
            continue;
        }
        let [a, b] = road.ends;
        adjacency[a].push((b, idx));
        adjacency[b].push((a, idx));
    }
    let mut work = 0;
    n.areas
        .iter()
        .map(|group| front(n, &adjacency, group, scene, details, &mut work))
        .collect()
}
fn charge(work: &mut usize) -> Result<()> {
    *work += 1;
    if *work > MAX_WORK {
        return Err(Error::SearchLimit);
    }
    Ok(())
}
/// Keep exact Pareto fronts for elapsed time and exposure. Over-exposure labels
/// can still provide a time-only witness for explaining unmet demand.
fn front(
    n: &Network,
    adj: &[Vec<(usize, usize)>],
    group: &Area,
    scene: usize,
    details: bool,
    work: &mut usize,
) -> Result<Vec<Pair>> {
    let mut frontier = vec![vec![]; n.nodes];
    let mut labels = vec![Label {
        node: group.node,
        walk: 0,
        sun: 0,
        previous: None,
        alive: true,
    }];
    frontier[group.node].push(0usize);
    let mut heap = BinaryHeap::new();
    heap.push(Reverse((0, 0, 0usize)));
    while let Some(Reverse((t, h, id))) = heap.pop() {
        if !labels[id].alive {
            continue;
        }
        for &(v, edge) in &adj[labels[id].node] {
            charge(work)?;
            let road = &n.roads[edge];
            if group.step_free && road.stairs {
                continue;
            }
            let (dt, dh) = road.times(group, scene);
            let (walk, sun) = (t + dt, h + dh);
            if walk > n.walk || (!details && sun > n.sun) {
                continue;
            }
            let current = &mut frontier[v];
            let mut dominated = false;
            for &i in current.iter() {
                charge(work)?;
                let old = &labels[i];
                if old.walk <= walk && old.sun <= sun {
                    dominated = true;
                    break;
                }
            }
            if dominated {
                continue;
            }
            current.retain(|&i| {
                let delete = walk <= labels[i].walk && sun <= labels[i].sun;
                if delete {
                    labels[i].alive = false
                }
                !delete
            });
            let index = labels.len();
            if index >= MAX_LABELS {
                return Err(Error::SearchLimit);
            }
            labels.push(Label {
                node: v,
                walk,
                sun,
                previous: Some((id, edge)),
                alive: true,
            });
            heap.push(Reverse((walk, sun, index)));
            current.push(index)
        }
    }
    let extract = |idx: usize| {
        let (walk, sun) = (labels[idx].walk, labels[idx].sun);
        let mut roads = vec![];
        if details {
            let mut curr = idx;
            while let Some((prev, edge)) = labels[curr].previous {
                roads.push(edge);
                curr = prev
            }
            roads.reverse();
        }
        Path { walk, sun, roads }
    };
    Ok(n.sites
        .iter()
        .map(|site| {
            if group.step_free && !site.step_free {
                return Pair::default();
            }
            let list = &frontier[site.node];
            let mut pair = Pair {
                in_time: !list.is_empty(),
                ..Default::default()
            };
            let feasible = list.iter().copied().filter(|&i| labels[i].sun <= n.sun);
            let best = feasible.clone().min_by_key(|&i| {
                (
                    n.cost(labels[i].walk, labels[i].sun),
                    labels[i].walk,
                    labels[i].sun,
                )
            });
            pair.best = best.map(extract);
            if details {
                pair.fast = feasible
                    .clone()
                    .min_by_key(|&i| (labels[i].walk, labels[i].sun))
                    .map(extract);
                pair.cool = feasible
                    .min_by_key(|&i| (labels[i].sun, labels[i].walk))
                    .map(extract);
            }
            pair
        })
        .collect())
}
