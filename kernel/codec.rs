use super::{Area, Error, MAX_INPUT, Network, Result, Road, SCENES, Site};
use super::{assignment, planning, routes};

struct Reader<'a>(std::slice::Iter<'a, i32>);
impl Reader<'_> {
    fn take(&mut self, min: i32, max: i32) -> Result<i32> {
        let value = *self.0.next().ok_or(Error::BadMessage)?;
        if value < min || value > max {
            Err(Error::BadNumber)
        } else {
            Ok(value)
        }
    }
    fn flag(&mut self) -> Result<bool> {
        Ok(self.take(0, 1)? == 1)
    }
}

const VERSION: i32 = 3;
pub(super) fn decode(words: &[i32]) -> Result<Network> {
    if words.len() > MAX_INPUT {
        return Err(Error::BadMessage);
    }
    let mut r = Reader(words.iter());
    r.take(VERSION, VERSION)?;
    let nodes = r.take(2, 1150)? as usize;
    let links = r.take(1, 3200)?;
    let groups = r.take(1, 64)?;
    let locations = r.take(1, 24)?;
    let mut net = Network {
        nodes,
        walk: r.take(60, 3600)? as u32,
        sun: r.take(30, 3600)? as u32,
        weight: r.take(0, 100)? as u32,
        prioritize: r.flag()?,
        budget: r.take(0, 500)? as u32,
        limit: r.take(0, 3)? as u32,
        scene: r.take(0, (SCENES - 1) as i32)? as usize,
        selected: r.take(0, (1 << locations) - 1)? as u32,
        roads: vec![],
        areas: vec![],
        sites: vec![],
    };
    let last = nodes as i32 - 1;
    for _ in 0..links {
        let ends = [r.take(0, last)? as usize, r.take(0, last)? as usize];
        if ends[0] == ends[1] {
            return Err(Error::BadNumber);
        }
        net.roads.push(Road {
            ends,
            meters: r.take(1, 20_000)? as u32,
            canopy: r.take(0, 100)? as u32,
            wait: r.take(0, 300)? as u32,
            open: r.take(0, 7)? as u32,
            stairs: r.flag()?,
        });
    }
    let mut total = 0;
    for _ in 0..groups {
        let people = r.take(1, 10_000)?;
        total += people;
        if total > 40_000 {
            return Err(Error::BadNumber);
        }
        net.areas.push(Area {
            people,
            node: r.take(0, last)? as usize,
            priority: r.flag()?,
            step_free: r.flag()?,
            speed: r.take(40, 220)? as u32,
        })
    }
    let mut count = 0;
    for i in 0..locations {
        let site = Site {
            node: r.take(0, last)? as usize,
            capacity: r.take(1, 40_000)?,
            price: r.take(0, 100)? as u32,
            open: r.take(0, 7)? as u32,
            step_free: r.flag()?,
        };
        if site.price > 0 {
            count += 1
        }
        if count > 12 {
            return Err(Error::BadNumber);
        }
        if net.selected & (1 << i) != 0 && (site.price == 0 || site.open == 0) {
            return Err(Error::BadNumber);
        }
        net.sites.push(site)
    }
    if r.0.next().is_some() {
        return Err(Error::BadMessage);
    }
    if net.price(net.selected) > net.budget || net.selected.count_ones() > net.limit {
        return Err(Error::PlanOverBudget);
    }
    Ok(net)
}

fn summary(out: &mut Vec<i32>, s: &assignment::Score) {
    out.extend([s.covered, s.priority, s.seconds, s.exposure]);
}
fn path(out: &mut Vec<i32>, route: &Option<routes::Path>) {
    if let Some(route) = route {
        out.extend([
            route.walk as i32,
            route.sun as i32,
            route.roads.len() as i32,
        ]);
        out.extend(route.roads.iter().map(|&i| i as i32))
    } else {
        out.push(-1)
    }
}

/// Pairs are row-major. Encode only one set of paths for the chosen scenario.
pub(super) fn evaluate(n: &Network) -> Result<Vec<i32>> {
    let pairs = routes::matrix(n, n.scene, true)?;
    let current = assignment::solve(n, n.scene, n.selected, &pairs)?;
    let base = assignment::solve(n, n.scene, 0, &pairs)?;
    let mut out = vec![VERSION];
    summary(&mut out, &current.score);
    summary(&mut out, &base.score);
    for (i, choices) in pairs.iter().enumerate() {
        for (j, pair) in choices.iter().enumerate() {
            out.extend([
                current.assigned[i][j],
                base.assigned[i][j],
                i32::from(pair.in_time),
            ]);
            path(&mut out, &pair.best);
            path(&mut out, &pair.fast);
            path(&mut out, &pair.cool);
        }
    }
    Ok(out)
}

pub(super) fn plans(n: &Network) -> Result<Vec<i32>> {
    let ordered = planning::optimize(n)?;
    let mut out = vec![VERSION, ordered.len() as i32];
    for p in ordered {
        out.extend([p.mask as i32, p.price as i32]);
        for score in p.scores {
            summary(&mut out, &score);
        }
    }
    Ok(out)
}
