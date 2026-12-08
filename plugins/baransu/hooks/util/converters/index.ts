import type { RuleConverter } from '../../engine'
import { toml } from './toml'

const BY_NAME: Readonly<Record<string, RuleConverter>> = { [toml.name]: toml }

export function converterNamed(name: string): RuleConverter | undefined {
  return Object.hasOwn(BY_NAME, name) ? BY_NAME[name] : undefined
}
