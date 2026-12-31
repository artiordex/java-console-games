// 파일명: build.rs
// 경로: build.rs
// 목적: 선택한 프로젝트의 규칙 한 개만 컴파일 대상으로 지정함
// 작성자: AI전략팀
// 작성일: 2026-12-26
// 수정일: 2026-12-26

fn main() {
    println!("cargo:rerun-if-env-changed=LUDUS_GAME");
    let id = std::env::var("LUDUS_GAME").unwrap_or_else(|_| "flow".into());
    assert!(
        id.as_bytes().first().is_some_and(u8::is_ascii_lowercase)
            && id.len() <= 48
            && id
                .bytes()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'),
        "invalid LUDUS_GAME"
    );
    println!("cargo:rustc-env=LUDUS_RULES=../games/{id}/rules.rs");
}
