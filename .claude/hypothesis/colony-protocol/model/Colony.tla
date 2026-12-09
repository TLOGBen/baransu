------------------------------- MODULE Colony -------------------------------
EXTENDS ColonyRules

V(x) == Variant = x

nestVars == <<status, gen, spent, queenUp>>
claimVars == <<claim, author, unsure, verdict, reviewer, decided, prec>>

Init ==
    /\ status = "alive"
    /\ gen = 1
    /\ spent = 0
    /\ queenUp = TRUE
    /\ rec = [u \in Units |-> "egg"]
    /\ proc = [u \in Units |-> "gone"]
    /\ ugen = [u \in Units |-> 0]
    /\ holds = [u \in Units |-> {}]
    /\ cell = [c \in Cells |-> "open"]
    /\ claim = [c \in Cells |-> "none"]
    /\ author = [c \in Cells |-> None]
    /\ unsure = [c \in Cells |-> FALSE]
    /\ verdict = [c \in Cells |-> "none"]
    /\ reviewer = [c \in Cells |-> None]
    /\ decided = [c \in Cells |-> FALSE]
    /\ prec = {}
    /\ changed = {}
    /\ actor = None

Fenced(u) ==
    /\ proc[u] = "running"
    /\ V("noFence") \/ (rec[u] = "alive" /\ status = "alive")

Free(u) == V("twoThings") \/ holds[u] = {}

RelCell(H) == [c \in Cells |->
    IF CellT(c) \in H /\ cell[c] = "held" THEN "open" ELSE cell[c]]

RelClaim(H) == [c \in Cells |->
    IF ClaimT(c) \in H
    THEN CASE claim[c] = "review" -> "proposed"
           [] claim[c] = "decision" -> "disputed"
           [] OTHER -> claim[c]
    ELSE claim[c]]

RelReviewer(H) == [c \in Cells |->
    IF ClaimT(c) \in H /\ claim[c] = "review" THEN None ELSE reviewer[c]]

TakeCell(u, c) ==
    /\ Fenced(u)
    /\ Caste[u] = "forager"
    /\ Free(u)
    /\ IF V("noClaimCheck") THEN cell[c] \in {"open", "held"} ELSE cell[c] = "open"
    /\ cell' = [cell EXCEPT ![c] = "held"]
    /\ holds' = [holds EXCEPT ![u] = @ \cup {CellT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, claimVars, changed>>

File(u, c, s) ==
    /\ Fenced(u)
    /\ CellT(c) \in holds[u]
    /\ claim[c] = "none"
    /\ claim' = [claim EXCEPT ![c] = "proposed"]
    /\ author' = [author EXCEPT ![c] = Harness[u]]
    /\ unsure' = [unsure EXCEPT ![c] = s]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, holds, cell, verdict, reviewer,
                   decided, prec, changed>>

Conclude(u, c) ==
    /\ ~V("noConclude")
    /\ Fenced(u)
    /\ CellT(c) \in holds[u]
    /\ cell' = [cell EXCEPT ![c] = "concluded"]
    /\ holds' = [holds EXCEPT ![u] = @ \ {CellT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, claimVars, changed>>

TakeClaim(u, c) ==
    /\ Fenced(u)
    /\ Caste[u] = "guard"
    /\ Free(u)
    /\ IF V("noClaimCheck") THEN claim[c] \in {"proposed", "review"}
                            ELSE claim[c] = "proposed"
    /\ V("sameHarness") \/ Harness[u] # author[c]
    /\ claim' = [claim EXCEPT ![c] = "review"]
    /\ reviewer' = [reviewer EXCEPT ![c] = Harness[u]]
    /\ holds' = [holds EXCEPT ![u] = @ \cup {ClaimT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, cell, author, unsure, verdict,
                   decided, prec, changed>>

Verdict(u, c, a) ==
    /\ Fenced(u)
    /\ ClaimT(c) \in holds[u]
    /\ claim[c] = "review"
    /\ verdict' = [verdict EXCEPT ![c] = IF a THEN "agree" ELSE "disagree"]
    /\ claim' = [claim EXCEPT ![c] =
          IF V("disagreeConfirms") \/ (a /\ (~unsure[c] \/ V("unsureConfirms")))
          THEN "confirmed" ELSE "disputed"]
    /\ prec' = IF V("guardWritesPrec") THEN prec \cup {c} ELSE prec
    /\ holds' = [holds EXCEPT ![u] = @ \ {ClaimT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, cell, author, unsure, reviewer,
                   decided, changed>>

TakeDispute(u, c) ==
    /\ Fenced(u)
    /\ Caste[u] = "decider"
    /\ Free(u)
    /\ IF V("noClaimCheck") THEN claim[c] \in {"disputed", "decision"}
                            ELSE claim[c] = "disputed"
    /\ claim' = [claim EXCEPT ![c] = "decision"]
    /\ holds' = [holds EXCEPT ![u] = @ \cup {ClaimT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, cell, author, unsure, verdict,
                   reviewer, decided, prec, changed>>

Decide(u, c, v) ==
    /\ Fenced(u)
    /\ ClaimT(c) \in holds[u]
    /\ claim[c] = "decision"
    /\ claim' = [claim EXCEPT ![c] = v]
    /\ decided' = [decided EXCEPT ![c] = TRUE]
    /\ prec' = prec \cup {c}
    /\ holds' = [holds EXCEPT ![u] = @ \ {ClaimT(c)}]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, rec, proc, ugen, cell, author, unsure, verdict,
                   reviewer, changed>>

Calm == Variant \in {"calm", "calmIdleHatch", "calmLoose"}

Need(u) ==
    CASE Caste[u] = "forager" -> \E c \in Cells : cell[c] = "open"
      [] Caste[u] = "guard" ->
            \E c \in Cells : claim[c] = "proposed" /\ Harness[u] # author[c]
      [] Caste[u] = "decider" -> \E c \in Cells : claim[c] = "disputed"

LastWords(u) ==
    /\ Fenced(u)
    /\ rec[u] = "alive"
    /\ Calm => (holds[u] = {} /\ (V("calmLoose") \/ ~Need(u)))
    /\ rec' = [rec EXCEPT ![u] = "dead"]
    /\ cell' = RelCell(holds[u])
    /\ claim' = RelClaim(holds[u])
    /\ reviewer' = RelReviewer(holds[u])
    /\ holds' = [holds EXCEPT ![u] = {}]
    /\ ugen' = [ugen EXCEPT ![u] = 0]
    /\ actor' = u
    /\ UNCHANGED <<nestVars, proc, author, unsure, verdict, decided,
                   prec, changed>>

Affordable(u) == spent + Cost[Caste[u]] <= Eggs

Born(u) ==
    /\ rec[u] # "alive"
    /\ proc[u] = "gone"
    /\ rec' = [rec EXCEPT ![u] = "alive"]
    /\ proc' = [proc EXCEPT ![u] = "running"]
    /\ ugen' = [ugen EXCEPT ![u] = gen]
    /\ spent' = spent + Cost[Caste[u]]
    /\ actor' = "queen"

Hatch(u, c) ==
    /\ queenUp
    /\ status = "alive"
    /\ V("noBudget") \/ Affordable(u)
    /\ CASE Caste[u] = "forager" -> cell[c] = "open"
         [] Caste[u] = "guard" ->
              claim[c] = "proposed" /\ (V("sameHarness") \/ Harness[u] # author[c])
         [] Caste[u] = "decider" -> claim[c] = "disputed"
    /\ Born(u)
    /\ IF V("calmIdleHatch")
       THEN UNCHANGED <<holds, cell, claim, reviewer>>
       ELSE /\ holds' = [holds EXCEPT ![u] =
                   IF Caste[u] = "forager" THEN {CellT(c)} ELSE {ClaimT(c)}]
            /\ cell' = IF Caste[u] = "forager"
                       THEN [cell EXCEPT ![c] = "held"] ELSE cell
            /\ claim' = CASE Caste[u] = "forager" -> claim
                          [] Caste[u] = "guard" -> [claim EXCEPT ![c] = "review"]
                          [] Caste[u] = "decider" -> [claim EXCEPT ![c] = "decision"]
            /\ reviewer' = IF Caste[u] = "guard"
                           THEN [reviewer EXCEPT ![c] = Harness[u]] ELSE reviewer
    /\ UNCHANGED <<status, gen, queenUp, author, unsure, verdict, decided,
                   prec, changed>>

HatchIdle(u) ==
    /\ V("hatchAfterAchieve")
    /\ queenUp
    /\ status = "achieved"
    /\ Affordable(u)
    /\ Born(u)
    /\ UNCHANGED <<status, gen, queenUp, holds, cell, claimVars, changed>>

Reap(u) ==
    /\ queenUp
    /\ status = "alive"
    /\ ~V("noReap")
    /\ ~Calm
    /\ rec[u] = "alive"
    /\ rec' = [rec EXCEPT ![u] = "dead"]
    /\ ugen' = [ugen EXCEPT ![u] = 0]
    /\ IF V("noRelease")
       THEN UNCHANGED <<cell, claim, reviewer, holds>>
       ELSE /\ cell' = RelCell(holds[u])
            /\ claim' = RelClaim(holds[u])
            /\ reviewer' = RelReviewer(holds[u])
            /\ holds' = [holds EXCEPT ![u] = {}]
    /\ actor' = "queen"
    /\ UNCHANGED <<nestVars, proc, author, unsure, verdict, decided,
                   prec, changed>>

Vanish(u) ==
    /\ proc[u] = "running"
    /\ Calm => rec[u] = "dead"
    /\ proc' = [proc EXCEPT ![u] = "gone"]
    /\ actor' = None
    /\ UNCHANGED <<nestVars, rec, ugen, holds, cell, claimVars, changed>>

AllDone == \A c \in Cells : cell[c] = "concluded" /\ claim[c] \in Settled

QueueEmpty == \A c \in Cells :
    cell[c] # "open" /\ claim[c] \notin {"proposed", "disputed"}

Achieve ==
    /\ queenUp
    /\ status = "alive"
    /\ IF V("achieveEarly") THEN QueueEmpty ELSE AllDone
    /\ V("noRecheck") \/ changed = {}
    /\ status' = "achieved"
    /\ rec' = [u \in Units |-> IF rec[u] = "alive" THEN "dead" ELSE rec[u]]
    /\ ugen' = [u \in Units |-> 0]
    /\ actor' = "queen"
    /\ UNCHANGED <<gen, spent, queenUp, proc, holds, cell, claimVars,
                   changed>>

Recheck ==
    /\ queenUp
    /\ status = "alive"
    /\ AllDone
    /\ changed # {}
    /\ cell' = [c \in Cells |-> IF c \in changed THEN "open" ELSE cell[c]]
    /\ claim' = [c \in Cells |-> IF c \in changed THEN "none" ELSE claim[c]]
    /\ author' = [c \in Cells |-> IF c \in changed THEN None ELSE author[c]]
    /\ unsure' = [c \in Cells |-> IF c \in changed THEN FALSE ELSE unsure[c]]
    /\ verdict' = [c \in Cells |-> IF c \in changed THEN "none" ELSE verdict[c]]
    /\ reviewer' = [c \in Cells |-> IF c \in changed THEN None ELSE reviewer[c]]
    /\ decided' = [c \in Cells |-> IF c \in changed THEN FALSE ELSE decided[c]]
    /\ changed' = {}
    /\ actor' = "queen"
    /\ UNCHANGED <<nestVars, rec, proc, ugen, holds, prec>>

Die ==
    /\ queenUp
    /\ status = "alive"
    /\ ~AllDone
    /\ \A u \in Units : rec[u] # "alive"
    /\ ~\E u \in Units : Need(u) /\ Affordable(u)
    /\ status' = "dead"
    /\ actor' = "queen"
    /\ UNCHANGED <<gen, spent, queenUp, rec, proc, ugen, holds, cell,
                   claimVars, changed>>

QueenCrash ==
    /\ ~Calm
    /\ queenUp
    /\ status = "alive"
    /\ gen < MaxGen
    /\ queenUp' = FALSE
    /\ actor' = None
    /\ UNCHANGED <<status, gen, spent, rec, proc, ugen, holds, cell,
                   claimVars, changed>>

Takeover ==
    /\ ~Calm
    /\ status # "achieved"
    /\ gen < MaxGen
    /\ LET H == IF V("keepOldUnits") THEN {} ELSE UNION {holds[u] : u \in Units}
           wipe == IF V("wipeOnTakeover") THEN Cells ELSE changed
           c1 == RelCell(H)
           k1 == RelClaim(H)
           r1 == RelReviewer(H)
       IN /\ cell' = [c \in Cells |->
                 IF c \in wipe /\ c1[c] = "concluded" THEN "open" ELSE c1[c]]
          /\ claim' = [c \in Cells |-> IF c \in wipe THEN "none" ELSE k1[c]]
          /\ author' = [c \in Cells |-> IF c \in wipe THEN None ELSE author[c]]
          /\ unsure' = [c \in Cells |-> IF c \in wipe THEN FALSE ELSE unsure[c]]
          /\ verdict' = [c \in Cells |-> IF c \in wipe THEN "none" ELSE verdict[c]]
          /\ reviewer' = [c \in Cells |-> IF c \in wipe THEN None ELSE r1[c]]
          /\ decided' = [c \in Cells |-> IF c \in wipe THEN FALSE ELSE decided[c]]
    /\ IF V("keepOldUnits")
       THEN UNCHANGED <<rec, holds, ugen>>
       ELSE /\ rec' = [u \in Units |-> IF rec[u] = "alive" THEN "dead" ELSE rec[u]]
            /\ holds' = [u \in Units |-> {}]
            /\ ugen' = [u \in Units |-> 0]
    /\ gen' = gen + 1
    /\ spent' = 0
    /\ status' = "alive"
    /\ queenUp' = TRUE
    /\ changed' = {}
    /\ actor' = "queen"
    /\ UNCHANGED <<proc, prec>>

FileChange(c) ==
    /\ ~Calm
    /\ status # "achieved"
    /\ c \notin changed
    /\ cell[c] = "concluded" \/ claim[c] # "none"
    /\ changed' = changed \cup {c}
    /\ actor' = None
    /\ UNCHANGED <<nestVars, rec, proc, ugen, holds, cell, claimVars>>

UnitStep(u) ==
    \/ \E c \in Cells :
        \/ TakeCell(u, c)
        \/ File(u, c, TRUE)
        \/ File(u, c, FALSE)
        \/ Conclude(u, c)
        \/ TakeClaim(u, c)
        \/ Verdict(u, c, TRUE)
        \/ Verdict(u, c, FALSE)
        \/ TakeDispute(u, c)
        \/ Decide(u, c, "confirmed")
        \/ Decide(u, c, "rejected")
    \/ LastWords(u)

Done ==
    /\ status = "achieved" \/ (status = "dead" /\ (gen = MaxGen \/ Calm))
    /\ UNCHANGED vars

Next ==
    \/ Done
    \/ \E u \in Units : UnitStep(u) \/ HatchIdle(u) \/ Reap(u) \/ Vanish(u)
    \/ \E u \in Units, c \in Cells : Hatch(u, c)
    \/ Achieve
    \/ Recheck
    \/ Die
    \/ QueenCrash
    \/ Takeover
    \/ \E c \in Cells : FileChange(c)

Fair ==
    /\ \A u \in Units : WF_vars(Reap(u))
    /\ \A u \in Units : WF_vars(Vanish(u) /\ rec[u] = "dead")
    /\ WF_vars(\E u \in Units, c \in Cells : Hatch(u, c))
    /\ WF_vars(Achieve)
    /\ WF_vars(Recheck)
    /\ WF_vars(Die)
    /\ WF_vars(Takeover /\ ~queenUp)

CalmFair ==
    /\ \A u \in Units : WF_vars(UnitStep(u))
    /\ \A u \in Units : WF_vars(Vanish(u) /\ rec[u] = "dead")
    /\ WF_vars(\E u \in Units, c \in Cells : Hatch(u, c))
    /\ WF_vars(Achieve)
    /\ WF_vars(Die)

Spec == Init /\ [][Next]_vars
LiveSpec == Spec /\ Fair
CalmSpec == Spec /\ CalmFair
=============================================================================
