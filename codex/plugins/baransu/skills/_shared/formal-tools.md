# formal-tools — the checkers and provers, how to find them, how to install them

The one list of the formal tools `$baransu:hypothesis` can use. `$baransu:hypothesis` reads it to see what is here; `$baransu:health`'s environment doctor reads it to install what is not. Sources checked 2026-12-27.

| Tool | Reach for it when | Shows it runs | Where it comes from |
|---|---|---|---|
| Java 21 or later | TLC and Apalache run on it | `java -version` | **one step**: winget `EclipseAdoptium.Temurin.21.JDK`, or the platform's package manager |
| TLC | order, retries, state machines: every state of a TLA+ model within a scope | `tlc Spec.tla`, or `java -cp <tla2tools.jar> tlc2.TLC Spec.tla` | manual: `tla2tools.jar` from https://github.com/tlaplus/tlaplus/releases |
| Apalache | the same TLA+ model through SMT: integers past TLC's 32 bits, or an inductive invariant | `apalache-mc check --inv=Inv --length=10 Spec.tla` | manual: the archive from https://github.com/apalache-mc/apalache/releases |
| TLAPS | an invariant of the TLA+ model for every size | `tlapm Proofs.tla` | manual, Linux and macOS: the newest archive, a prerelease, from https://github.com/tlaplus/tlapm/releases (the last full release is from 2022) |
| Lean 4 with Mathlib | a mathematical statement for every size | `lake env lean File.lean` inside the Mathlib project | **one step** for `elan`, which brings `lean` and `lake`: winget `Lean.Elan`, or `elan-init` from https://github.com/leanprover/elan. Mathlib is manual: below |
| Kani | Rust code on every input, within an unwinding | `cargo kani --version` | manual, Linux and macOS: `cargo install --locked kani-verifier`, then `cargo kani setup` |
| CBMC | C code on every input, within an unwinding | `cbmc --version` | Kani brings its own copy; alone, `brew install cbmc` is **one step**, elsewhere the `.msi` or `.deb` from https://github.com/diffblue/cbmc/releases |
| Verus | Rust code, proved for every input | `verus file.rs` | manual: the archive from https://github.com/verus-lang/verus/releases, then the `rustup install` line it prints for its own toolchain |
| Dafny | an algorithm written in Dafny, proved for every input | `dafny verify file.dfy` | **one step** with the .NET 10 SDK: `dotnet tool install --global dafny` |
| Z3 | policy logic, small arithmetic and bit-vector questions | `uv run --no-project --with z3-solver python x.py` | nothing to install: `uv` fetches it |
| Storm | an exact probability on a Markov chain or decision process, read from a PRISM file | `uv run --no-project --with stormpy python x.py` | nothing to install: `uv` fetches it, on Linux and macOS |

- **On Windows, look in WSL before calling a tool missing.** TLAPS, Kani and Storm have no Windows build, so they run there, through the shell the user set up, since another one may not have their `PATH`: `wsl.exe -e zsh -ic '<command>'` when that is zsh. A `tlapm` or `cbmc` on the Windows `PATH` may be a shim that forwards to WSL; give it paths relative to the current folder.
- **Name the Lean version.** Outside a project with a `lean-toolchain`, `lean` follows elan's default and may download a new release just to answer `--version`; `elan toolchain list` shows what is here without that. `statechart.md` pins the version its program reads.
- **Mathlib is a dependency of a project, not a tool.** Reuse the machine's Mathlib project when it has one. For a new one, in a folder of the user's choosing: `lake new <name> math`, then `lake exe cache get` inside it before any build; without the cache Mathlib compiles from source for hours.
- **Installed is not working.** Before a verdict rests on a tool, see it catch one planted error, not only print its version.
