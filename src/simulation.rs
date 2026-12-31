// =============================================================================
// 파일명: simulation.rs
// 경로: src/simulation.rs
// 목적: 게임별 규칙의 공통 입력 검증, 틱 실행 및 replay 생성을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use crate::core::Rules;
use serde::{ser::SerializeStruct, Deserialize, Serialize, Serializer};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Request<P, A> {
    rules: String,
    seed: u32,
    strict: bool,
    params: P,
    choices: Vec<A>,
}

#[derive(Serialize)]
struct Tick<A, S> {
    tick: u32,
    choice: A,
    state: S,
}

struct Response<A, S> {
    rules: &'static str,
    seed: u32,
    initial: S,
    ticks: Vec<Tick<A, S>>,
}

impl<A: Serialize, S: Serialize> Serialize for Response<A, S> {
    fn serialize<T: Serializer>(&self, serializer: T) -> Result<T::Ok, T::Error> {
        // 최종 상태는 기존 스냅샷을 참조하여 별도 Clone 요구 없이 기록한다.
        let final_state = self.ticks.last().map_or(&self.initial, |tick| &tick.state);
        let mut response = serializer.serialize_struct("Response", 6)?;
        response.serialize_field("rules", self.rules)?;
        response.serialize_field("seed", &self.seed)?;
        response.serialize_field("strict", &true)?;
        response.serialize_field("initial", &self.initial)?;
        response.serialize_field("ticks", &self.ticks)?;
        response.serialize_field("finalState", final_state)?;
        response.end()
    }
}

/// 하나의 JSON 요청을 실행하고 초기 상태와 모든 틱의 선택 및 상태를 반환한다.
/// 빈 선택 목록도 유효하며 초기 상태를 최종 상태로 기록한다.
pub fn run<R: Rules>(input: &[u8]) -> Result<Vec<u8>, String> {
    if input
        .iter()
        .copied()
        .find(|byte| !byte.is_ascii_whitespace())
        != Some(b'{')
    {
        return Err("request must be a JSON object".into());
    }
    simulation_sdk::run_json(input, simulate::<R>)
}

fn simulate<R: Rules>(
    request: Request<R::Params, R::Action>,
) -> Result<Response<R::Action, R::State>, String> {
    if request.rules != R::VERSION {
        return Err(format!("rules must be {}", R::VERSION));
    }
    if !request.strict {
        return Err("strict must be true".into());
    }
    if request.choices.len() > R::MAX_TICKS as usize {
        return Err(format!("choices exceed tick budget {}", R::MAX_TICKS));
    }

    let initial = R::initial(&request.params, request.seed)
        .map_err(|error| format!("initialization failed: {error}"))?;
    R::validate(&initial).map_err(|error| format!("initial state invariant failed: {error}"))?;

    let mut ticks: Vec<Tick<R::Action, R::State>> = Vec::with_capacity(request.choices.len());
    for (index, choice) in request.choices.into_iter().enumerate() {
        let tick = (index + 1) as u32;
        let previous = ticks.last().map_or(&initial, |entry| &entry.state);
        let state = R::step(previous, &choice, tick)
            .map_err(|error| format!("step failed at tick {tick}: {error}"))?;
        R::validate(&state)
            .map_err(|error| format!("state invariant failed at tick {tick}: {error}"))?;
        ticks.push(Tick {
            tick,
            choice,
            state,
        });
    }
    Ok(Response {
        rules: R::VERSION,
        seed: request.seed,
        initial,
        ticks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    struct TestRules;

    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Params {
        start: u32,
    }

    #[derive(Deserialize, Serialize)]
    #[serde(deny_unknown_fields)]
    struct Action {
        delta: u32,
    }

    #[derive(Serialize)]
    struct State {
        value: u32,
        tick: u32,
    }

    impl Rules for TestRules {
        const VERSION: &'static str = "test-v1";
        const MAX_TICKS: u32 = 2;
        type Params = Params;
        type Action = Action;
        type State = State;

        fn initial(params: &Self::Params, seed: u32) -> Result<Self::State, String> {
            Ok(State {
                value: params.start.checked_add(seed).ok_or("overflow")?,
                tick: 0,
            })
        }

        fn step(
            state: &Self::State,
            action: &Self::Action,
            tick: u32,
        ) -> Result<Self::State, String> {
            Ok(State {
                value: state.value.checked_add(action.delta).ok_or("overflow")?,
                tick,
            })
        }

        fn validate(state: &Self::State) -> Result<(), String> {
            if state.value > 10 {
                return Err("value exceeds 10".into());
            }
            Ok(())
        }
    }

    fn input(start: u32, seed: u32, deltas: &[u32]) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "rules": TestRules::VERSION,
            "seed": seed,
            "strict": true,
            "params": {"start": start},
            "choices": deltas.iter().map(|delta| json!({"delta": delta})).collect::<Vec<_>>()
        }))
        .unwrap()
    }

    #[test]
    fn reproducible_full_replay() {
        let request = input(1, 2, &[3, 4]);
        let bytes = run::<TestRules>(&request).unwrap();
        assert_eq!(bytes, run::<TestRules>(&request).unwrap());
        assert_eq!(
            serde_json::from_slice::<Value>(&bytes).unwrap(),
            json!({
                "rules": "test-v1",
                "seed": 2,
                "strict": true,
                "initial": {"value": 3, "tick": 0},
                "ticks": [
                    {"tick": 1, "choice": {"delta": 3}, "state": {"value": 6, "tick": 1}},
                    {"tick": 2, "choice": {"delta": 4}, "state": {"value": 10, "tick": 2}}
                ],
                "finalState": {"value": 10, "tick": 2}
            })
        );
    }

    #[test]
    fn legacy_session_api_returns_identical_replay() {
        fn run_legacy<R: crate::session::Rules>(request: &[u8]) -> Vec<u8> {
            crate::session::run::<R>(request).unwrap()
        }
        let request = input(1, 2, &[3, 4]);
        assert_eq!(
            run_legacy::<TestRules>(&request),
            run::<TestRules>(&request).unwrap()
        );
    }

    #[test]
    fn empty_choices() {
        let bytes = run::<TestRules>(&input(1, 2, &[])).unwrap();
        let response: Value = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(response["ticks"], json!([]));
        assert_eq!(response["initial"], response["finalState"]);
    }

    #[test]
    fn rejects_budget_overrun() {
        let error = run::<TestRules>(&input(1, 2, &[1, 1, 1])).unwrap_err();
        assert_eq!(error, "choices exceed tick budget 2");
    }

    #[test]
    fn rejects_invariants_and_reports_tick() {
        let error = run::<TestRules>(&input(11, 0, &[])).unwrap_err();
        assert_eq!(error, "initial state invariant failed: value exceeds 10");
        let error = run::<TestRules>(&input(6, 0, &[2, 3])).unwrap_err();
        assert_eq!(error, "state invariant failed at tick 2: value exceeds 10");
        let error = run::<TestRules>(&input(1, 0, &[1, u32::MAX])).unwrap_err();
        assert_eq!(error, "step failed at tick 2: overflow");
    }

    #[test]
    fn rejects_malformed_requests() {
        let cases = [
            "",
            "{}",
            "null",
            r#"["test-v1",0,true,{"start":0},[]]"#,
            r#"{"rules":"other","seed":0,"strict":true,"params":{"start":0},"choices":[]}"#,
            r#"{"rules":"test-v1","seed":0,"strict":false,"params":{"start":0},"choices":[]}"#,
            r#"{"rules":"test-v1","seed":-1,"strict":true,"params":{"start":0},"choices":[]}"#,
            r#"{"rules":"test-v1","seed":4294967296,"strict":true,"params":{"start":0},"choices":[]}"#,
            r#"{"rules":"test-v1","seed":0,"strict":true,"choices":[]}"#,
            r#"{"rules":"test-v1","seed":0,"strict":true,"params":{"start":0},"choices":{}}"#,
            r#"{"rules":"test-v1","seed":0,"strict":true,"params":{"start":0},"choices":[true]}"#,
            r#"{"rules":"test-v1","seed":0,"strict":true,"params":{"start":0},"choices":[],"extra":0}"#,
            r#"{"rules":"test-v1","seed":0,"seed":0,"strict":true,"params":{"start":0},"choices":[]}"#,
            r#"{"rules":"test-v1","seed":0,"strict":true,"params":{"start":0},"choices":[]}{}"#,
        ];
        for malformed in cases {
            assert!(
                run::<TestRules>(malformed.as_bytes()).is_err(),
                "{malformed}"
            );
        }
    }
}
