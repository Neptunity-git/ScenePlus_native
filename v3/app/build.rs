fn main() {
    println!("cargo:rerun-if-changed=../dist"); // 画面のファイルだけを直したときも、入れ直す
    tauri_build::build()
}
