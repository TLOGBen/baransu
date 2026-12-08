import { SUPPORTED_LEAN } from "./ir.ts";

export type PlatformKey =
  | "darwin_aarch64"
  | "darwin_x86_64"
  | "linux_x86_64"
  | "linux_aarch64"
  | "windows_x86_64";

export type LeanRelease = {
  version: string;
  assets: Record<PlatformKey, { filename: string; sha256: string }>;
};

export const SUPPORTED_RELEASES: Readonly<Record<string, LeanRelease>> = {
  [SUPPORTED_LEAN]: {
    version: SUPPORTED_LEAN,
    assets: {
      darwin_aarch64: {
        filename: "lean-4.35.0-darwin_aarch64.zip",
        sha256: "55132a570e3dfc6203626944b262793c0f0f6a8230c0d09344a06ac992fac4a9",
      },
      darwin_x86_64: {
        filename: "lean-4.35.0-darwin.zip",
        sha256: "67002270b63c6cb12d6024fd00a38aa1e5fc9dc9b6c91cd3bd6f5aa34ed333ef",
      },
      linux_x86_64: {
        filename: "lean-4.35.0-linux.zip",
        sha256: "c8531faaa4a93d5a4dae0c742cbc1bd42a2993594d02f93a9d629ebf299fb2c8",
      },
      linux_aarch64: {
        filename: "lean-4.35.0-linux_aarch64.zip",
        sha256: "ffdfdbe00c975e3f31880fcb636135f6bec806d569583dcb280f5a68b6873e05",
      },
      windows_x86_64: {
        filename: "lean-4.35.0-windows.zip",
        sha256: "5fc033e93e1a7bc59c5ebf311103d2c9cd18d4b3eddda4ffa3414e8adb0ef79e",
      },
    },
  },
};

export function parseLeanToolchain(raw: string): string {
  const line = raw
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0 && !entry.startsWith("#"));
  if (!line) throw new Error("lean-toolchain is empty.");
  const colon = line.lastIndexOf(":");
  const tag = colon === -1 ? line : line.slice(colon + 1);
  if (!tag) throw new Error(`Cannot read Lean version from lean-toolchain entry ${line}.`);
  return tag.startsWith("v") ? tag : `v${tag}`;
}

export function assertSupportedLean(version: string): string {
  if (!(version in SUPPORTED_RELEASES))
    throw new Error(
      `Unsupported Lean toolchain ${version}. statechart supports only ${SUPPORTED_LEAN}.`,
    );
  return version;
}

export function platformKeyOf(input: { platform: string; arch: string }): PlatformKey | undefined {
  if (input.platform === "darwin" && input.arch === "arm64") return "darwin_aarch64";
  if (input.platform === "darwin" && input.arch === "x64") return "darwin_x86_64";
  if (input.platform === "linux" && input.arch === "x64") return "linux_x86_64";
  if (input.platform === "linux" && input.arch === "arm64") return "linux_aarch64";
  if (input.platform === "win32" && input.arch === "x64") return "windows_x86_64";
  return undefined;
}

export function miseLeanTool(input: {
  version: string;
  platform: PlatformKey;
}): string | undefined {
  const release = SUPPORTED_RELEASES[input.version];
  if (!release) return undefined;
  const asset = release.assets[input.platform];
  const bare = input.version.replace(/^v/, "");
  const url = `https://github.com/leanprover/lean4/releases/download/${input.version}/${asset.filename}`;
  return `http:lean[url=${url},checksum=sha256:${asset.sha256}]@${bare}`;
}
