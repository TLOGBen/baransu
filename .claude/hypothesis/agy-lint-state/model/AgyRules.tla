---- MODULE AgyRules ----
EXTENDS Naturals, FiniteSets

CONSTANTS Items, HoldLimit

VARIABLES
  delivered,
  extra,
  lostG,
  generated,
  holdOut,
  releaseOut,
  ranG,
  failDeny,
  gaveUpDead,
  promptOk,
  allDone,
  stranded,
  missedW,
  missedA,
  wrongConv,
  holdsAns,
  holdExtra,
  turnMissed,
  subLeft

A1 == ~lostG

A2 == \A i \in Items : delivered[i] <= 1 + extra[i]

A2Strict == \A i \in Items : delivered[i] <= 1

A3 == /\ (promptOk => \A i \in generated : delivered[i] >= 1)
      /\ (allDone => ~stranded)

A4 == \A r \in releaseOut \cup ranG : \E r2 \in holdOut : r2 < r

A5 == ~failDeny

A6 == ~gaveUpDead

O1w == missedW = {}

O1a == missedA = {}

O2 == ~wrongConv

T1 == holdsAns <= HoldLimit + holdExtra

T1Strict == holdsAns <= HoldLimit

T2 == ~turnMissed

E1 == ~subLeft
====
