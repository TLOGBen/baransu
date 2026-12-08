import { createEngine, type Lint } from '../../engine'
import { LANGUAGES } from '../../util/languages'
import { hostConfig } from './config'
import { hostMachine } from './machine'
import { hostClock, hostOf, hostRunner, hostState, whatNowSkill, type Dollar, type Host } from './ports'
import { hostView } from './view/port'

export const engine = createEngine<Host>({
  config: hostConfig(), runner: hostRunner, state: hostState, view: hostView, clock: hostClock, whatNowSkill, machine: hostMachine, languages: LANGUAGES,
  languageSetting: h => h.language(),
})

export async function lintOf($: Dollar): Promise<Lint<Host>> {
  return engine.ready(hostOf($))
}
