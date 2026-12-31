// 파일명: rules.rs
// 경로: games/__ID__/rules.rs
// 목적: 새 규칙의 초기 상태와 한 틱의 상태 변화 및 검증 지점을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

use crate::{core::Rules, simulation};
use serde::{Deserialize, Serialize};

struct Module;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Params {
    start: i32,
}

#[derive(Serialize)]
struct State {
    value: i32,
}

impl Rules for Module {
    const VERSION: &'static str = "__ID__-v1";
    const MAX_TICKS: u32 = 64;
    type Params = Params;
    type Action = i32;
    type State = State;

    fn initial(params: &Params, _seed: u32) -> Result<State, String> {
        Ok(State {
            value: params.start,
        })
    }

    // 산술 예제만 포함함. 프로젝트별 선택 유형과 전이 규칙은 이곳에서 정의함
    fn step(state: &State, delta: &i32, _tick: u32) -> Result<State, String> {
        let value = state.value.checked_add(*delta).ok_or("value overflow")?;
        Ok(State { value })
    }

    fn validate(state: &State) -> Result<(), String> {
        if state.value < 0 {
            return Err("negative value".into());
        }
        Ok(())
    }
}

pub fn run(input: &[u8]) -> Result<Vec<u8>, String> {
    simulation::run::<Module>(input)
}
