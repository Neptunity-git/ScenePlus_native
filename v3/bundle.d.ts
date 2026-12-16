/** そのファイルと、読み込んでいるもの全部を、1つのコードの文字にまとめたもの（vite.config.ts の bundle） */
declare module "*?bundle" {
  const code: string;
  export default code;
}
