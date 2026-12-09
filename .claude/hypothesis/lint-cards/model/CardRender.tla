---- MODULE CardRender ----
EXTENDS CardRules, Integers

CONSTANTS Variant, KeepFirst, Cap, MaxSteps

Outcomes == {"held", "card", "plain"}

VARIABLES
  n,
  outcome,
  owed,
  seq,
  nextSeq

vars == <<judgeVars, n, outcome, owed, seq, nextSeq>>

Step == n < MaxSteps /\ n' = n + 1

OpenOf(m, r, k, base) ==
  IF Variant = "unfold" /\ \E d \in Calls : m[d] = "group" /\ ~r[d] /\ k[d]
    THEN TRUE ELSE base

DrawOf(m, op, r, k, h) ==
  IF r \/ m = "none" \/ (m = "group" /\ ~op) THEN <<0, FALSE>>
  ELSE IF Variant = "old"
    THEN (IF m = "solo" THEN <<IF k THEN 1 ELSE 0, h /\ ~k>> ELSE <<0, h>>)
  ELSE IF Variant = "noempty" /\ m = "solo" THEN <<IF k THEN 1 ELSE 0, h>>
  ELSE IF Variant = "double" /\ m = "solo" THEN <<IF k THEN 2 ELSE 0, h /\ ~k>>
  ELSE <<IF k THEN 1 ELSE 0, h /\ ~k>>

Redraw(S, m, op, r, k, h) ==
  /\ cardDrawn' = [c \in Calls |-> IF c \in S THEN DrawOf(m[c], op, r[c], k[c], h[c])[1] ELSE cardDrawn[c]]
  /\ errDrawn' = [c \in Calls |-> IF c \in S THEN DrawOf(m[c], op, r[c], k[c], h[c])[2] ELSE errDrawn[c]]

Oldest(k, s) == CHOOSE d \in {x \in Calls : k[x]} : \A e \in {x \in Calls : k[x]} : s[d] <= s[e]

KeepOne(k, s, c) ==
  LET k1 == [k EXCEPT ![c] = TRUE]
  IN IF Cardinality({d \in Calls : k1[d]}) > Cap THEN [k1 EXCEPT ![Oldest(k1, s)] = FALSE] ELSE k1

Init ==
  /\ mode = [c \in Calls |-> "none"] /\ running = [c \in Calls |-> FALSE] /\ held = [c \in Calls |-> FALSE]
  /\ kept = [c \in Calls |-> FALSE] /\ cardDrawn = [c \in Calls |-> 0] /\ errDrawn = [c \in Calls |-> FALSE]
  /\ user = "none" /\ n = 0 /\ outcome = [c \in Calls |-> "plain"] /\ owed = [c \in Calls |-> FALSE]
  /\ seq = [c \in Calls |-> 0] /\ nextSeq = 1
  /\ openBase \in BOOLEAN /\ open = openBase

Start(c, o) ==
  /\ Step /\ mode[c] = "none"
  /\ LET others == {d \in Calls : mode[d] # "none"}
         m1 == IF others = {} THEN [mode EXCEPT ![c] = "solo"]
               ELSE [d \in Calls |-> IF d = c \/ d \in others THEN "group" ELSE mode[d]]
         r1 == [running EXCEPT ![c] = TRUE]
         h1 == [held EXCEPT ![c] = (o = "held")]
         op == OpenOf(m1, r1, kept, openBase)
     IN /\ mode' = m1 /\ running' = r1 /\ held' = h1 /\ open' = op
        /\ Redraw({d \in Calls : m1[d] # "none"}, m1, op, r1, kept, h1)
  /\ outcome' = [outcome EXCEPT ![c] = o]
  /\ UNCHANGED <<kept, user, owed, seq, nextSeq, openBase>>

Finish(c) ==
  /\ Step /\ running[c]
  /\ LET r1 == [running EXCEPT ![c] = FALSE]
         carded == outcome[c] # "plain"
         keeps == carded /\ KeepFirst
         s1 == IF keeps THEN [seq EXCEPT ![c] = nextSeq] ELSE seq
         k1 == IF keeps THEN KeepOne(kept, s1, c) ELSE kept
         op == OpenOf(mode, r1, k1, openBase)
     IN /\ running' = r1 /\ kept' = k1 /\ open' = op /\ seq' = s1
        /\ nextSeq' = IF keeps THEN nextSeq + 1 ELSE nextSeq
        /\ owed' = [owed EXCEPT ![c] = carded /\ ~KeepFirst]
        /\ Redraw({d \in Calls : mode[d] = "group" \/ d = c}, mode, op, r1, k1, held)
  /\ UNCHANGED <<mode, held, user, outcome, openBase>>

KeepLate(c) ==
  /\ Step /\ owed[c] /\ mode[c] # "none"
  /\ LET s1 == [seq EXCEPT ![c] = nextSeq]
     IN kept' = KeepOne(kept, s1, c) /\ seq' = s1 /\ nextSeq' = nextSeq + 1
  /\ owed' = [owed EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<mode, running, held, open, cardDrawn, errDrawn, user, outcome, openBase>>

Crowd ==
  /\ Step /\ \E d \in Calls : kept[d]
  /\ kept' = [kept EXCEPT ![Oldest(kept, seq)] = FALSE]
  /\ UNCHANGED <<mode, running, held, open, cardDrawn, errDrawn, user, outcome, owed, seq, nextSeq, openBase>>

Toggle(want) ==
  /\ Step /\ \E d \in Calls : mode[d] = "group"
  /\ LET op == OpenOf(mode, running, kept, want) IN
     /\ openBase' = want /\ open' = op /\ user' = IF want THEN "open" ELSE "close"
     /\ Redraw({d \in Calls : mode[d] = "group"}, mode, op, running, kept, held)
  /\ UNCHANGED <<mode, running, held, kept, outcome, owed, seq, nextSeq>>

Scroll(c) ==
  /\ Step /\ mode[c] # "none"
  /\ Redraw({c}, mode, open, running, kept, held)
  /\ UNCHANGED <<mode, running, held, kept, open, user, outcome, owed, seq, nextSeq, openBase>>

Reload ==
  /\ Step
  /\ UNCHANGED <<judgeVars, outcome, owed, seq, nextSeq>>

Clear ==
  /\ Step /\ \A c \in Calls : ~running[c]
  /\ mode' = [c \in Calls |-> "none"] /\ kept' = [c \in Calls |-> FALSE] /\ held' = [c \in Calls |-> FALSE]
  /\ cardDrawn' = [c \in Calls |-> 0] /\ errDrawn' = [c \in Calls |-> FALSE] /\ owed' = [c \in Calls |-> FALSE]
  /\ user' = "none" /\ open' = openBase
  /\ UNCHANGED <<running, outcome, seq, nextSeq, openBase>>

Next ==
  \/ \E c \in Calls, o \in Outcomes : Start(c, o)
  \/ \E c \in Calls : Finish(c) \/ KeepLate(c) \/ Scroll(c)
  \/ \E w \in BOOLEAN : Toggle(w)
  \/ Crowd
  \/ Reload
  \/ Clear

Spec == Init /\ [][Next]_vars
====
