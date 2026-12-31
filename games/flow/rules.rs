// =============================================================================
// 파일명: rules.rs
// 경로: games/flow/rules.rs
// 목적: FLOW의 결정적 경로 예약, 정산 및 replay를 구현함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use serde::{Deserialize, Serialize};

const RULES: &str = "flow-bridge-v1";
const ROUND_VEHICLES: [u32; 2] = [3, 4];
const WINNING_TOTAL: u32 = 46;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    rules: String,
    seed: u64,
    strict: bool,
    choices: [bool; 2],
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum Route {
    Upper,
    Lower,
    Bridge,
}

impl Route {
    const ORDER: [Self; 3] = [Self::Upper, Self::Lower, Self::Bridge];

    fn duration(self, x: u32, y: u32) -> u32 {
        match self {
            Self::Upper => x + 5,
            Self::Lower => 5 + y,
            Self::Bridge => x + y,
        }
    }

    fn increments(self) -> (u32, u32) {
        match self {
            Self::Upper => (1, 0),
            Self::Lower => (0, 1),
            Self::Bridge => (1, 1),
        }
    }
}

#[derive(Serialize)]
struct Tick {
    tick: u32,
    costs: Vec<u32>,
    route: Route,
    x: u32,
    y: u32,
}

#[derive(Serialize)]
struct Round {
    vehicles: u32,
    open: bool,
    ticks: Vec<Tick>,
    durations: Vec<u32>,
    total: u32,
}

#[derive(Serialize)]
struct Response {
    rules: &'static str,
    seed: u64,
    strict: bool,
    choices: [bool; 2],
    rounds: Vec<Round>,
    total: u32,
    won: bool,
}

fn check_invariants(open: bool, tick: u32, x: u32, y: u32, counts: [u32; 3]) -> Result<(), String> {
    let [upper, lower, bridge] = counts;
    if upper + lower + bridge != tick
        || x != upper + bridge
        || y != lower + bridge
        || (!open && bridge != 0)
    {
        return Err(format!("FLOW state invariant failed at tick {tick}"));
    }
    Ok(())
}

fn run_round(vehicles: u32, open: bool) -> Result<Round, String> {
    let routes = &Route::ORDER[..if open { 3 } else { 2 }];
    let (mut x, mut y) = (0, 0);
    let mut counts = [0_u32; 3];
    let mut ticks = Vec::with_capacity(vehicles as usize);
    for tick in 1..=vehicles {
        let costs: Vec<u32> = routes
            .iter()
            .map(|route| {
                let (dx, dy) = route.increments();
                route.duration(x + dx, y + dy)
            })
            .collect();

        // Strictly smaller costs replace the previous choice, preserving ties.
        let mut chosen = 0;
        for candidate in 1..costs.len() {
            if costs[candidate] < costs[chosen] {
                chosen = candidate;
            }
        }
        let route = routes[chosen];
        let (dx, dy) = route.increments();
        x += dx;
        y += dy;
        counts[chosen] += 1;
        check_invariants(open, tick, x, y, counts)?;
        ticks.push(Tick {
            tick,
            costs,
            route,
            x,
            y,
        });
    }

    // Vehicles depart together, so every reservation uses the final traffic.
    let durations: Vec<u32> = ticks.iter().map(|tick| tick.route.duration(x, y)).collect();
    let total = durations.iter().sum();
    Ok(Round {
        vehicles,
        open,
        ticks,
        durations,
        total,
    })
}

pub fn run(input: &[u8]) -> Result<Vec<u8>, String> {
    if input
        .iter()
        .copied()
        .find(|byte| !byte.is_ascii_whitespace())
        != Some(b'{')
    {
        return Err("request must be a JSON object".into());
    }
    simulation_sdk::run_json(input, simulate)
}

fn simulate(request: Request) -> Result<Response, String> {
    if request.rules != RULES {
        return Err(format!("rules must be {RULES}"));
    }
    if request.seed != 0 {
        return Err("seed must be 0".into());
    }
    if !request.strict {
        return Err("strict must be true".into());
    }

    let rounds: Vec<Round> = ROUND_VEHICLES
        .iter()
        .copied()
        .zip(request.choices)
        .map(|(vehicles, open)| run_round(vehicles, open))
        .collect::<Result<_, _>>()?;
    let total = rounds.iter().map(|round| round.total).sum();
    Ok(Response {
        rules: RULES,
        seed: request.seed,
        strict: request.strict,
        choices: request.choices,
        rounds,
        total,
        won: total <= WINNING_TOTAL,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn request(choices: [bool; 2]) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "rules": RULES,
            "seed": 0,
            "strict": true,
            "choices": choices,
        }))
        .unwrap()
    }

    #[test]
    fn all_choices_scores() {
        let cases = [
            ([false, false], [20, 28], 48),
            ([false, true], [20, 32], 52),
            ([true, false], [18, 28], 46),
            ([true, true], [18, 32], 50),
        ];
        for (choices, scores, total) in cases {
            let replay: Value = serde_json::from_slice(&run(&request(choices)).unwrap()).unwrap();
            assert_eq!(replay["choices"], json!(choices));
            assert_eq!(replay["rounds"][0]["total"], json!(scores[0]));
            assert_eq!(replay["rounds"][1]["total"], json!(scores[1]));
            assert_eq!(replay["total"], json!(total));
            assert_eq!(replay["won"], json!(total <= WINNING_TOTAL));
        }
    }

    #[test]
    fn replay_states_and_ties() {
        let input = request([true, false]);
        let bytes = run(&input).unwrap();
        assert_eq!(bytes, run(&input).unwrap());
        let reordered =
            br#"{"choices":[true,false],"strict":true,"seed":0,"rules":"flow-bridge-v1"}"#;
        assert_eq!(bytes, run(reordered).unwrap());
        let replay: Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(
            replay["rounds"],
            json!([
                {
                    "vehicles": 3, "open": true,
                    "ticks": [
                        {"tick": 1, "costs": [6, 6, 2], "route": "bridge", "x": 1, "y": 1},
                        {"tick": 2, "costs": [7, 7, 4], "route": "bridge", "x": 2, "y": 2},
                        {"tick": 3, "costs": [8, 8, 6], "route": "bridge", "x": 3, "y": 3}
                    ],
                    "durations": [6, 6, 6], "total": 18
                },
                {
                    "vehicles": 4, "open": false,
                    "ticks": [
                        {"tick": 1, "costs": [6, 6], "route": "upper", "x": 1, "y": 0},
                        {"tick": 2, "costs": [7, 6], "route": "lower", "x": 1, "y": 1},
                        {"tick": 3, "costs": [7, 7], "route": "upper", "x": 2, "y": 1},
                        {"tick": 4, "costs": [8, 7], "route": "lower", "x": 2, "y": 2}
                    ],
                    "durations": [7, 7, 7, 7], "total": 28
                }
            ])
        );
    }

    #[test]
    fn rejects_bad_input() {
        let cases = [
            "",
            "{}",
            r#"["flow-bridge-v1",0,true,[true,false]]"#,
            r#"{"rules":"other","seed":0,"strict":true,"choices":[true,false]}"#,
            r#"{"rules":"flow-bridge-v1","seed":1,"strict":true,"choices":[true,false]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":false,"choices":[true,false]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"choices":[true,false]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"choices":[true]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"choices":[true,false,true]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"choices":[true,0]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"choices":[true,false],"extra":0}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"strict":true,"choices":[true,false]}"#,
            r#"{"rules":"flow-bridge-v1","seed":0,"strict":true,"choices":[true,false]}{}"#,
        ];
        for input in cases {
            assert!(run(input.as_bytes()).is_err(), "{input}");
        }
    }

    #[test]
    fn rejects_broken_state() {
        assert!(check_invariants(false, 1, 1, 0, [1, 0, 0]).is_ok());
        assert!(check_invariants(false, 1, 1, 1, [0, 0, 1]).is_err());
        assert!(check_invariants(true, 2, 1, 1, [0, 0, 1]).is_err());
        assert!(check_invariants(true, 1, 0, 1, [0, 0, 1]).is_err());
        assert!(check_invariants(true, 1, 1, 0, [0, 0, 1]).is_err());
    }
}
