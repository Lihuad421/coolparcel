use crate::{
    Network, Result, SCENES,
    assignment::{Score, solve},
    routes::{Matrix, matrix},
};
use std::cmp::Reverse;

pub(super) struct Plan {
    pub mask: u32,
    pub price: u32,
    pub scores: Vec<Score>,
}

#[derive(PartialEq, Eq, PartialOrd, Ord)]
struct Ranking {
    worst: Reverse<i32>,
    priority: Reverse<i32>,
    total: Reverse<i32>,
    price: u32,
    route_cost: i64,
    mask: u32,
}
impl Plan {
    fn rank(&self, n: &Network) -> Ranking {
        let lowest = self.scores.iter().map(|r| r.covered).min().unwrap_or(0);
        let priority = if n.prioritize {
            self.scores.iter().map(|r| r.priority).min().unwrap_or(0)
        } else {
            0
        };
        let all = self.scores.iter().map(|r| r.covered).sum();
        let cost = self
            .scores
            .iter()
            .map(|r| {
                i64::from(r.seconds) * i64::from(100 - n.weight)
                    + i64::from(r.exposure) * i64::from(n.weight)
            })
            .sum();
        Ranking {
            worst: Reverse(lowest),
            priority: Reverse(priority),
            total: Reverse(all),
            price: self.price,
            route_cost: cost,
            mask: self.mask,
        }
    }
}

fn enumerate(
    n: &Network,
    tables: &[Matrix],
    choices: &[usize],
    mask: u32,
    spent: u32,
    out: &mut Vec<Plan>,
) -> Result<()> {
    let scores = tables
        .iter()
        .enumerate()
        .map(|(s, t)| solve(n, s, mask, t).map(|p| p.score))
        .collect::<Result<_>>()?;
    out.push(Plan {
        mask,
        price: spent,
        scores,
    });
    if mask.count_ones() == n.limit {
        return Ok(());
    }
    for (i, &candidate) in choices.iter().enumerate() {
        let next = spent + n.sites[candidate].price;
        if next <= n.budget {
            enumerate(
                n,
                tables,
                &choices[i + 1..],
                mask | (1 << candidate),
                next,
                out,
            )?;
        }
    }
    Ok(())
}

/// Enumerate every feasible subset, including the zero investment baseline.
/// Routes depend on the street network, not which sites receive funding.
pub(super) fn optimize(n: &Network) -> Result<Vec<Plan>> {
    let choices: Vec<_> = n
        .sites
        .iter()
        .enumerate()
        .filter(|(_, s)| s.price > 0 && s.open > 0)
        .map(|(i, _)| i)
        .collect();
    let tables = (0..SCENES)
        .map(|scene| matrix(n, scene, false))
        .collect::<Result<Vec<_>>>()?;
    let mut out = vec![];
    enumerate(n, &tables, &choices, 0, 0, &mut out)?;
    out.sort_by_cached_key(|p| p.rank(n));
    Ok(out)
}
