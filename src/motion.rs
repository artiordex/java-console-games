// =============================================================================
// 파일명: motion.rs
// 경로: src/motion.rs
// 목적: 연료와 이동 제약이 있는 정수 운동 실험의 규칙과 replay를 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use crate::{
    algorithms::bounded_bfs,
    core::Rules,
    physics::{advance_motion, KinematicState},
    simulation,
};
use serde::{de, Deserialize, Deserializer, Serialize};
use std::fmt;

const MAX_TICKS: u32 = 64;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
struct Params {
    length: i32,
    start: i32,
    target: i32,
    velocity: i32,
    max_speed: i32,
    fuel: u32,
}

// params는 이름이 지정된 JSON 객체만 허용한다.
struct ObjectParams(Params);

impl<'de> Deserialize<'de> for ObjectParams {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct ParamsVisitor;
        impl<'de> de::Visitor<'de> for ParamsVisitor {
            type Value = ObjectParams;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("a params object")
            }

            fn visit_map<M: de::MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
                Params::deserialize(de::value::MapAccessDeserializer::new(map)).map(ObjectParams)
            }
        }
        deserializer.deserialize_map(ParamsVisitor)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Action {
    Left,
    Coast,
    Right,
}

impl<'de> Deserialize<'de> for Action {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let action = String::deserialize(deserializer)?;
        match action.as_str() {
            "left" => Ok(Self::Left),
            "coast" => Ok(Self::Coast),
            "right" => Ok(Self::Right),
            _ => Err(de::Error::unknown_variant(
                &action,
                &["left", "coast", "right"],
            )),
        }
    }
}

impl Action {
    const ORDER: [Self; 3] = [Self::Left, Self::Coast, Self::Right];

    fn acceleration(self) -> i32 {
        match self {
            Self::Left => -1,
            Self::Coast => 0,
            Self::Right => 1,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Active,
    Arrived,
    Stuck,
}

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Node {
    motion: KinematicState,
    fuel: u32,
}

#[derive(Clone, Copy)]
struct Config {
    length: i32,
    target: i32,
    max_speed: i32,
    initial_fuel: u32,
}

struct Analysis {
    status: Status,
    remaining: Option<u32>,
    next: Option<Action>,
    allowed: Vec<Action>,
}

impl Config {
    fn valid_node(self, node: Node) -> bool {
        (0..self.length).contains(&node.motion.position)
            && (-self.max_speed..=self.max_speed).contains(&node.motion.velocity)
            && node.fuel <= self.initial_fuel
    }

    fn is_goal(self, node: Node) -> bool {
        node.motion.position == self.target && node.motion.velocity == 0
    }

    fn transition(self, node: Node, action: Action) -> Option<Node> {
        let acceleration = action.acceleration();
        let fuel = if acceleration == 0 {
            node.fuel
        } else {
            node.fuel.checked_sub(1)?
        };
        let motion = advance_motion(node.motion, acceleration)?;
        let next = Node { motion, fuel };
        self.valid_node(next).then_some(next)
    }

    fn analyze(self, node: Node, moves: u32) -> Result<Analysis, String> {
        let max_depth = MAX_TICKS.checked_sub(moves).ok_or("move budget exceeded")?;
        if self.is_goal(node) {
            return Ok(Analysis {
                status: Status::Arrived,
                remaining: Some(0),
                next: None,
                allowed: Vec::new(),
            });
        }
        // 위치, 속도, 연료의 감소 가능한 모든 조합 수를 상태 방문 예산으로 사용한다.
        let max_states =
            self.length as usize * (2 * self.max_speed + 1) as usize * (node.fuel + 1) as usize;
        let solution = bounded_bfs(
            node,
            &Action::ORDER,
            max_depth,
            max_states,
            |candidate| self.is_goal(*candidate),
            |candidate, action| self.transition(*candidate, action),
        )
        .map_err(|error| error.to_string())?;
        if let Some(path) = solution {
            let allowed = Action::ORDER
                .into_iter()
                .filter(|action| self.transition(node, *action).is_some())
                .collect();
            Ok(Analysis {
                status: Status::Active,
                remaining: Some(path.distance),
                next: path.first_action,
                allowed,
            })
        } else {
            Ok(Analysis {
                status: Status::Stuck,
                remaining: None,
                next: None,
                allowed: Vec::new(),
            })
        }
    }
}

#[derive(Serialize)]
struct State {
    status: Status,
    position: i32,
    velocity: i32,
    fuel: u32,
    moves: u32,
    remaining: Option<u32>,
    next: Option<Action>,
    allowed: Vec<Action>,
    #[serde(skip)]
    config: Config,
}

impl State {
    fn new(config: Config, node: Node, moves: u32) -> Result<Self, String> {
        let analysis = config.analyze(node, moves)?;
        Ok(Self {
            status: analysis.status,
            position: node.motion.position,
            velocity: node.motion.velocity,
            fuel: node.fuel,
            moves,
            remaining: analysis.remaining,
            next: analysis.next,
            allowed: analysis.allowed,
            config,
        })
    }

    fn node(&self) -> Node {
        Node {
            motion: KinematicState {
                position: self.position,
                velocity: self.velocity,
            },
            fuel: self.fuel,
        }
    }
}

struct Motion;

impl Rules for Motion {
    const VERSION: &'static str = "motion-v1";
    const MAX_TICKS: u32 = MAX_TICKS;
    type Params = ObjectParams;
    type Action = Action;
    type State = State;

    fn initial(params: &Self::Params, _seed: u32) -> Result<Self::State, String> {
        let params = &params.0;
        if !(3..=31).contains(&params.length)
            || !(0..params.length).contains(&params.start)
            || !(0..params.length).contains(&params.target)
            || !(1..=4).contains(&params.max_speed)
            || !(-params.max_speed..=params.max_speed).contains(&params.velocity)
            || params.fuel > 16
        {
            return Err("motion parameters out of range".into());
        }
        let config = Config {
            length: params.length,
            target: params.target,
            max_speed: params.max_speed,
            initial_fuel: params.fuel,
        };
        let node = Node {
            motion: KinematicState {
                position: params.start,
                velocity: params.velocity,
            },
            fuel: params.fuel,
        };
        State::new(config, node, 0)
    }

    fn step(state: &Self::State, action: &Self::Action, tick: u32) -> Result<Self::State, String> {
        if state.status != Status::Active {
            return Err("motion already finished".into());
        }
        if tick != state.moves + 1 || tick > MAX_TICKS {
            return Err("invalid motion tick".into());
        }
        let node = state
            .config
            .transition(state.node(), *action)
            .ok_or("invalid motion action")?;
        State::new(state.config, node, tick)
    }

    fn validate(state: &Self::State) -> Result<(), String> {
        let node = state.node();
        if !state.config.valid_node(node)
            || state.moves > MAX_TICKS
            || state.config.initial_fuel - state.fuel > state.moves
        {
            return Err("invalid motion counters or physical state".into());
        }
        let expected = state.config.analyze(node, state.moves)?;
        if state.status != expected.status
            || state.remaining != expected.remaining
            || state.next != expected.next
            || state.allowed != expected.allowed
        {
            return Err("invalid motion solution state".into());
        }
        Ok(())
    }
}

pub fn run(input: &[u8]) -> Result<Vec<u8>, String> {
    simulation::run::<Motion>(input)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn params() -> Value {
        json!({"length":7,"start":0,"target":3,"velocity":0,"maxSpeed":2,"fuel":2})
    }

    fn input(params: Value, choices: &[&str]) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "rules":"motion-v1","seed":0,"strict":true,"params":params,"choices":choices
        }))
        .unwrap()
    }

    fn replay(params: Value, choices: &[&str]) -> Value {
        serde_json::from_slice(&run(&input(params, choices)).unwrap()).unwrap()
    }

    #[test]
    fn accelerate_coast_brake_and_reproduce() {
        let request = input(params(), &["right", "coast", "coast", "left"]);
        let bytes = run(&request).unwrap();
        assert_eq!(bytes, run(&request).unwrap());
        let result: Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(
            result["initial"],
            json!({
                "status":"active","position":0,"velocity":0,"fuel":2,"moves":0,
                "remaining":4,"next":"right","allowed":["coast","right"]
            })
        );
        assert_eq!(
            result["ticks"][0]["state"],
            json!({
                "status":"active","position":1,"velocity":1,"fuel":1,"moves":1,
                "remaining":3,"next":"coast","allowed":["left","coast","right"]
            })
        );
        assert_eq!(result["ticks"][2]["state"]["position"], 3);
        assert_eq!(result["ticks"][2]["state"]["status"], "active");
        assert_eq!(
            result["finalState"],
            json!({
                "status":"arrived","position":3,"velocity":0,"fuel":0,"moves":4,
                "remaining":0,"next":null,"allowed":[]
            })
        );
    }

    #[test]
    fn initial_and_post_action_stuck_or_arrived() {
        let mut initial = params();
        initial["target"] = json!(0);
        initial["fuel"] = json!(0);
        let result = replay(initial.clone(), &[]);
        assert_eq!(result["finalState"]["status"], "arrived");
        assert_eq!(result["finalState"]["remaining"], 0);
        assert!(run(&input(initial, &["coast"])).is_err());

        let mut moving_at_target = params();
        moving_at_target["start"] = json!(3);
        moving_at_target["velocity"] = json!(1);
        moving_at_target["fuel"] = json!(1);
        let result = replay(moving_at_target, &["left"]);
        assert_eq!(result["initial"]["status"], "active");
        assert_eq!(result["initial"]["next"], "left");
        assert_eq!(result["initial"]["remaining"], 1);
        assert_eq!(result["finalState"]["status"], "arrived");
        assert_eq!(result["finalState"]["position"], 3);

        let mut no_fuel = params();
        no_fuel["fuel"] = json!(0);
        let result = replay(no_fuel, &[]);
        assert_eq!(result["finalState"]["status"], "stuck");
        assert_eq!(result["finalState"]["remaining"], Value::Null);
        assert_eq!(result["finalState"]["allowed"], json!([]));

        let result = replay(params(), &["right", "left"]);
        assert_eq!(
            result["finalState"],
            json!({
                "status":"stuck","position":1,"velocity":0,"fuel":0,"moves":2,
                "remaining":null,"next":null,"allowed":[]
            })
        );
        assert!(run(&input(params(), &["right", "left", "coast"])).is_err());
    }

    #[test]
    fn ordered_shortest_path_and_signed_velocity() {
        let tied = json!({"length":5,"start":0,"target":4,"velocity":1,"maxSpeed":2,"fuel":3});
        let result = replay(tied.clone(), &[]);
        assert_eq!(result["initial"]["remaining"], 4);
        assert_eq!(result["initial"]["next"], "coast");
        for actions in [
            ["coast", "right", "left", "left"],
            ["right", "left", "coast", "left"],
        ] {
            assert_eq!(
                replay(tied.clone(), &actions)["finalState"]["status"],
                "arrived"
            );
        }
        let reverse = json!({"length":7,"start":3,"target":0,"velocity":0,"maxSpeed":2,"fuel":2});
        let result = replay(reverse, &["left", "coast", "coast", "right"]);
        assert_eq!(result["initial"]["next"], "left");
        assert_eq!(result["ticks"][0]["state"]["velocity"], -1);
        assert_eq!(result["finalState"]["status"], "arrived");
    }

    #[test]
    fn tick_budget_ends_at_last_possible_move() {
        let adjacent = json!({"length":3,"start":0,"target":1,"velocity":0,"maxSpeed":1,"fuel":2});
        let mut actions = vec!["coast"; 62];
        actions.extend(["right", "left"]);
        let result = replay(adjacent.clone(), &actions);
        assert_eq!(result["finalState"]["status"], "arrived");
        assert_eq!(result["finalState"]["moves"], 64);

        let result = replay(adjacent.clone(), &vec!["coast"; 63]);
        assert_eq!(result["finalState"]["status"], "stuck");
        assert_eq!(result["ticks"][61]["state"]["remaining"], 2);
        assert!(run(&input(adjacent.clone(), &vec!["coast"; 64])).is_err());
        assert!(run(&input(adjacent, &vec!["coast"; 65])).is_err());
    }

    #[test]
    fn rejects_invalid_params_actions_and_requests() {
        for (key, value) in [
            ("length", json!(2)),
            ("length", json!(32)),
            ("start", json!(-1)),
            ("start", json!(7)),
            ("target", json!(7)),
            ("velocity", json!(3)),
            ("velocity", json!(-3)),
            ("maxSpeed", json!(0)),
            ("maxSpeed", json!(5)),
            ("maxSpeed", json!(i32::MIN)),
            ("fuel", json!(17)),
            ("fuel", json!(-1)),
            ("fuel", json!(1.5)),
            ("extra", json!(0)),
        ] {
            let mut invalid = params();
            invalid[key] = value;
            assert!(run(&input(invalid, &[])).is_err(), "{key}");
        }
        assert!(run(&input(json!([7, 0, 3, 0, 2, 2]), &[])).is_err());
        assert!(run(&input(params(), &["left"])).is_err());
        assert!(run(&input(params(), &["unknown"])).is_err());
        let speed_limited =
            json!({"length":7,"start":2,"target":5,"velocity":2,"maxSpeed":2,"fuel":4});
        let result = replay(speed_limited.clone(), &[]);
        assert_eq!(result["initial"]["status"], "active");
        assert_eq!(result["initial"]["allowed"], json!(["left", "coast"]));
        assert!(run(&input(speed_limited, &["right"])).is_err());

        let mut request: Value = serde_json::from_slice(&input(params(), &[])).unwrap();
        request["choices"] = json!([{"right":null}]);
        assert!(run(&serde_json::to_vec(&request).unwrap()).is_err());
        request["choices"] = json!([]);
        request["strict"] = json!(false);
        assert!(run(&serde_json::to_vec(&request).unwrap()).is_err());
        request["strict"] = json!(true);
        request["rules"] = json!("other-v1");
        assert!(run(&serde_json::to_vec(&request).unwrap()).is_err());
    }

    #[test]
    fn invariant_validation_rejects_corrupted_state() {
        let params: ObjectParams = serde_json::from_value(params()).unwrap();
        let mut state = Motion::initial(&params, 0).unwrap();
        state.next = Some(Action::Left);
        assert!(Motion::validate(&state).is_err());
        let mut state = Motion::initial(&params, 0).unwrap();
        state.fuel = 1;
        assert!(Motion::validate(&state).is_err());
        let mut state = Motion::initial(&params, 0).unwrap();
        state.position = -1;
        assert!(Motion::validate(&state).is_err());
    }
}
