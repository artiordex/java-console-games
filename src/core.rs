// =============================================================================
// 파일명: core.rs
// 경로: src/core.rs
// 목적: 결정적 규칙의 공통 계약을 정의함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use serde::{de::DeserializeOwned, Serialize};

/// 규칙 버전은 상태 전이, 타이브레이크 및 실행 예산을 고정한다.
/// 게임 규칙과 상태의 직렬화는 같은 입력에서 항상 같은 결과를 만들어야 한다.
pub trait Rules {
    const VERSION: &'static str;
    const MAX_TICKS: u32;
    type Params: DeserializeOwned;
    type Action: DeserializeOwned + Serialize;
    type State: Serialize;

    fn initial(params: &Self::Params, seed: u32) -> Result<Self::State, String>;
    fn step(state: &Self::State, action: &Self::Action, tick: u32) -> Result<Self::State, String>;
    fn validate(state: &Self::State) -> Result<(), String>;
}
