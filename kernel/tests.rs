use super::*;
use crate::routes::{Pair, Path};

fn model() -> Network {
    let roads = [
        (0, 1, 130, 0),
        (1, 3, 130, 0),
        (0, 2, 170, 90),
        (2, 3, 170, 90),
    ]
    .into_iter()
    .map(|(a, b, meters, canopy)| Road {
        ends: [a, b],
        meters,
        canopy,
        wait: 0,
        stairs: false,
        open: 7,
    })
    .collect();
    let group = Area {
        node: 0,
        people: 6,
        priority: false,
        step_free: false,
        speed: 100,
    };
    let site = Site {
        node: 3,
        capacity: 7,
        price: 0,
        open: 7,
        step_free: true,
    };
    Network {
        nodes: 4,
        roads,
        areas: vec![group],
        sites: vec![site],
        walk: 400,
        sun: 320,
        weight: 50,
        prioritize: true,
        budget: 10,
        limit: 2,
        scene: 0,
        selected: 0,
    }
}
fn route(d: i32) -> Pair {
    if d == 0 {
        return Pair::default();
    }
    Pair {
        best: Some(Path {
            walk: d as u32,
            sun: 0,
            roads: vec![],
        }),
        ..Default::default()
    }
}
#[test]
fn two_non_dominated_routes_and_a_binding_budget() {
    let mut n = model();
    let row = &routes::matrix(&n, 0, true).unwrap()[0][0];
    assert_eq!(row.best.as_ref().unwrap().roads, [2, 3]);
    assert_eq!(row.fast.as_ref().unwrap().walk, 260);
    assert_eq!(row.cool.as_ref().unwrap().sun, 96);
    n.sun = 90;
    let blocked = &routes::matrix(&n, 0, true).unwrap()[0][0];
    assert!(blocked.in_time && blocked.best.is_none());
    n.walk = 180;
    assert!(!routes::matrix(&n, 0, true).unwrap()[0][0].in_time)
}
#[test]
fn walking_weight_and_scenario_are_observable() {
    let mut n = model();
    n.weight = 0;
    assert_eq!(
        routes::matrix(&n, 0, true).unwrap()[0][0]
            .best
            .as_ref()
            .unwrap()
            .walk,
        260
    );
    n.roads[0].open = 3;
    assert_eq!(
        routes::matrix(&n, 2, true).unwrap()[0][0]
            .fast
            .as_ref()
            .unwrap()
            .walk,
        340
    );
    n.sun = 115;
    assert!(routes::matrix(&n, 1, true).unwrap()[0][0].best.is_none())
}
#[test]
fn step_free_applies_to_both_paths_and_destinations() {
    let mut n = model();
    n.areas[0].step_free = true;
    n.roads[0].stairs = true;
    assert_eq!(
        routes::matrix(&n, 0, true).unwrap()[0][0]
            .fast
            .as_ref()
            .unwrap()
            .walk,
        340
    );
    n.sites[0].step_free = false;
    assert!(routes::matrix(&n, 0, true).unwrap()[0][0].best.is_none())
}
#[test]
fn same_node_needs_no_street() {
    let mut n = model();
    n.sites[0].node = 0;
    let paths = routes::matrix(&n, 0, true).unwrap();
    assert!(paths[0][0].best.as_ref().unwrap().roads.is_empty());
    let result = assignment::solve(&n, 0, 0, &paths).unwrap();
    assert_eq!(result.score.covered, 6);
    assert_eq!(result.score.seconds, 0)
}
#[test]
fn greedy_trap_needs_an_augmenting_path_in_reverse() {
    let mut n = model();
    n.areas[0].people = 1;
    n.sites[0].capacity = 1;
    n.areas.push(n.areas[0].clone());
    n.sites.push(n.sites[0].clone());
    let links = vec![vec![route(1), route(3)], vec![route(2), route(0)]];
    let s = assignment::solve(&n, 0, 0, &links).unwrap();
    assert_eq!(s.assigned, [[0, 1], [1, 0]]);
    assert_eq!(s.score.covered, 2)
}
#[test]
fn protect_priority_after_maximizing_headcount() {
    let mut n = model();
    n.sites[0].capacity = 6;
    n.areas.push(Area {
        priority: true,
        ..n.areas[0].clone()
    });
    let links = vec![vec![route(1)], vec![route(400)]];
    let s = assignment::solve(&n, 0, 0, &links).unwrap();
    assert_eq!(s.score.priority, 6);
    n.prioritize = false;
    let s = assignment::solve(&n, 0, 0, &links).unwrap();
    assert_eq!(s.score.priority, 0);
    assert_eq!(s.score.seconds, 6)
}
#[test]
fn a_less_attractive_nominal_site_can_win_on_worst_case() {
    let mut n = model();
    n.sites[0].price = 4;
    n.sites[0].open = 3;
    n.sites.push(Site {
        capacity: 4,
        price: 6,
        open: 7,
        ..n.sites[0].clone()
    });
    n.limit = 1;
    let out = planning::optimize(&n).unwrap();
    assert_eq!(out.len(), 3);
    assert_eq!(out[0].mask, 2);
    assert_eq!(out[1].mask, 1);
    n.budget = 0;
    assert_eq!(planning::optimize(&n).unwrap()[0].mask, 0);
}
#[test]
fn enumerate_each_admissible_candidate_subset_once() {
    let mut n = model();
    n.limit = 3;
    n.budget = 11;
    for i in 1..=12 {
        n.sites.push(Site {
            price: i,
            ..n.sites[0].clone()
        })
    }
    let out = planning::optimize(&n).unwrap();
    let expected: std::collections::BTreeSet<u32> = (0u32..(1u32 << 13))
        .filter(|m| m & 1 == 0 && m.count_ones() <= 3 && n.price(*m) <= 11)
        .collect();
    assert_eq!(expected.len(), out.len());
    assert_eq!(expected, out.into_iter().map(|p| p.mask).collect())
}
fn code() -> Vec<i32> {
    vec![
        3, 2, 1, 1, 1, 300, 220, 60, 1, 10, 2, 0, 0, 0, 1, 75, 10, 15, 7, 0, 80, 0, 1, 0, 120, 1,
        60, 0, 7, 1,
    ]
}
#[test]
fn reject_truncation_bad_indices_and_unconsumed_words() {
    let input = code();
    assert_eq!(run(&input, 1).unwrap()[1], 60);
    for prefix in 0..input.len() {
        assert!(run(&input[..prefix], 1).is_err())
    }
    for j in 0..input.len() {
        let mut bad = input.clone();
        bad[j] = i32::MAX;
        assert!(run(&bad, 1).is_err(), "word {j}");
    }
    let mut extra = input;
    extra.push(1);
    assert_eq!(run(&extra, 1), Err(Error::BadMessage))
}
#[test]
fn overspend_and_unknown_operations_are_explicit() {
    let mut input = code();
    assert_eq!(run(&input, 99), Err(Error::UnknownOperation));
    input[12] = 1;
    input[27] = 12;
    assert_eq!(run(&input, 2), Err(Error::PlanOverBudget));
}
#[test]
fn wire_channel_owns_its_buffers_and_bounds_the_input() {
    reset();
    for value in code() {
        push(value)
    }
    let count = solve(1);
    assert!(count > 0);
    assert_eq!(at(1), 60);
    assert_eq!(at(count as usize), -1);
    for _ in 0..MAX_INPUT {
        push(0)
    }
    assert_eq!(solve(2), Error::BadMessage as i32);
    assert_eq!(at(0), -1);
    reset()
}

struct Rng(u32);
impl Rng {
    fn next(&mut self, n: u32) -> u32 {
        self.0 = self.0.wrapping_mul(1664525).wrapping_add(1013904223);
        (self.0 >> 6) % n
    }
}
#[test]
fn route_fronts_match_exhaustive_simple_paths() {
    fn visit(n: &Network, u: usize, seen: u32, t: u32, h: u32, out: &mut Vec<(i64, u32, u32)>) {
        if t > n.walk || h > n.sun {
            return;
        }
        if u == n.sites[0].node {
            out.push((n.cost(t, h), t, h));
            return;
        }
        for r in &n.roads {
            let [a, b] = r.ends;
            if a != u && b != u {
                continue;
            }
            let v = if a == u { b } else { a };
            if seen & (1 << v) != 0 {
                continue;
            }
            // The source is fixed at one metre per second in this oracle.
            let dt = r.meters + r.wait;
            let dh = (dt * (1000 - 8 * r.canopy)).div_ceil(1000);
            visit(n, v, seen | (1 << v), t + dt, h + dh, out)
        }
    }
    let mut rng = Rng(871);
    for _ in 0..250 {
        let mut n = model();
        n.nodes = 6;
        n.roads.clear();
        n.sites[0].node = 5;
        n.weight = rng.next(101);
        n.walk = 100 + rng.next(450);
        n.sun = 50 + rng.next(300);
        for a in 0..6 {
            for b in a + 1..6 {
                if rng.next(10) < 6 {
                    n.roads.push(Road {
                        ends: [a, b],
                        meters: 40 + rng.next(180),
                        canopy: rng.next(101),
                        wait: rng.next(24),
                        stairs: false,
                        open: 7,
                    })
                }
            }
        }
        let mut all = vec![];
        visit(&n, 0, 1, 0, 0, &mut all);
        let matrix = routes::matrix(&n, 0, true).unwrap();
        let pair = &matrix[0][0];
        assert_eq!(
            pair.best
                .as_ref()
                .map(|p| (n.cost(p.walk, p.sun), p.walk, p.sun)),
            all.iter().copied().min()
        );
        assert_eq!(
            pair.fast.as_ref().map(|p| p.walk),
            all.iter().map(|p| p.1).min()
        );
        assert_eq!(
            pair.cool.as_ref().map(|p| p.sun),
            all.iter().map(|p| p.2).min()
        );
        let light = routes::matrix(&n, 0, false).unwrap();
        assert_eq!(
            light[0][0].best.as_ref().map(|p| (p.walk, p.sun)),
            pair.best.as_ref().map(|p| (p.walk, p.sun))
        )
    }
}
#[test]
fn residual_solver_matches_every_assignment_of_small_populations() {
    let mut rng = Rng(6721);
    for _ in 0..160 {
        let mut n = model();
        n.weight = 0;
        n.areas = (0..6)
            .map(|_| Area {
                people: 1,
                priority: rng.next(2) > 0,
                ..n.areas[0].clone()
            })
            .collect();
        n.sites = (0..3)
            .map(|_| Site {
                capacity: 1 + rng.next(3) as i32,
                ..n.sites[0].clone()
            })
            .collect();
        let links: Vec<_> = (0..6)
            .map(|_| {
                (0..3)
                    .map(|_| route(rng.next(5) as i32))
                    .collect::<Vec<_>>()
            })
            .collect();
        let mut best = (0, 0, 0);
        for mut code in 0..4096 {
            let mut used = [0; 3];
            let mut rank = (0, 0, 0);
            let mut ok = true;
            for (i, options) in links.iter().enumerate() {
                let j = code % 4;
                code /= 4;
                if j == 3 {
                    continue;
                }
                used[j] += 1;
                if used[j] > n.sites[j].capacity {
                    ok = false;
                    break;
                }
                if let Some(p) = &options[j].best {
                    rank.0 += 1;
                    rank.1 += i32::from(n.areas[i].priority);
                    rank.2 -= p.walk as i32;
                } else {
                    ok = false;
                    break;
                }
            }
            if ok {
                best = best.max(rank)
            }
        }
        let score = assignment::solve(&n, 0, 0, &links).unwrap().score;
        assert_eq!(best, (score.covered, score.priority, -score.seconds))
    }
}
