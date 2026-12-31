// =============================================================================
// 파일명: algorithms.rs
// 경로: src/algorithms.rs
// 목적: 고정 예산 상태 탐색과 격자 최단 경로의 거리와 첫 행동을 계산함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use std::{
    collections::{BTreeSet, VecDeque},
    fmt,
};

/// BFS가 목표까지 계산한 최소 이동 횟수와 그 경로의 첫 행동
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BfsResult<A> {
    pub distance: u32,
    pub first_action: Option<A>,
}

/// 방문한 고유 상태가 탐색 예산을 초과했음을 나타낸다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BfsError {
    StateBudgetExceeded,
}

impl fmt::Display for BfsError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("BFS state budget exceeded")
    }
}

impl std::error::Error for BfsError {}

/// 행동 하나를 비용 1로 취급하는 BFS.
/// 시작 상태를 포함하여 max_states개의 고유 상태만 방문하고 깊이는 max_depth로 제한한다.
/// 전이와 목표 판정이 결정적이면 같은 actions 순서에서 동일한 최단 경로를 선택한다.
/// 주어진 깊이 내에 목표를 찾지 못하면 Ok(None), 상태 예산을 초과하면 Err를 반환한다.
pub fn bounded_bfs<S: Clone + Ord, A: Copy>(
    start: S,
    actions: &[A],
    max_depth: u32,
    max_states: usize,
    mut is_goal: impl FnMut(&S) -> bool,
    mut transition: impl FnMut(&S, A) -> Option<S>,
) -> Result<Option<BfsResult<A>>, BfsError> {
    if max_states == 0 {
        return Err(BfsError::StateBudgetExceeded);
    }
    if is_goal(&start) {
        return Ok(Some(BfsResult {
            distance: 0,
            first_action: None,
        }));
    }
    let mut visited = BTreeSet::from([start.clone()]);
    let mut queue = VecDeque::from([(start, 0, None)]);
    while let Some((state, depth, first_action)) = queue.pop_front() {
        if depth == max_depth {
            continue;
        }
        for &action in actions {
            let Some(next) = transition(&state, action) else {
                continue;
            };
            if visited.contains(&next) {
                continue;
            }
            if visited.len() == max_states {
                return Err(BfsError::StateBudgetExceeded);
            }
            let distance = depth + 1;
            let first_action = first_action.or(Some(action));
            if is_goal(&next) {
                return Ok(Some(BfsResult {
                    distance,
                    first_action,
                }));
            }
            visited.insert(next.clone());
            queue.push_back((next, distance, first_action));
        }
    }
    Ok(None)
}

/// x는 열, y는 행인 0부터 시작하는 격자 좌표
pub type Point = (i32, i32);

/// 최단 경로가 여럿인 경우 상, 우, 하, 좌 순서로 선택한다.
pub const GRID_DIRECTIONS: [(&str, i32, i32); 4] = [
    ("up", 0, -1),
    ("right", 1, 0),
    ("down", 0, 1),
    ("left", -1, 0),
];

fn at<T>(rows: &[Vec<T>], (x, y): Point) -> Option<&T> {
    rows.get(usize::try_from(y).ok()?)?
        .get(usize::try_from(x).ok()?)
}

/// 비용이 1인 상하좌우 이동으로 목표에서 역방향 BFS를 수행한 거리표
pub struct GridDistances {
    distances: Vec<Vec<Option<u32>>>,
}

impl GridDistances {
    /// 직사각형 격자에서 true 셀만 통과하며 goal까지의 최단 거리표를 생성한다.
    pub fn from_goal(walkable: &[Vec<bool>], goal: Point) -> Result<Self, String> {
        let height = walkable.len();
        let width = walkable.first().map_or(0, Vec::len);
        if height == 0
            || width == 0
            || walkable.iter().any(|row| row.len() != width)
            || i32::try_from(width).is_err()
            || i32::try_from(height).is_err()
        {
            return Err("walkable grid must be a nonempty rectangle".into());
        }
        if at(walkable, goal) != Some(&true) {
            return Err("goal must be inside the walkable grid".into());
        }

        let mut distances = vec![vec![None::<u32>; width]; height];
        let mut queue = VecDeque::from([goal]);
        distances[goal.1 as usize][goal.0 as usize] = Some(0);
        while let Some((x, y)) = queue.pop_front() {
            let distance = distances[y as usize][x as usize].expect("queued cell has distance");
            for (_, dx, dy) in GRID_DIRECTIONS {
                let point = (x + dx, y + dy);
                if at(walkable, point) == Some(&true) && at(&distances, point) == Some(&None) {
                    let next = distance.checked_add(1).ok_or("grid distance overflow")?;
                    distances[point.1 as usize][point.0 as usize] = Some(next);
                    queue.push_back(point);
                }
            }
        }
        Ok(Self { distances })
    }

    /// 목표까지의 최단 이동 횟수. 막힌 셀, 고립된 셀과 격자 밖은 None이다.
    pub fn distance(&self, point: Point) -> Option<u32> {
        at(&self.distances, point).copied().flatten()
    }

    /// 거리 1 감소를 보장하는 첫 방향. 이미 목표이거나 도달 불가능하면 None이다.
    pub fn next_direction(&self, point: Point) -> Option<&'static str> {
        let (x, y) = point;
        let target_distance = self.distance(point)?.checked_sub(1)?;
        GRID_DIRECTIONS
            .iter()
            .find(|(_, dx, dy)| self.distance((x + dx, y + dy)) == Some(target_distance))
            .map(|(name, _, _)| *name)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bounded_bfs_preserves_order_and_minimum_distance() {
        let transition = |state: &u32, action| match (*state, action) {
            (0, 'a') => Some(1),
            (0, 'b') => Some(2),
            (1 | 2, 'a') => Some(3),
            (1 | 2, 'b') => Some(0),
            _ => None,
        };
        assert_eq!(
            bounded_bfs(0, &['a', 'b'], 2, 4, |state| *state == 3, transition),
            Ok(Some(BfsResult {
                distance: 2,
                first_action: Some('a')
            }))
        );
        assert_eq!(
            bounded_bfs(0, &['b', 'a'], 2, 4, |state| *state == 3, transition),
            Ok(Some(BfsResult {
                distance: 2,
                first_action: Some('b')
            }))
        );
        assert_eq!(
            bounded_bfs(0, &['a', 'b'], 1, 4, |state| *state == 3, transition),
            Ok(None)
        );
        assert_eq!(
            bounded_bfs(0, &['a', 'b'], 2, 2, |state| *state == 3, transition),
            Err(BfsError::StateBudgetExceeded)
        );
        assert_eq!(
            bounded_bfs(3, &['a', 'b'], 0, 1, |state| *state == 3, transition),
            Ok(Some(BfsResult {
                distance: 0,
                first_action: None
            }))
        );
        assert_eq!(
            bounded_bfs(3, &['a', 'b'], 0, 0, |state| *state == 3, transition),
            Err(BfsError::StateBudgetExceeded)
        );
    }

    #[test]
    fn grid_distances_and_tie_order() {
        let distances =
            GridDistances::from_goal(&[vec![true; 3], vec![true; 3], vec![true; 3]], (1, 1))
                .unwrap();
        assert_eq!(distances.distance((0, 2)), Some(2));
        assert_eq!(distances.next_direction((0, 2)), Some("up"));
        assert_eq!(distances.next_direction((0, 0)), Some("right"));
        assert_eq!(distances.next_direction((2, 0)), Some("down"));
        assert_eq!(distances.next_direction((2, 2)), Some("up"));
        assert_eq!(distances.distance((1, 1)), Some(0));
        assert_eq!(distances.next_direction((1, 1)), None);
    }

    #[test]
    fn grid_unreachable_and_invalid_input() {
        let distances =
            GridDistances::from_goal(&[vec![true, false, true], vec![true, false, true]], (0, 0))
                .unwrap();
        for point in [(1, 0), (2, 0), (-1, 0), (0, 2)] {
            assert_eq!(distances.distance(point), None);
            assert_eq!(distances.next_direction(point), None);
        }
        assert!(GridDistances::from_goal(&[], (0, 0)).is_err());
        assert!(GridDistances::from_goal(&[vec![true], vec![]], (0, 0)).is_err());
        assert!(GridDistances::from_goal(&[vec![false]], (0, 0)).is_err());
        assert!(GridDistances::from_goal(&[vec![true]], (1, 0)).is_err());
    }
}
