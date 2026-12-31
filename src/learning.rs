// =============================================================================
// 파일명: learning.rs
// 경로: src/learning.rs
// 목적: 퀴즈 및 격자 탐색 학습 규칙과 결정적 replay를 제공함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26
// =============================================================================

use crate::{
    algorithms::{GridDistances, Point, GRID_DIRECTIONS},
    core::Rules,
    simulation,
};
use serde::{de, Deserialize, Deserializer, Serialize};
use std::{fmt, rc::Rc};

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Kind {
    Quiz,
    Grid,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Params {
    kind: Kind,
    level: u32,
    choices: Vec<String>,
    correct: u32,
    grid: Vec<String>,
    #[serde(default)]
    trials: u32,
}

// JSON 배열이 params 객체의 위치 기반 표현으로 해석되는 것을 방지한다.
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

struct Grid {
    start: Point,
    distances: GridDistances,
}

impl Grid {
    fn new(rows: &[String]) -> Result<Self, String> {
        let height = rows.len();
        let width = rows.first().map_or(0, String::len);
        if !(3..=10).contains(&height)
            || !(3..=10).contains(&width)
            || rows.iter().any(|row| row.len() != width)
        {
            return Err("grid must be rectangular and 3..10 rows and columns".into());
        }
        let (mut start, mut goal) = (None, None);
        for (y, row) in rows.iter().enumerate() {
            for (x, cell) in row.bytes().enumerate() {
                let point = (x as i32, y as i32);
                match cell {
                    b'.' | b'#' => {}
                    b'S' if start.is_none() => start = Some(point),
                    b'G' if goal.is_none() => goal = Some(point),
                    _ => return Err("grid cells must be . # S G with one S and one G".into()),
                }
            }
        }
        let start = start.ok_or("grid requires one start S")?;
        let goal = goal.ok_or("grid requires one goal G")?;
        let walkable: Vec<Vec<bool>> = rows
            .iter()
            .map(|row| row.bytes().map(|cell| cell != b'#').collect())
            .collect();
        let distances = GridDistances::from_goal(&walkable, goal)?;
        let grid = Self { start, distances };
        if grid.distance(start).is_none() {
            return Err("grid goal must be reachable from start".into());
        }
        Ok(grid)
    }

    fn distance(&self, point: Point) -> Option<u32> {
        self.distances.distance(point)
    }

    fn optimal_with_budget(&self, budget: u32) -> Result<u32, String> {
        let distance = self.distance(self.start).ok_or("unreachable start")?;
        if distance > budget {
            return Err("grid goal cannot be reached within tick budget".into());
        }
        Ok(distance)
    }

    fn next(&self, point: Point) -> &'static str {
        self.distances.next_direction(point).unwrap_or("")
    }
}

enum Exercise {
    Quiz {
        count: u32,
        correct: u32,
        trials: u32,
    },
    Grid(Grid),
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Status {
    Active,
    Correct,
    Wrong,
}

#[derive(Clone, Serialize)]
struct State {
    status: Status,
    x: i32,
    y: i32,
    hints: u32,
    moves: u32,
    blocked: u32,
    optimal: u32,
    remaining: u32,
    next: &'static str,
    score: u32,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    observed: Vec<u32>,
    #[serde(skip)]
    exercise: Rc<Exercise>,
}

impl State {
    fn expected_score(&self) -> Result<u32, String> {
        if self.status != Status::Correct {
            return Ok(0);
        }
        let penalty = match &*self.exercise {
            Exercise::Quiz { .. } => 15 * self.hints,
            Exercise::Grid(_) => {
                let extra = self
                    .moves
                    .checked_sub(self.blocked)
                    .and_then(|moved| moved.checked_sub(self.optimal))
                    .ok_or("successful grid path is shorter than optimal")?;
                15 * self.hints + 5 * self.blocked + 2 * extra
            }
        };
        Ok(100_u32.saturating_sub(penalty))
    }
}

struct Learning;

impl Rules for Learning {
    const VERSION: &'static str = "learning-v1";
    const MAX_TICKS: u32 = 64;
    type Params = ObjectParams;
    type Action = String;
    type State = State;

    fn initial(params: &Self::Params, _seed: u32) -> Result<Self::State, String> {
        let params = &params.0;
        if !(1..=5).contains(&params.level) {
            return Err("level must be 1..5".into());
        }
        if params.trials > 6 {
            return Err("trials must be 0..6".into());
        }
        let (exercise, (x, y), optimal, next) = match params.kind {
            Kind::Quiz => {
                let count = params.choices.len();
                if !(2..=6).contains(&count) || params.correct as usize >= count {
                    return Err("quiz requires 2..6 choices and a valid correct index".into());
                }
                if !params.grid.is_empty() {
                    return Err("quiz grid must be empty".into());
                }
                if params.choices.iter().enumerate().any(|(index, choice)| {
                    let trimmed = choice.trim();
                    trimmed.is_empty()
                        || params.choices[..index]
                            .iter()
                            .any(|previous| previous.trim() == trimmed)
                }) {
                    return Err("quiz choices must be nonempty and unique after trimming".into());
                }
                (
                    Exercise::Quiz {
                        count: count as u32,
                        correct: params.correct,
                        trials: params.trials,
                    },
                    (-1, -1),
                    0,
                    "",
                )
            }
            Kind::Grid => {
                if !params.choices.is_empty() || params.correct != 0 {
                    return Err("grid requires empty choices and correct index 0".into());
                }
                if params.trials != 0 {
                    return Err("grid trials must be zero".into());
                }
                let grid = Grid::new(&params.grid)?;
                let start = grid.start;
                let optimal = grid.optimal_with_budget(Self::MAX_TICKS)?;
                let next = grid.next(start);
                (Exercise::Grid(grid), start, optimal, next)
            }
        };
        Ok(State {
            status: Status::Active,
            x,
            y,
            hints: 0,
            moves: 0,
            blocked: 0,
            optimal,
            remaining: optimal,
            next,
            score: 0,
            observed: Vec::new(),
            exercise: Rc::new(exercise),
        })
    }

    fn step(state: &Self::State, action: &Self::Action, _tick: u32) -> Result<Self::State, String> {
        if state.status != Status::Active {
            return Err("exercise already finished".into());
        }
        let mut next = state.clone();
        if action == "hint" {
            if state.hints >= 2 {
                return Err("hint budget exceeded".into());
            }
            next.hints += 1;
        } else {
            match &*state.exercise {
                Exercise::Quiz {
                    count,
                    correct,
                    trials,
                } => match action.as_bytes() {
                    [b't', b'r', b'y', b':', digit @ b'0'..=b'5'] => {
                        let index = u32::from(digit - b'0');
                        if index >= *trials {
                            return Err("observation index out of range".into());
                        }
                        if state.observed.contains(&index) {
                            return Err("observation already tried".into());
                        }
                        next.observed.push(index);
                    }
                    [digit @ b'0'..=b'5'] => {
                        let selected = u32::from(digit - b'0');
                        if selected >= *count {
                            return Err("quiz choice index out of range".into());
                        }
                        if *trials > 0 && state.observed.is_empty() {
                            return Err("quiz requires an observation before answering".into());
                        }
                        next.status = if selected == *correct {
                            Status::Correct
                        } else {
                            Status::Wrong
                        };
                    }
                    _ => return Err("invalid quiz action".into()),
                },
                Exercise::Grid(grid) => {
                    let (_, dx, dy) = GRID_DIRECTIONS
                        .iter()
                        .find(|(name, _, _)| *name == action)
                        .ok_or("invalid grid action")?;
                    let point = (state.x + dx, state.y + dy);
                    next.moves += 1;
                    if let Some(distance) = grid.distance(point) {
                        (next.x, next.y) = point;
                        next.remaining = distance;
                        next.next = grid.next(point);
                        if distance == 0 {
                            next.status = Status::Correct;
                        }
                    } else {
                        next.blocked += 1;
                    }
                }
            }
        }
        next.score = next.expected_score()?;
        Ok(next)
    }

    fn validate(state: &Self::State) -> Result<(), String> {
        let answered =
            matches!(&*state.exercise, Exercise::Quiz { .. }) && state.status != Status::Active;
        if state.hints > 2
            || state.observed.len() > 6
            || state.moves + state.hints + state.observed.len() as u32 + u32::from(answered)
                > Self::MAX_TICKS
            || state.blocked > state.moves
        {
            return Err("invalid action counters".into());
        }
        match &*state.exercise {
            Exercise::Quiz { trials, .. } => {
                if (state.x, state.y) != (-1, -1)
                    || state.moves != 0
                    || state.blocked != 0
                    || state.optimal != 0
                    || state.remaining != 0
                    || !state.next.is_empty()
                {
                    return Err("invalid quiz state".into());
                }
                if state.observed.iter().enumerate().any(|(index, value)| {
                    *value >= *trials || state.observed[..index].contains(value)
                }) || (answered && *trials > 0 && state.observed.is_empty())
                {
                    return Err("invalid observations".into());
                }
            }
            Exercise::Grid(grid) => {
                let successful = state.moves - state.blocked;
                let point = (state.x, state.y);
                if grid.distance(grid.start) != Some(state.optimal)
                    || grid.distance(point) != Some(state.remaining)
                    || state.next != grid.next(point)
                    || (state.remaining > 0 && state.next.is_empty())
                    || state.status == Status::Wrong
                    || !state.observed.is_empty()
                    || (state.status == Status::Correct) != (state.remaining == 0)
                    || state.remaining + successful < state.optimal
                    || state.remaining > state.optimal + successful
                {
                    return Err("invalid grid state".into());
                }
            }
        }
        if state.score != state.expected_score()? {
            return Err("invalid score".into());
        }
        Ok(())
    }
}

pub fn run(input: &[u8]) -> Result<Vec<u8>, String> {
    simulation::run::<Learning>(input)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn quiz_params() -> Value {
        json!({"kind":"quiz","level":1,"choices":["a","b","c"],"correct":1,"grid":[]})
    }

    fn grid_params() -> Value {
        json!({"kind":"grid","level":2,"choices":[],"correct":0,"grid":["S..",".#.","..G"]})
    }

    fn input(params: Value, choices: &[&str]) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "rules":"learning-v1","strict":true,"seed":7,
            "params":params,"choices":choices
        }))
        .unwrap()
    }

    fn replay(params: Value, choices: &[&str]) -> Value {
        serde_json::from_slice(&run(&input(params, choices)).unwrap()).unwrap()
    }

    #[test]
    fn quiz_correct_wrong_and_reproducible() {
        let request = input(quiz_params(), &["hint", "1"]);
        let response = run(&request).unwrap();
        assert_eq!(response, run(&request).unwrap());
        let result: Value = serde_json::from_slice(&response).unwrap();
        assert_eq!(
            result["finalState"],
            json!({
                "status":"correct","x":-1,"y":-1,"hints":1,"moves":0,"blocked":0,
                "optimal":0,"remaining":0,"next":"","score":85
            })
        );
        assert_eq!(result["ticks"][0]["state"]["score"], 0);
        assert_eq!(result["ticks"][1]["tick"], 2);
        let wrong = replay(quiz_params(), &["0"]);
        assert_eq!(wrong["finalState"]["status"], "wrong");
        assert_eq!(wrong["finalState"]["score"], 0);
    }

    #[test]
    fn observations_preserve_order_and_score() {
        let mut params = quiz_params();
        params["trials"] = json!(3);
        let request = input(params.clone(), &["hint", "try:2", "try:0", "hint", "1"]);
        let bytes = run(&request).unwrap();
        assert_eq!(bytes, run(&request).unwrap());
        let result: Value = serde_json::from_slice(&bytes).unwrap();
        assert!(result["initial"].get("observed").is_none());
        assert!(result["ticks"][0]["state"].get("observed").is_none());
        assert_eq!(result["ticks"][1]["state"]["observed"], json!([2]));
        assert_eq!(result["ticks"][2]["state"]["observed"], json!([2, 0]));
        assert_eq!(result["ticks"][2]["state"]["score"], 0);
        assert_eq!(result["ticks"][2]["state"]["status"], "active");
        assert_eq!(
            result["finalState"],
            json!({
                "status":"correct","x":-1,"y":-1,"hints":2,"moves":0,"blocked":0,
                "optimal":0,"remaining":0,"next":"","score":70,"observed":[2,0]
            })
        );
        let wrong = replay(params, &["try:1", "0"]);
        assert_eq!(wrong["finalState"]["status"], "wrong");
        assert_eq!(wrong["finalState"]["observed"], json!([1]));
        assert_eq!(wrong["finalState"]["score"], 0);
    }

    #[test]
    fn observations_require_valid_distinct_choices_before_answer() {
        let mut params = quiz_params();
        params["trials"] = json!(2);
        for actions in [
            vec!["1"],
            vec!["hint", "0"],
            vec!["try:0", "try:0"],
            vec!["try:2"],
            vec!["try:6"],
            vec!["try:01"],
            vec!["try:-1"],
            vec!["try:0", "1", "try:1"],
        ] {
            assert!(
                run(&input(params.clone(), &actions)).is_err(),
                "{actions:?}"
            );
        }
        assert!(run(&input(params.clone(), &[])).is_ok());
        assert!(run(&input(params, &["hint"])).is_ok());
        assert!(run(&input(quiz_params(), &["try:0"])).is_err());
        assert!(run(&input(grid_params(), &["try:0"])).is_err());

        let mut params = grid_params();
        params["trials"] = json!(1);
        assert!(run(&input(params.clone(), &[])).is_err());
        params["trials"] = json!(0);
        let result = replay(params, &[]);
        assert!(result["initial"].get("observed").is_none());

        for trials in [json!(-1), json!(7), json!(1.5), json!(null)] {
            let mut params = quiz_params();
            params["trials"] = trials;
            assert!(run(&input(params, &[])).is_err());
        }
        let mut params = quiz_params();
        params["trials"] = json!(6);
        let result = replay(params, &["try:5", "1"]);
        assert_eq!(result["finalState"]["observed"], json!([5]));
        assert_eq!(result["finalState"]["score"], 100);
    }

    #[test]
    fn grid_paths_ties_walls_and_score() {
        let result = replay(
            grid_params(),
            &[
                "hint", "up", "right", "down", "left", "down", "down", "right", "right",
            ],
        );
        assert_eq!(result["initial"]["optimal"], 4);
        assert_eq!(result["initial"]["next"], "right");
        assert_eq!(result["ticks"][3]["state"]["blocked"], 2);
        assert_eq!(
            result["finalState"],
            json!({
                "status":"correct","x":2,"y":2,"hints":1,"moves":8,"blocked":2,
                "optimal":4,"remaining":0,"next":"","score":71
            })
        );
        let result = replay(grid_params(), &["right", "right", "down", "down"]);
        assert_eq!(result["finalState"]["score"], 100);
        assert_eq!(result["ticks"][0]["state"]["remaining"], 3);
    }

    #[test]
    fn grid_prefers_up_over_right_when_tied() {
        let mut params = grid_params();
        params["grid"] = json!(["..G", "...", "S.."]);
        let result = replay(params, &[]);
        assert_eq!(result["initial"]["optimal"], 4);
        assert_eq!(result["initial"]["next"], "up");
        assert_eq!(result["initial"], result["finalState"]);
    }

    #[test]
    fn score_saturates_and_limits() {
        let mut choices = vec!["up"; 60];
        choices.extend(["right", "right", "down", "down"]);
        let result = replay(grid_params(), &choices);
        assert_eq!(result["finalState"]["score"], 0);
        assert_eq!(result["finalState"]["blocked"], 60);
        assert_eq!(result["finalState"]["moves"], 64);
        choices.push("hint");
        assert!(run(&input(grid_params(), &choices)).is_err());
        assert!(run(&input(quiz_params(), &["hint", "hint", "hint"])).is_err());
        assert!(run(&input(quiz_params(), &["2", "1"])).is_err());
        assert!(run(&input(
            grid_params(),
            &["right", "right", "down", "down", "hint"]
        ))
        .is_err());
        assert!(run(&input(quiz_params(), &["5"])).is_err());
        assert!(run(&input(quiz_params(), &["01"])).is_err());
        assert!(run(&input(grid_params(), &["0"])).is_err());
    }

    #[test]
    fn rejects_invalid_params_and_requests() {
        let cases = [
            ("level", json!(0)),
            ("level", json!(6)),
            ("kind", json!("other")),
            ("choices", json!(["a"])),
            ("choices", json!(["a", "a"])),
            ("choices", json!(["a", ""])),
            ("choices", json!(["a", " \t\n "])),
            ("choices", json!([" a ", "a"])),
            ("correct", json!(3)),
            ("grid", json!(["S.G", "...", "..."])),
            ("unexpected", json!(true)),
        ];
        for (key, value) in cases {
            let mut params = quiz_params();
            params[key] = value;
            assert!(run(&input(params, &[])).is_err());
        }
        for rows in [
            json!(["S..", ".#.", ".."]),
            json!(["S..", "...", "..."]),
            json!(["S..", "...", "G.G"]),
            json!(["S..", "S..", "..G"]),
            json!(["S##", "###", "##G"]),
            json!(["S..", ".?.", "..G"]),
            json!(["S..", "..G"]),
            json!(["S.G", "...", "한"]),
        ] {
            let mut params = grid_params();
            params["grid"] = rows;
            assert!(run(&input(params, &[])).is_err());
        }
        let mut params = grid_params();
        params["correct"] = json!(1);
        assert!(run(&input(params, &[])).is_err());
        let mut params = grid_params();
        params["choices"] = json!(["a", "b"]);
        assert!(run(&input(params, &[])).is_err());
        assert!(run(&input(json!(["quiz", 1, ["a", "b"], 0, []]), &[])).is_err());
        let mut request: Value = serde_json::from_slice(&input(quiz_params(), &[])).unwrap();
        request["strict"] = json!(false);
        assert!(run(&serde_json::to_vec(&request).unwrap()).is_err());
        request["strict"] = json!(true);
        request["unknown"] = json!(true);
        assert!(run(&serde_json::to_vec(&request).unwrap()).is_err());
    }

    #[test]
    fn rejects_grid_over_budget() {
        // 공통 BFS로 긴 일렬 경로를 만들어 학습 규칙의 틱 예산 경계를 검증한다.
        let grid = Grid {
            start: (0, 0),
            distances: GridDistances::from_goal(&[vec![true; 66]], (65, 0)).unwrap(),
        };
        assert!(grid.optimal_with_budget(Learning::MAX_TICKS).is_err());
        let grid = Grid {
            start: (0, 0),
            distances: GridDistances::from_goal(&[vec![true; 65]], (64, 0)).unwrap(),
        };
        assert_eq!(grid.optimal_with_budget(Learning::MAX_TICKS), Ok(64));
    }
}
