//! CoolParcel kernel. Graph indices and seconds enter and leave as signed 32-bit
//! integers. Optimization costs and totals use 64-bit arithmetic internally.
//! The WebAssembly bridge copies bounded integer streams, with no shared pointers.

mod assignment;
mod codec;
mod planning;
mod routes;

use std::cell::RefCell;

const SCENES: usize = 3;
const MAX_INPUT: usize = 32_768;

#[derive(Clone, Debug)]
struct Road {
    ends: [usize; 2],
    meters: u32,
    canopy: u32,
    wait: u32,
    open: u32,
    stairs: bool,
}

#[derive(Clone, Debug)]
struct Area {
    node: usize,
    people: i32,
    priority: bool,
    step_free: bool,
    speed: u32, // centimetres per second
}

#[derive(Clone, Debug)]
struct Site {
    node: usize,
    capacity: i32,
    price: u32, // zero marks an existing facility
    open: u32,
    step_free: bool,
}

#[derive(Clone, Debug)]
struct Network {
    nodes: usize,
    roads: Vec<Road>,
    areas: Vec<Area>,
    sites: Vec<Site>,
    walk: u32,
    sun: u32,
    weight: u32,
    prioritize: bool,
    budget: u32,
    limit: u32,
    scene: usize,
    selected: u32,
}

impl Network {
    fn active(&self, i: usize, scene: usize, mask: u32) -> bool {
        let site = &self.sites[i];
        site.open & (1 << scene) != 0 && (site.price == 0 || mask & (1 << i) != 0)
    }
    fn price(&self, mask: u32) -> u32 {
        self.sites
            .iter()
            .enumerate()
            .filter(|(i, _)| mask & (1 << *i) != 0)
            .map(|(_, s)| s.price)
            .sum()
    }
    fn cost(&self, walk: u32, sun: u32) -> i64 {
        i64::from(walk * (100 - self.weight) + sun * self.weight)
    }
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
#[repr(i32)]
pub enum Error {
    BadMessage = -1,
    BadNumber = -2,
    PlanOverBudget = -3,
    SearchLimit = -4,
    Unbalanced = -5,
    UnknownOperation = -6,
}
type Result<T> = std::result::Result<T, Error>;

/// Native clients use the exact same framed protocol as the browser worker.
pub fn run(words: &[i32], operation: i32) -> Result<Vec<i32>> {
    let net = codec::decode(words)?;
    match operation {
        1 => codec::evaluate(&net),
        2 => codec::plans(&net),
        _ => Err(Error::UnknownOperation),
    }
}

#[derive(Default)]
struct Port {
    input: Vec<i32>,
    output: Vec<i32>,
    overflow: bool,
}
thread_local! {
    static CHANNEL:RefCell<Port>=RefCell::new(Port::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn reset() {
    CHANNEL.with_borrow_mut(|p| {
        p.input.clear();
        p.output.clear();
        p.overflow = false;
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn push(word: i32) {
    CHANNEL.with_borrow_mut(|p| {
        if p.input.len() >= MAX_INPUT {
            p.overflow = true
        } else {
            p.input.push(word)
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn solve(operation: i32) -> i32 {
    CHANNEL.with_borrow_mut(|p| {
        p.output.clear();
        if p.overflow {
            return Error::BadMessage as i32;
        }
        match run(&p.input, operation) {
            Ok(words) => {
                p.output = words;
                p.output.len() as i32
            }
            Err(e) => e as i32,
        }
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn at(index: usize) -> i32 {
    CHANNEL.with_borrow(|p| p.output.get(index).copied().unwrap_or(-1))
}

#[cfg(test)]
mod tests;
