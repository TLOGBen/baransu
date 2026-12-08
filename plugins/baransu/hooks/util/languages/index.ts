import type { Language } from '../../engine/ports'
import { csharp } from './csharp'
import { java } from './java'
import { python } from './python'
import { rust } from './rust'
import { typescript } from './typescript'

export const LANGUAGES: readonly Language[] = [typescript, python, csharp, java, rust]
