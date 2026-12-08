import { runnerMachine } from '../../engine/scope/machine'
import type { Host } from './ports'
import { hostRunner } from './ports'

export const hostMachine = runnerMachine<Host>(hostRunner)
