// 파일명: physics_studio.rs
// 경로: tests/physics_studio.rs
// 목적: 실제 TypeScript 생성기가 제시한 물리 문제를 Rust 공식으로 독립 검증함
// 작성자: AI전략팀
// 작성일: 2026-12-26

use serde::Deserialize;
use std::process::Command;
use toolkit_simulation::physics::*;

#[derive(Deserialize)]
struct Exercise {
    id: String,
    level: u8,
    prompt: String,
    choices: Vec<String>,
    correct: usize,
    #[serde(default)]
    trials: Vec<Trial>,
}

#[derive(Deserialize)]
struct Trial {
    label: String,
    result: String,
}

fn numbers(text: &str) -> Vec<u64> {
    text.split(|ch: char| !ch.is_ascii_digit())
        .filter(|part| !part.is_empty())
        .map(|part| part.parse().unwrap())
        .collect()
}

#[test]
fn generated_physics_matches_rust() -> Result<(), Box<dyn std::error::Error>> {
    let samples = Command::new("node")
        .args([
            "--input-type=module",
            "--eval",
            r#"
        import { generate } from './target/ts/studio/generator.js';
        const seeds = [...Array(512).keys(), 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff];
        for (const seed of seeds) for (let level=1; level<=5; ++level) {
            console.log(JSON.stringify(generate('physics',level,seed)));
        }
    "#,
        ])
        .output()?;
    assert!(
        samples.status.success(),
        "{}",
        String::from_utf8_lossy(&samples.stderr)
    );
    let mut count = [0; 5];
    for row in std::str::from_utf8(&samples.stdout)?.lines() {
        let item: Exercise = serde_json::from_str(row)?;
        let expected = match (item.level, numbers(&item.prompt).as_slice()) {
            (1, &[speed, time]) => distance(speed, time)?,
            (2, &[length, time]) => average_speed(length, time)?,
            (3, &[v1, t1, v2, t2]) => distance(v1, t1)?.checked_add(distance(v2, t2)?).unwrap(),
            (4, &[arm, force, other]) => {
                assert_eq!(item.trials.len(), 3);
                for trial in &item.trials {
                    let test_force = numbers(&trial.label)[0];
                    let direction = match lever_direction(force, arm, test_force, other)? {
                        LeverDirection::LeftDown => "왼쪽",
                        LeverDirection::RightDown => "오른쪽",
                        LeverDirection::Balanced => "평형",
                    };
                    assert!(trial.result.starts_with(direction), "{}", item.id);
                    assert_eq!(
                        numbers(&trial.result),
                        [lever_torque(test_force, other)?],
                        "{}",
                        item.id
                    );
                }
                lever_balance_force(force, arm, other)?
            }
            (5, &[mass, rise, length, g]) => {
                ramp_force(mass.checked_mul(g).unwrap(), rise, length)?
            }
            _ => panic!("unexpected physics prompt for {}", item.id),
        };
        assert_eq!(
            item.choices[item.correct],
            expected.to_string(),
            "{}",
            item.id
        );
        count[usize::from(item.level) - 1] += 1;
    }
    assert_eq!(count, [516; 5]);
    Ok(())
}
