import { cardText, type View } from '../../../engine'
import type { Host } from '../ports'

export const hostView: View<Host> = {
  async show(h, card, at) {
    if (at) {
      try {
        h.invalidate()
      } catch {}
      return
    }
    try {
      await h.append(cardText(card))
    } catch {}
  },
}
