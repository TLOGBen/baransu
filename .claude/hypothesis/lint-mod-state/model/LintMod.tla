---- MODULE LintMod ----
EXTENDS LintRules, Integers, FiniteSets

CONSTANTS Fix, Now, Break, MaxSteps,
  Mut,
  Ans

M(x) == Mut = x

N == Fix /\ Now
V2 == Fix /\ ~Now
Calls == {1, 2}
Dirs == {"a", "b"}
Other(d) == IF d = "a" THEN "b" ELSE "a"
ActKinds == {"edit", "bash", "bashwrite", "cd", "subcd", "ro"} \cup Cmds
Outcomes == {"ok", "deny", "error"}
MsgKinds == {"plain", "ns", "skill", "builtin"}

VARIABLES
  n, inTurn,
  spoke,
  slips,
  tools,
  textLong,
  pendingReport,
  previewed,
  editSeq,
  reviewedAt,
  cmdSeqs,
  langKnown,
  trackedCwd,
  stepC,
  pc, snap, seen,
  beginStep,
  cwdG,
  userSpokeG,
  nextBlock,
  workG, reportG,
  late,
  answering,
  rowLate, rowStep,
  stopHeld,
  stopHolds,
  askedG,
  stopPassedG,
  queued,
  snapQ

codeVars == <<spoke, slips, tools, textLong, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs, langKnown, trackedCwd>>
NewVars == <<stopHeld, stopHolds, askedG, stopPassedG, queued, snapQ, askWarrantedG, stopHoldsG, qOwedG, qDeliv>>
vars == <<judgeVars, codeVars, n, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG, late,
          answering, rowLate, rowStep, stopHeld, stopHolds, askedG, stopPassedG, queued, snapQ>>

Restate(S) == [b \in Blocks |-> IF b \in S THEN restated[b] + (IF Break = "R2" THEN 2 ELSE 1) ELSE restated[b]]
Idle == \A c \in Calls : pc[c] = "idle"
NoOut == explainNow' = FALSE /\ execCmd' = <<>> /\ execStep' = execStep
NoClaim == UNCHANGED <<claimNoEdit, claimReviewed, claimCmd>>
NoLast == UNCHANGED <<lastSeen, lastOutcome>>
NoHold == UNCHANGED <<heldTurnG, heldEverG, heldStepG>>
Step == n < MaxSteps /\ n' = n + 1
Key(actor0, cmd, dir) == IF Fix THEN <<actor0, cmd, dir>> ELSE cmd

AnsQuiet == /\ checkNow' = FALSE /\ answerRowG' = FALSE
            /\ UNCHANGED <<answering, rowLate, rowStep, ansOwedG, dupG, checksG>>
Deliver(d, s) ==
  /\ answering' = (IF d THEN answering \cup {s} ELSE answering)
  /\ ansOwedG' = (IF d THEN ansOwedG \cup {s} ELSE ansOwedG)
  /\ checkNow' = FALSE /\ answerRowG' = FALSE /\ UNCHANGED <<rowLate, rowStep, dupG, checksG>>
Reply(rs, vis) ==
  LET answered == IF vis THEN {x \in ansOwedG : x < rs} ELSE {}
      taken    == IF Break = "R14" THEN {}
                  ELSE IF Ans = "naive" THEN answering
                  ELSE IF vis \/ Break = "vis" THEN {x \in answering : x < stepC}
                  ELSE {}
  IN /\ checkNow' = (taken # {}) /\ answerRowG' = (answered # {})
     /\ answering' = IF Break = "R15" THEN answering ELSE answering \ taken
     /\ dupG' = (dupG \/ (taken \cap checksG # {}))
     /\ checksG' = checksG \cup taken
     /\ ansOwedG' = ansOwedG \ answered

Init ==
  /\ ev = "Init" /\ actor = "host" /\ wrongG = {} /\ restated = [b \in Blocks |-> 0]
  /\ reportOwedG = FALSE /\ reportEmits = 0 /\ explainFlags = 0 /\ explainNow = FALSE
  /\ heldTurnG = {} /\ heldEverG = {} /\ heldStepG = {} /\ execCmd = <<>> /\ execStep = 0
  /\ editedG = FALSE /\ reviewedAfterG = FALSE /\ cmdAfterG = FALSE
  /\ claimNoEdit = FALSE /\ claimReviewed = FALSE /\ claimCmd = FALSE
  /\ spokeTurnG = FALSE /\ actsTurnG = 0 /\ lastSeen = {} /\ lastOutcome = "ok"
  /\ n = 0 /\ inTurn = FALSE
  /\ spoke = TRUE
  /\ slips = {} /\ tools = FALSE /\ textLong = FALSE /\ pendingReport = FALSE
  /\ previewed = {} /\ editSeq = 0 /\ reviewedAt = -1 /\ cmdSeqs = {} /\ langKnown = FALSE /\ trackedCwd = "a"
  /\ stepC = 0
  /\ pc = [c \in Calls |-> "idle"] /\ snap = [c \in Calls |-> {}] /\ seen = [c \in Calls |-> {}]
  /\ beginStep = [c \in Calls |-> 0]
  /\ cwdG = "a" /\ userSpokeG = FALSE /\ nextBlock = 1 /\ workG = FALSE /\ reportG = FALSE /\ late = "none"
  /\ answering = {} /\ rowLate = FALSE /\ rowStep = 0
  /\ ansOwedG = {} /\ dupG = FALSE /\ answerRowG = FALSE /\ checkNow = FALSE /\ checksG = {}
  /\ stopHeld = FALSE /\ stopHolds = 0 /\ askedG = FALSE /\ stopPassedG = FALSE /\ queued = FALSE
  /\ snapQ = [c \in Calls |-> FALSE]
  /\ askWarrantedG = FALSE /\ stopHoldsG = 0 /\ qOwedG = FALSE /\ qDeliv = 0

UserPrompt(msg) ==
  /\ Step /\ Idle /\ ev' = (IF msg = "builtin" THEN "Builtin" ELSE "UserPrompt") /\ actor' = "user"
  /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ userSpokeG' = TRUE
  /\ langKnown' = (langKnown \/ msg = "plain" \/ Fix)
  /\ LET consume == ~M("prompt-take") /\ (msg = "plain" \/ (Fix /\ msg = "ns") \/ (N /\ msg = "skill")) IN
     /\ restated' = IF consume THEN Restate(slips) ELSE restated
     /\ slips' = IF consume THEN {} ELSE slips
     /\ pendingReport' = IF consume THEN FALSE ELSE pendingReport
     /\ reportEmits' = IF consume /\ pendingReport THEN reportEmits + 1 ELSE reportEmits
     /\ reportOwedG' = IF consume /\ pendingReport THEN FALSE ELSE reportOwedG
     /\ Deliver(consume /\ (slips # {} \/ pendingReport), stepC)
     /\ queued' = IF N /\ consume /\ Break # "R21" THEN FALSE ELSE queued
     /\ qDeliv' = IF N /\ consume /\ queued THEN qDeliv + 1 ELSE qDeliv
     /\ qOwedG' = IF N /\ consume /\ queued THEN FALSE ELSE qOwedG
  /\ UNCHANGED <<stopHeld, stopHolds, askedG, stopPassedG, snapQ, askWarrantedG, stopHoldsG>>
  /\ UNCHANGED <<wrongG, explainFlags, editedG, reviewedAfterG, cmdAfterG, spokeTurnG, actsTurnG,
                 spoke, tools, textLong, previewed, editSeq, reviewedAt, cmdSeqs, trackedCwd,
                 inTurn, stepC, pc, snap, seen, beginStep, cwdG, nextBlock, workG, reportG, late>>

Dropped ==
  /\ UNCHANGED NewVars
  /\ Step /\ Idle /\ ev' = "Dropped" /\ actor' = "user" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ slips' = IF N THEN slips ELSE {}
  /\ pendingReport' = IF N THEN pendingReport ELSE FALSE
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, spoke, tools, textLong, previewed, editSeq, reviewedAt, cmdSeqs, langKnown,
                 trackedCwd, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG, late>>

TurnStart ==
  /\ Step /\ ~inTurn /\ ev' = "TurnStart" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast
  /\ inTurn' = TRUE
  /\ spoke' = IF M("start-reset") THEN spoke ELSE FALSE
  /\ tools' = IF M("start-reset") THEN tools ELSE FALSE
  /\ textLong' = IF M("start-reset") THEN textLong ELSE FALSE
  /\ previewed' = IF Fix /\ ~M("start-reset") THEN {} ELSE previewed
  /\ spokeTurnG' = FALSE /\ actsTurnG' = 0 /\ workG' = FALSE /\ reportG' = FALSE /\ heldTurnG' = {} /\ late' = "none"
  /\ stopHeld' = FALSE /\ stopHolds' = 0 /\ askedG' = FALSE /\ stopPassedG' = FALSE /\ stopHoldsG' = 0
  /\ UNCHANGED <<queued, snapQ, askWarrantedG, qOwedG, qDeliv>>
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, heldEverG, heldStepG, editedG, reviewedAfterG,
                 cmdAfterG, slips, pendingReport, editSeq, reviewedAt, cmdSeqs, langKnown, trackedCwd,
                 stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock>>

MainStep ==
  /\ UNCHANGED NewVars
  /\ Step /\ inTurn /\ ~rowLate /\ ev' = "MainStep" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ stepC' = stepC + 1
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, codeVars, inTurn, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock,
                 workG, reportG, late>>

MainPre(long) ==
  /\ UNCHANGED NewVars
  /\ Step /\ inTurn /\ Idle /\ late = "none" /\ ~rowLate /\ ev' = "MainPre" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ spoke' = IF Fix /\ ~M("stream-deaf") THEN TRUE ELSE spoke
  /\ rowLate' = TRUE /\ rowStep' = stepC
  /\ checkNow' = FALSE /\ answerRowG' = FALSE /\ UNCHANGED <<answering, ansOwedG, dupG, checksG>>
  /\ spokeTurnG' = TRUE
  /\ reportG' = (reportG \/ long)
  /\ textLong' = IF N /\ ~M("stream-deaf") THEN (textLong \/ long) ELSE textLong
  /\ late' = IF long THEN "pre" ELSE "none"
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 actsTurnG, slips, tools, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs, langKnown, trackedCwd,
                 inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG>>

LateAppend ==
  /\ UNCHANGED NewVars
  /\ Step /\ Idle /\ late # "none" /\ ev' = "LateAppend" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ spoke' = TRUE
  /\ textLong' = IF N THEN textLong ELSE TRUE
  /\ late' = "none"
  /\ rowLate' = FALSE /\ UNCHANGED rowStep /\ Reply(rowStep, TRUE)
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, slips, tools, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs, langKnown,
                 trackedCwd, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG>>

RowAppend ==
  /\ UNCHANGED NewVars
  /\ Step /\ rowLate /\ late = "none" /\ ev' = "RowAppend" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ rowLate' = FALSE /\ UNCHANGED rowStep /\ Reply(rowStep, TRUE)
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, codeVars, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock,
                 workG, reportG, late>>

EmptyRow ==
  /\ UNCHANGED NewVars
  /\ Step /\ inTurn /\ ev' = "EmptyRow" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ UNCHANGED <<rowLate, rowStep>> /\ Reply(stepC, FALSE)
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, codeVars, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock,
                 workG, reportG, late>>

MainText(wrong, long) ==
  /\ UNCHANGED NewVars
  /\ Step /\ inTurn /\ late = "none" /\ ~rowLate /\ ev' = "MainText" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ (wrong => (userSpokeG /\ nextBlock \in Blocks))
  /\ UNCHANGED <<rowLate, rowStep>> /\ Reply(stepC, TRUE)
  /\ spoke' = (spoke \/ ~M("text-deaf")) /\ spokeTurnG' = TRUE
  /\ textLong' = (textLong \/ (long /\ ~M("text-deaf"))) /\ reportG' = (reportG \/ long)
  /\ wrongG' = IF wrong THEN wrongG \cup {nextBlock} ELSE wrongG
  /\ nextBlock' = IF wrong THEN nextBlock + 1 ELSE nextBlock
  /\ slips' = IF wrong /\ langKnown THEN (IF Fix THEN slips \cup {nextBlock} ELSE {nextBlock}) ELSE slips
  /\ UNCHANGED <<restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 actsTurnG, tools, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs, langKnown, trackedCwd,
                 inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, workG, late>>

SubText ==
  /\ UNCHANGED NewVars
  /\ Step /\ ev' = "SubText" /\ actor' = "sub" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ IF Break = "R17"
       THEN /\ checkNow' = (answering # {}) /\ answerRowG' = FALSE /\ answering' = {}
            /\ dupG' = (dupG \/ (answering \cap checksG # {})) /\ checksG' = checksG \cup answering
            /\ UNCHANGED <<rowLate, rowStep, ansOwedG>>
       ELSE AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG,
                 cmdAfterG, spokeTurnG, actsTurnG, codeVars, inTurn, stepC, pc, snap, seen, beginStep, cwdG,
                 userSpokeG, nextBlock, workG, reportG, late>>

MainRead ==
  /\ UNCHANGED NewVars
  /\ Step /\ inTurn /\ ev' = "MainRead" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ tools' = IF Fix THEN tools ELSE TRUE
  /\ textLong' = IF Fix THEN textLong ELSE FALSE
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG,
                 cmdAfterG, spokeTurnG, actsTurnG, spoke, slips, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs,
                 langKnown, trackedCwd, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock,
                 workG, reportG, late>>

MainBegin(c) ==
  /\ Step /\ inTurn /\ pc[c] = "idle" /\ ev' = "MainBegin" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ pc' = [pc EXCEPT ![c] = "mid"]
  /\ seen' = [seen EXCEPT ![c] = wrongG]
  /\ snap' = [snap EXCEPT ![c] = slips]
  /\ beginStep' = [beginStep EXCEPT ![c] = stepC]
  /\ slips' = IF Fix /\ ~M("call-take") THEN {} ELSE slips
  /\ snapQ' = [snapQ EXCEPT ![c] = N /\ queued]
  /\ queued' = IF N THEN FALSE ELSE queued
  /\ UNCHANGED <<stopHeld, stopHolds, askedG, stopPassedG, askWarrantedG, stopHoldsG, qOwedG, qDeliv>>
  /\ tools' = IF N THEN tools ELSE TRUE
  /\ textLong' = IF N THEN textLong ELSE FALSE
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG,
                 cmdAfterG, spokeTurnG, actsTurnG, spoke, pendingReport, previewed, editSeq, reviewedAt, cmdSeqs,
                 langKnown, trackedCwd, inTurn, stepC, cwdG, userSpokeG, nextBlock, workG, reportG, late>>

MainEnd(c, kind, outcome) ==
  /\ Step /\ pc[c] = "mid" /\ ev' = "MainAct" /\ actor' = "main" /\ NoClaim
  /\ pc' = [pc EXCEPT ![c] = "idle"] /\ snap' = [snap EXCEPT ![c] = {}]
  /\ actsTurnG' = actsTurnG + 1 /\ lastSeen' = seen[c]
  /\ explainNow' = (~spoke /\ ~M("no-explain"))
  /\ explainFlags' = (IF ~spoke /\ ~M("no-explain") THEN explainFlags + 1 ELSE explainFlags)
  /\ spoke' = TRUE
  /\ LET isDel   == kind \in Cmds
         dir     == IF N THEN cwdG ELSE IF Fix THEN trackedCwd ELSE "a"
         key     == Key("main", kind, dir)
         passes  == IF N /\ Break # "R11"
                      THEN \E s \in 0..(beginStep[c] - 1) : <<key, s>> \in previewed
                      ELSE IF N THEN \E s \in 0..MaxSteps : <<key, s>> \in previewed
                      ELSE key \in previewed
         held    == isDel /\ ~M("no-hold") /\ ~(passes \/ (Break = "R7" /\ previewed # {}))
         rec     == IF N THEN <<key, beginStep[c]>> ELSE key
         target  == <<"main", kind, cwdG>>
         out     == IF held THEN "deny" ELSE outcome
         ran     == out # "deny"
         ranWork == ran /\ kind # "ro"
         taken   == snap[c] IN
     /\ lastOutcome' = out
     /\ Deliver((taken # {} \/ (~spoke /\ ~M("no-explain"))) /\ (IF Fix THEN out # "error" ELSE out = "ok"), stepC)
     /\ restated' = IF Fix THEN (IF out # "error" THEN Restate(taken) ELSE restated)
                           ELSE (IF out = "ok" THEN Restate(taken) ELSE restated)
     /\ slips' = IF Fix THEN (IF out = "error" THEN slips \cup taken ELSE slips) ELSE {}
     /\ queued' = IF out = "error" THEN (queued \/ snapQ[c]) ELSE queued
     /\ qDeliv' = IF out # "error" /\ snapQ[c] THEN qDeliv + 1 ELSE qDeliv
     /\ qOwedG' = IF out # "error" /\ snapQ[c] THEN FALSE ELSE qOwedG
     /\ snapQ' = [snapQ EXCEPT ![c] = FALSE]
     /\ UNCHANGED <<stopHeld, stopHolds, askedG, stopPassedG, askWarrantedG, stopHoldsG>>
     /\ previewed' = IF held THEN previewed \cup {rec} ELSE previewed
     /\ heldTurnG' = IF held THEN heldTurnG \cup {target} ELSE heldTurnG
     /\ heldEverG' = IF held THEN heldEverG \cup {target} ELSE heldEverG
     /\ heldStepG' = IF held THEN heldStepG \cup {<<target, beginStep[c]>>} ELSE heldStepG
     /\ execCmd' = IF isDel /\ ran THEN target ELSE <<>>
     /\ execStep' = beginStep[c]
     /\ cwdG' = IF kind = "cd" /\ ran THEN Other(cwdG) ELSE cwdG
     /\ trackedCwd' = IF V2 /\ out = "ok" /\ kind \in {"cd", "subcd"} THEN Other(trackedCwd) ELSE trackedCwd
     /\ tools' = IF N THEN (tools \/ ranWork) ELSE tools
     /\ textLong' = IF N /\ ranWork /\ ~M("work-keeps-report") THEN FALSE ELSE textLong
     /\ workG' = (workG \/ ranWork)
     /\ reportG' = IF ranWork THEN FALSE ELSE reportG
     /\ late' = IF late = "pre" THEN "armed" ELSE late
     /\ editSeq' = IF ran /\ ~M("no-edit-count") /\ (kind = "edit" \/ (Fix /\ kind = "bashwrite")) THEN editSeq + 1 ELSE editSeq
     /\ editedG' = (editedG \/ (ran /\ kind \in {"edit", "bashwrite"}))
     /\ reviewedAfterG' = IF ran /\ kind \in {"edit", "bashwrite"} THEN FALSE ELSE reviewedAfterG
     /\ cmdSeqs' = IF ran /\ kind # "edit" /\ ~(Fix /\ kind = "bashwrite") THEN cmdSeqs \cup {editSeq} ELSE cmdSeqs
     /\ cmdAfterG' = IF ran /\ kind \in {"edit", "bashwrite"} THEN FALSE ELSE (cmdAfterG \/ ran)
  /\ UNCHANGED <<wrongG, reportOwedG, reportEmits, spokeTurnG, pendingReport, reviewedAt, langKnown,
                 inTurn, stepC, seen, beginStep, userSpokeG, nextBlock>>

SubAct(kind) ==
  /\ UNCHANGED NewVars
  /\ Step /\ kind \notin {"cd", "subcd"} /\ ev' = "SubAct" /\ actor' = "sub" /\ NoClaim /\ explainNow' = FALSE /\ NoLast
  /\ slips' = IF Fix THEN slips ELSE {}
  /\ explainFlags' = IF Break = "R3" THEN explainFlags + 1 ELSE explainFlags
  /\ LET isDel  == kind \in Cmds
         key    == Key("sub", kind, "a")
         target == <<"sub", kind, "a">>
         held   == isDel /\ ~(key \in previewed)
         ran    == ~held IN
     /\ AnsQuiet
     /\ previewed' = IF held THEN previewed \cup {key} ELSE previewed
     /\ heldTurnG' = IF held THEN heldTurnG \cup {target} ELSE heldTurnG
     /\ heldEverG' = IF held THEN heldEverG \cup {target} ELSE heldEverG
     /\ execCmd' = IF isDel /\ ran THEN target ELSE <<>>
     /\ editSeq' = IF ran /\ (kind = "edit" \/ (Fix /\ kind = "bashwrite")) THEN editSeq + 1 ELSE editSeq
     /\ editedG' = (editedG \/ (ran /\ kind \in {"edit", "bashwrite"}))
     /\ reviewedAfterG' = IF ran /\ kind \in {"edit", "bashwrite"} THEN FALSE ELSE reviewedAfterG
     /\ cmdSeqs' = IF ran /\ kind # "edit" /\ ~(Fix /\ kind = "bashwrite") THEN cmdSeqs \cup {editSeq} ELSE cmdSeqs
     /\ cmdAfterG' = IF ran /\ kind \in {"edit", "bashwrite"} THEN FALSE ELSE (cmdAfterG \/ ran)
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, spokeTurnG, actsTurnG, spoke, tools, textLong, pendingReport,
                 reviewedAt, langKnown, trackedCwd, heldStepG, execStep, inTurn, stepC, pc, snap, seen, beginStep, cwdG,
                 userSpokeG, nextBlock, workG, reportG, late>>

TurnComplete(answered) ==
  /\ Step /\ inTurn /\ Idle /\ late = "none" /\ ~rowLate /\ ev' = "TurnComplete" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ (N => ~answered)
  /\ UNCHANGED NewVars
  /\ inTurn' = FALSE
  /\ ansOwedG' = {x \in ansOwedG : x >= stepC}
  /\ answering' = IF Ans = "naive" \/ Break = "queued" THEN {} ELSE {x \in answering : x >= stepC}
  /\ checkNow' = FALSE /\ answerRowG' = FALSE
  /\ UNCHANGED <<rowLate, rowStep, dupG, checksG>>
  /\ pendingReport' = IF N THEN pendingReport
                      ELSE IF Break = "R5" THEN TRUE
                      ELSE IF M("no-owe") \/ (N /\ ~answered) THEN pendingReport
                      ELSE IF Fix /\ textLong THEN FALSE
                      ELSE pendingReport \/ (tools /\ ~textLong)
  /\ reportOwedG' = IF ~answered THEN reportOwedG ELSE IF reportG \/ askedG THEN FALSE ELSE (reportOwedG \/ workG)
  /\ UNCHANGED <<wrongG, restated, reportEmits, explainFlags, editedG, reviewedAfterG, cmdAfterG,
                 spokeTurnG, actsTurnG, spoke, slips, tools, textLong, previewed, editSeq, reviewedAt, cmdSeqs,
                 langKnown, trackedCwd, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG, late>>

Review(answered) ==
  /\ UNCHANGED NewVars
  /\ Step /\ ev' = "Review" /\ actor' = "main" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ reviewedAt' = IF (N /\ ~answered) \/ M("review-ignored") THEN reviewedAt ELSE editSeq
  /\ reviewedAfterG' = (reviewedAfterG \/ answered)
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, cmdAfterG,
                 spokeTurnG, actsTurnG, spoke, slips, tools, textLong, pendingReport, previewed, editSeq, cmdSeqs,
                 langKnown, trackedCwd, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock,
                 workG, reportG, late>>

Ship ==
  /\ UNCHANGED NewVars
  /\ Step /\ ev' = "Ship" /\ actor' = "main" /\ NoOut /\ NoLast /\ NoHold
  /\ claimNoEdit' = (editSeq = 0)
  /\ claimReviewed' = (editSeq > 0 /\ (reviewedAt >= editSeq \/ (Break = "R8" /\ reviewedAt >= 0)))
  /\ claimCmd' = (editSeq > 0 /\ editSeq \in cmdSeqs)
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG,
                 cmdAfterG, spokeTurnG, actsTurnG, codeVars, inTurn, stepC, pc, snap, seen, beginStep, cwdG,
                 userSpokeG, nextBlock, workG, reportG, late>>

Reload ==
  /\ UNCHANGED NewVars
  /\ Step /\ Idle /\ ev' = "Reload" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ IF Fix /\ ~M("reload-forgets")
       THEN UNCHANGED codeVars
       ELSE /\ spoke' = TRUE /\ slips' = {} /\ tools' = FALSE /\ textLong' = FALSE /\ pendingReport' = FALSE
            /\ previewed' = {} /\ editSeq' = 0 /\ reviewedAt' = -1 /\ cmdSeqs' = {} /\ langKnown' = FALSE
            /\ trackedCwd' = "a"
  /\ AnsQuiet
  /\ UNCHANGED <<wrongG, restated, reportOwedG, reportEmits, explainFlags, editedG, reviewedAfterG,
                 cmdAfterG, spokeTurnG, actsTurnG, inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG,
                 nextBlock, workG, reportG, late>>

Clear ==
  /\ Step /\ Idle /\ ~inTurn /\ ev' = "Clear" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast
  /\ wrongG' = {} /\ reportOwedG' = FALSE /\ editedG' = FALSE /\ reviewedAfterG' = FALSE /\ cmdAfterG' = FALSE
  /\ heldTurnG' = {}
  /\ answering' = {} /\ ansOwedG' = {} /\ checkNow' = FALSE /\ answerRowG' = FALSE
  /\ UNCHANGED <<rowLate, rowStep, dupG, checksG>>
  /\ queued' = IF N /\ ~M("clear-keeps") THEN FALSE ELSE queued
  /\ qOwedG' = FALSE
  /\ UNCHANGED <<stopHeld, stopHolds, askedG, stopPassedG, snapQ, askWarrantedG, stopHoldsG, qDeliv>>
  /\ IF N /\ ~M("clear-keeps")
       THEN /\ spoke' = TRUE /\ slips' = {} /\ tools' = FALSE /\ textLong' = FALSE /\ pendingReport' = FALSE
            /\ previewed' = {} /\ editSeq' = 0 /\ reviewedAt' = -1 /\ cmdSeqs' = {}
            /\ UNCHANGED <<langKnown, trackedCwd>>
       ELSE UNCHANGED codeVars
  /\ UNCHANGED <<restated, reportEmits, explainFlags, heldEverG, heldStepG, spokeTurnG, actsTurnG,
                 inTurn, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG, late>>

Stop(err, line) ==
  /\ N /\ Step /\ inTurn /\ Idle /\ late = "none" /\ ~rowLate
  /\ ev' = "Stop" /\ actor' = "host" /\ NoOut /\ NoClaim /\ NoLast /\ NoHold
  /\ LET report  == (tools /\ ~textLong /\ ~M("no-owe")) \/ Break = "R5"
         errHold == err /\ (stopHolds < 3 \/ Break = "R19")
         fresh   == report /\ ~stopHeld
         hold    == errHold \/ fresh
         asks    == hold /\ report /\ (~stopHeld \/ Break = "R5")
         left    == ~hold /\ (err \/ line) IN
     /\ askWarrantedG' = (workG /\ ~reportG /\ ~askedG)
     /\ reportEmits' = IF asks THEN reportEmits + 1 ELSE reportEmits
     /\ askedG' = (askedG \/ asks)
     /\ stopHolds' = IF errHold THEN stopHolds + 1 ELSE stopHolds
     /\ stopHoldsG' = IF hold THEN stopHoldsG + 1 ELSE stopHoldsG
     /\ stopHeld' = (stopHeld \/ fresh)
     /\ stopPassedG' = ~hold
     /\ queued' = (queued \/ left)
     /\ qOwedG' = (qOwedG \/ left)
     /\ qDeliv' = IF left /\ ~queued THEN 0 ELSE qDeliv
     /\ IF hold
          THEN /\ Deliver(asks, stepC) /\ UNCHANGED <<inTurn, reportOwedG>>
          ELSE /\ inTurn' = FALSE
               /\ ansOwedG' = {x \in ansOwedG : x >= stepC}
               /\ answering' = IF Ans = "naive" \/ Break = "queued" THEN {} ELSE {x \in answering : x >= stepC}
               /\ checkNow' = FALSE /\ answerRowG' = FALSE
               /\ UNCHANGED <<rowLate, rowStep, dupG, checksG>>
               /\ reportOwedG' = IF reportG \/ askedG THEN FALSE ELSE (reportOwedG \/ workG)
  /\ UNCHANGED <<snapQ, wrongG, restated, explainFlags, editedG, reviewedAfterG, cmdAfterG, spokeTurnG,
                 actsTurnG, codeVars, stepC, pc, snap, seen, beginStep, cwdG, userSpokeG, nextBlock, workG, reportG, late>>

Next ==
  \/ \E m \in MsgKinds : UserPrompt(m)
  \/ Dropped
  \/ TurnStart
  \/ MainStep
  \/ \E l \in BOOLEAN : MainPre(l)
  \/ LateAppend
  \/ RowAppend
  \/ EmptyRow
  \/ \E w \in BOOLEAN, l \in BOOLEAN : MainText(w, l)
  \/ SubText
  \/ MainRead
  \/ \E c \in Calls : MainBegin(c)
  \/ \E c \in Calls, k \in ActKinds, o \in Outcomes : MainEnd(c, k, o)
  \/ \E k \in ActKinds : SubAct(k)
  \/ \E a \in BOOLEAN : TurnComplete(a)
  \/ \E e \in BOOLEAN, l \in BOOLEAN : Stop(e, l)
  \/ \E a \in BOOLEAN : Review(a)
  \/ Ship
  \/ Reload
  \/ Clear

Spec == Init /\ [][Next]_vars
====
