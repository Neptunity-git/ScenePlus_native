import react from "@vitejs/plugin-react";
import path from "node:path";
import { build, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** 1つのファイルと、それが読み込むものを、1つのコードの文字にまとめる */
async function toText(entry: string): Promise<string> {
  const made = await build({
    configFile: false,
    logLevel: "warn",
    plugins: [bundle()],
    build: { write: false, target: "es2023", lib: { entry, formats: ["iife"], name: "_" } },
  });
  const [first] = Array.isArray(made) ? made : [made];
  if (!first || !("output" in first)) throw new Error(`まとめられませんでした: ${entry}`);
  return first.output[0].code;
}

/** `import code from "./worker.ts?bundle"` で、まとめたコードを文字として受け取れるようにする */
function bundle(): Plugin {
  const mark = "\0bundle:";
  return {
    name: "sceneplus-bundle",
    enforce: "pre",
    resolveId: (id, from) => (id.endsWith("?bundle") && from ? mark + path.resolve(path.dirname(from), id.slice(0, -7)) : undefined),
    load: async (id) => (id.startsWith(mark) ? `export default ${JSON.stringify(await toText(id.slice(mark.length)))}` : undefined),
  };
}

/** 箱専用の小窓の中身（dist/boxes.js）と、HTML のエフェクトの前に足す橋渡し（dist/bridge.js）を置く。本体（Rust）が、隔離した住所のページに入れて渡す */
function boxesPage(): Plugin {
  return {
    name: "sceneplus-boxes",
    apply: "build",
    async generateBundle() {
      for (const name of ["boxes", "bridge"]) {
        const code = await toText(path.resolve(import.meta.dirname, `engine/${name}.ts`));
        // 橋渡しは1行にする。貼った HTML の、行の番号がずれないように
        this.emitFile({ type: "asset", fileName: name + ".js", source: code.trim().replaceAll("</script", "<\\/script") });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), bundle(), boxesPage()],
  base: "./",
  build: {
    target: "es2023",
    rollupOptions: { input: { index: path.resolve(import.meta.dirname, "index.html"), overlay: path.resolve(import.meta.dirname, "overlay.html") } },
  },
  test: { include: ["test/**/*.test.ts"] },
});
