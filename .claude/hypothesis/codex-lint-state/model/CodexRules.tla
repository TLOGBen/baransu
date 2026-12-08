---- MODULE CodexRules ----
EXTENDS Naturals, FiniteSets

CONSTANTS Items, Events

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
  promptSeen,
  allDone,
  stranded

judgeVars == <<delivered, extra, lostG, generated, holdOut, releaseOut, ranG, failDeny, gaveUpDead,
               promptOk, promptSeen, allDone, stranded>>

C1 == ~lostG

C2 == \A i \in Items : delivered[i] <= 1 + extra[i]

C3 == /\ (promptOk => \A i \in generated : delivered[i] >= 1)
      /\ (allDone => ~stranded)

C4 == \A r \in releaseOut \cup ranG : \E r2 \in holdOut : r2 < r

C5 == ~failDeny

C6 == ~gaveUpDead
====
