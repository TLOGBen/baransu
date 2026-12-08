---- MODULE LintRules ----
EXTENDS Naturals, FiniteSets

CONSTANTS Blocks, Cmds

VARIABLES
  ev,
  actor,
  wrongG,
  restated,
  reportOwedG,
  reportEmits,
  explainFlags,
  explainNow,
  heldTurnG,
  heldEverG,
  heldStepG,
  execCmd,
  execStep,
  editedG,
  reviewedAfterG,
  cmdAfterG,
  claimNoEdit,
  claimReviewed,
  claimCmd,
  spokeTurnG,
  actsTurnG,
  lastSeen,
  lastOutcome,
  ansOwedG,
  dupG,
  answerRowG,
  checkNow,
  checksG,
  askWarrantedG,
  stopHoldsG,
  qOwedG,
  qDeliv

judgeVars == <<ev, actor, wrongG, restated, reportOwedG, reportEmits, explainFlags, explainNow,
               heldTurnG, heldEverG, heldStepG, execCmd, execStep, editedG, reviewedAfterG, cmdAfterG,
               claimNoEdit, claimReviewed, claimCmd, spokeTurnG, actsTurnG, lastSeen, lastOutcome,
               ansOwedG, dupG, answerRowG, checkNow, checksG, askWarrantedG, stopHoldsG, qOwedG, qDeliv>>

R1 == ev = "UserPrompt" => \A b \in wrongG : restated[b] >= 1

R2 == \A b \in Blocks : restated[b] <= 1

R3 == [][actor' = "sub" => (restated' = restated /\ reportEmits' = reportEmits /\ explainFlags' = explainFlags)]_judgeVars

R4 == ev = "UserPrompt" => ~reportOwedG

R5 == [][reportEmits' > reportEmits => (reportOwedG \/ askWarrantedG')]_judgeVars

R19 == stopHoldsG <= 4

R21 == qDeliv <= 1 /\ (ev = "UserPrompt" => ~qOwedG)

R6 == execCmd # <<>> => execCmd \in heldTurnG

R7 == execCmd # <<>> => execCmd \in heldEverG

R8 == ev = "Ship" => ((claimReviewed => reviewedAfterG) /\ (claimCmd => cmdAfterG))

R9 == ev = "Ship" => (claimNoEdit => ~editedG)

R10 == (ev = "MainAct" /\ actsTurnG = 1 /\ ~spokeTurnG) => explainNow

R13 == ev = "Ship" => ((editedG /\ reviewedAfterG) => claimReviewed)

R14 == answerRowG => checkNow
R15 == ~dupG
R16 == checkNow => answerRowG
R17 == actor = "sub" => ~checkNow

R12 == (ev = "MainAct" /\ explainNow) => ~spokeTurnG

R11 == (execCmd # <<>> /\ execCmd[1] = "main") => \E s \in 0..(execStep - 1) : <<execCmd, s>> \in heldStepG
====
