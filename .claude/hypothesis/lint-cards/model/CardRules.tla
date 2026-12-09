---- MODULE CardRules ----
EXTENDS Naturals, FiniteSets

CONSTANTS Calls

VARIABLES
  mode,
  running,
  held,
  kept,
  open,
  openBase,
  cardDrawn,
  errDrawn,
  user

judgeVars == <<mode, running, held, kept, open, openBase, cardDrawn, errDrawn, user>>

Seen(c) == mode[c] = "solo" \/ (mode[c] = "group" /\ open)

A == \A c \in Calls : (Seen(c) /\ ~running[c] /\ kept[c]) => cardDrawn[c] >= 1

B == \A c \in Calls : (Seen(c) /\ ~running[c] /\ held[c] /\ kept[c]) => ~errDrawn[c]

D == \A c \in Calls : cardDrawn[c] <= 1

F == open = openBase

Q1 == (\E c \in Calls : mode[c] = "group" /\ ~running[c] /\ kept[c]) => open
====
