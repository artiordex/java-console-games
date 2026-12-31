// =============================================================================
// 파일명: lib.rs
// 경로: src/lib.rs
// 목적: 프로젝트의 규칙을 Toolkit 공통 시뮬레이션 ABI에 연결함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

pub mod algorithms;
pub mod core;
pub mod learning;
pub mod motion;
pub mod physics;
pub mod simulation;

/// 기존 사용자 규칙의 공개 경로를 유지한다.
pub mod session {
    pub use crate::core::Rules;
    pub use crate::simulation::run;
}

mod project {
    include!(env!("LUDUS_RULES"));
}
pub use project::run;
simulation_sdk::export_simulation!(run);
