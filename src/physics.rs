// =============================================================================
// 파일명: physics.rs
// 경로: src/physics.rs
// 목적: 학습 문제에서 쓰는 정수 물리 계산을 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use std::{cmp::Ordering, fmt};

/// 계산에 실패한 이유를 구분한다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PhysicsError {
    ZeroDenominator,
    NonInteger,
    Overflow,
    InvalidGeometry,
}

impl fmt::Display for PhysicsError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        let message = match self {
            Self::ZeroDenominator => "denominator must be positive",
            Self::NonInteger => "result is not an integer",
            Self::Overflow => "result exceeds u64",
            Self::InvalidGeometry => "ramp rise exceeds ramp length",
        };
        formatter.write_str(message)
    }
}

impl std::error::Error for PhysicsError {}

/// 수평 지레에서 양쪽에 아래로 작용하는 힘에 따른 회전 방향
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LeverDirection {
    LeftDown,
    Balanced,
    RightDown,
}

/// 단위 시간으로 진행하는 1차원 정수 운동의 위치와 부호 있는 속도
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct KinematicState {
    pub position: i32,
    pub velocity: i32,
}

/// 한 tick에 정수 가속도 a를 적용한 뒤 위치를 갱신한다.
/// v' = v + a, x' = x + v'. a = 0이면 등속 운동이며 오버플로는 None으로 반환한다.
pub fn advance_motion(state: KinematicState, acceleration: i32) -> Option<KinematicState> {
    let velocity = state.velocity.checked_add(acceleration)?;
    let position = state.position.checked_add(velocity)?;
    Some(KinematicState { position, velocity })
}

fn exact_divide(numerator: u128, denominator: u64) -> Result<u64, PhysicsError> {
    let denominator = u128::from(denominator);
    if denominator == 0 {
        return Err(PhysicsError::ZeroDenominator);
    }
    if numerator % denominator != 0 {
        return Err(PhysicsError::NonInteger);
    }
    u64::try_from(numerator / denominator).map_err(|_| PhysicsError::Overflow)
}

// 두 u64의 최대 곱까지 u128로 정확히 표현할 수 있다.
fn product(left: u64, right: u64) -> u128 {
    u128::from(left) * u128::from(right)
}

/// 일정한 속력(m/s)과 시간(s)으로 이동한 거리(m)를 계산한다.
pub fn distance(speed_m_per_s: u64, time_s: u64) -> Result<u64, PhysicsError> {
    speed_m_per_s
        .checked_mul(time_s)
        .ok_or(PhysicsError::Overflow)
}

/// 전체 이동 거리(m)와 전체 경과 시간(s)으로 평균 속력(m/s)을 계산한다.
/// 경과 시간은 양수이며 결과가 정수일 때만 반환한다.
pub fn average_speed(distance_m: u64, time_s: u64) -> Result<u64, PhysicsError> {
    exact_divide(u128::from(distance_m), time_s)
}

/// 회전축에서 수직으로 작용하는 힘(N)과 힘팔 길이(m)의 토크(N·m)를 계산한다.
pub fn lever_torque(force_n: u64, arm_m: u64) -> Result<u64, PhysicsError> {
    force_n.checked_mul(arm_m).ok_or(PhysicsError::Overflow)
}

/// 이상적인 수평 지레를 평형으로 만들기 위해 오른쪽에 필요한 힘(N)을 계산한다.
/// 좌우 힘은 아래 방향이고 힘팔 길이(m)는 회전축부터의 거리이며 오른쪽 힘팔은 양수다.
pub fn lever_balance_force(
    left_force_n: u64,
    left_arm_m: u64,
    right_arm_m: u64,
) -> Result<u64, PhysicsError> {
    exact_divide(product(left_force_n, left_arm_m), right_arm_m)
}

/// 좌우 토크를 정확히 비교한다. 토크를 u64로 반환하지 않으므로 큰 토크도 비교할 수 있다.
pub fn lever_direction(
    left_force_n: u64,
    left_arm_m: u64,
    right_force_n: u64,
    right_arm_m: u64,
) -> Result<LeverDirection, PhysicsError> {
    let left = product(left_force_n, left_arm_m);
    let right = product(right_force_n, right_arm_m);
    Ok(match left.cmp(&right) {
        Ordering::Greater => LeverDirection::LeftDown,
        Ordering::Equal => LeverDirection::Balanced,
        Ordering::Less => LeverDirection::RightDown,
    })
}

/// 마찰이 없는 경사면에서 물체를 등속으로 밀어 올리는 데 필요한 힘(N)을 계산한다.
/// 물체의 무게는 N, 높이와 경사면 길이는 m이며 경사면 길이는 양수이고 높이 이상이다.
pub fn ramp_force(weight_n: u64, rise_m: u64, length_m: u64) -> Result<u64, PhysicsError> {
    if length_m == 0 {
        return Err(PhysicsError::ZeroDenominator);
    }
    if rise_m > length_m {
        return Err(PhysicsError::InvalidGeometry);
    }
    exact_divide(product(weight_n, rise_m), length_m)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integer_motion_transitions_and_overflow() {
        let state = KinematicState {
            position: 3,
            velocity: 2,
        };
        assert_eq!(
            advance_motion(state, 0),
            Some(KinematicState {
                position: 5,
                velocity: 2
            })
        );
        assert_eq!(
            advance_motion(state, -1),
            Some(KinematicState {
                position: 4,
                velocity: 1
            })
        );
        let state = KinematicState {
            position: 3,
            velocity: 0,
        };
        assert_eq!(
            advance_motion(state, -1),
            Some(KinematicState {
                position: 2,
                velocity: -1
            })
        );
        assert_eq!(
            advance_motion(
                KinematicState {
                    position: 0,
                    velocity: i32::MAX
                },
                1
            ),
            None
        );
        assert_eq!(
            advance_motion(
                KinematicState {
                    position: i32::MAX,
                    velocity: 1
                },
                0
            ),
            None
        );
    }

    #[test]
    fn speed_and_distance() {
        assert_eq!(distance(3, 5), Ok(15));
        assert_eq!(distance(0, 5), Ok(0));
        assert_eq!(distance(u64::MAX, 2), Err(PhysicsError::Overflow));
        assert_eq!(average_speed(15, 5), Ok(3));
        assert_eq!(average_speed(0, 5), Ok(0));
        assert_eq!(average_speed(7, 2), Err(PhysicsError::NonInteger));
        assert_eq!(average_speed(0, 0), Err(PhysicsError::ZeroDenominator));
    }

    #[test]
    fn lever_force_and_directions() {
        assert_eq!(lever_torque(8, 8), Ok(64));
        assert_eq!(lever_balance_force(8, 8, 4), Ok(16));
        assert_eq!(lever_direction(8, 8, 8, 4), Ok(LeverDirection::LeftDown));
        assert_eq!(lever_direction(8, 8, 12, 4), Ok(LeverDirection::LeftDown));
        assert_eq!(lever_direction(8, 8, 16, 4), Ok(LeverDirection::Balanced));
        assert_eq!(lever_direction(8, 8, 20, 4), Ok(LeverDirection::RightDown));
    }

    #[test]
    fn lever_errors_and_widened_arithmetic() {
        assert_eq!(lever_torque(u64::MAX, 2), Err(PhysicsError::Overflow));
        assert_eq!(
            lever_balance_force(8, 8, 0),
            Err(PhysicsError::ZeroDenominator)
        );
        assert_eq!(lever_balance_force(1, 1, 2), Err(PhysicsError::NonInteger));
        assert_eq!(
            lever_balance_force(u64::MAX, 2, 1),
            Err(PhysicsError::Overflow)
        );
        assert_eq!(
            lever_balance_force(u64::MAX, u64::MAX, u64::MAX),
            Ok(u64::MAX)
        );
        assert_eq!(
            lever_direction(u64::MAX, u64::MAX, u64::MAX, u64::MAX - 1),
            Ok(LeverDirection::LeftDown)
        );
    }

    #[test]
    fn ramp_force_and_constraints() {
        assert_eq!(ramp_force(60, 2, 6), Ok(20));
        assert_eq!(ramp_force(60, 0, 6), Ok(0));
        assert_eq!(ramp_force(60, 6, 6), Ok(60));
        assert_eq!(ramp_force(u64::MAX, u64::MAX, u64::MAX), Ok(u64::MAX));
        assert_eq!(ramp_force(60, 1, 0), Err(PhysicsError::ZeroDenominator));
        assert_eq!(ramp_force(60, 7, 6), Err(PhysicsError::InvalidGeometry));
        assert_eq!(ramp_force(7, 2, 3), Err(PhysicsError::NonInteger));
    }
}
