---------------------------- MODULE ColonyRules ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Cells, Units, Caste, Harness, Cost, Eggs, MaxGen, None, Variant

VARIABLES status, gen, spent, queenUp,
          rec, proc, ugen, holds,
          cell, claim, author, unsure, verdict, reviewer, decided, prec,
          changed, actor

vars == <<status, gen, spent, queenUp, rec, proc, ugen, holds,
          cell, claim, author, unsure, verdict, reviewer, decided, prec,
          changed, actor>>

CellT(c) == <<"cell", c>>
ClaimT(c) == <<"claim", c>>
Things == {CellT(c) : c \in Cells} \cup {ClaimT(c) : c \in Cells}
Harnesses == {Harness[u] : u \in Units}
Settled == {"none", "confirmed", "rejected"}

TypeOK ==
    /\ status \in {"alive", "achieved", "dead"}
    /\ gen \in 1..MaxGen
    /\ spent \in Nat
    /\ queenUp \in BOOLEAN
    /\ rec \in [Units -> {"egg", "alive", "dead"}]
    /\ proc \in [Units -> {"gone", "running"}]
    /\ ugen \in [Units -> 0..MaxGen]
    /\ holds \in [Units -> SUBSET Things]
    /\ cell \in [Cells -> {"open", "held", "concluded"}]
    /\ claim \in [Cells -> {"none", "proposed", "review", "disputed",
                            "decision", "confirmed", "rejected"}]
    /\ author \in [Cells -> Harnesses \cup {None}]
    /\ unsure \in [Cells -> BOOLEAN]
    /\ verdict \in [Cells -> {"none", "agree", "disagree"}]
    /\ reviewer \in [Cells -> Harnesses \cup {None}]
    /\ decided \in [Cells -> BOOLEAN]
    /\ prec \subseteq Cells
    /\ changed \subseteq Cells
    /\ actor \in Units \cup {"queen", None}

R1 == \A u, v \in Units :
        (u # v /\ rec[u] = "alive" /\ rec[v] = "alive") => holds[u] \cap holds[v] = {}

R2 == \A u \in Units : Cardinality(holds[u]) <= 1

R3 == [][actor' \in Units =>
            (rec[actor'] = "alive" /\ status = "alive" /\ ugen[actor'] = gen)]_vars

R4 == spent <= Eggs

R5 == status = "achieved" =>
        \A c \in Cells : cell[c] = "concluded" /\ claim[c] \in Settled

R6 == [][\A c \in Cells :
            /\ (claim[c] = "confirmed" /\ claim'[c] # "confirmed")
                  => c \in changed
            /\ (claim[c] = "rejected" /\ claim'[c] # "rejected")
                  => c \in changed
            /\ (cell[c] = "concluded" /\ cell'[c] # "concluded")
                  => c \in changed]_vars

R15 == [][(status = "alive" /\ status' = "achieved") => changed = {}]_vars

R7 == \A c \in Cells : reviewer[c] # None => reviewer[c] # author[c]

R8 == \A c \in Cells : claim[c] = "confirmed" =>
        /\ verdict[c] # "none"
        /\ (verdict[c] = "agree" /\ ~unsure[c]) \/ decided[c]

R9 == [][status = "achieved" =>
            /\ UNCHANGED <<status, gen, spent, cell, claim, author, unsure,
                           verdict, reviewer, decided, prec>>
            /\ \A u \in Units : rec'[u] = "alive" => rec[u] = "alive"]_vars

R10 == [][prec' # prec =>
            /\ prec \subseteq prec'
            /\ actor' \in Units
            /\ Caste[actor'] = "decider"]_vars

R11 == <>[](status \in {"achieved", "dead"})

R12 ==
    /\ \A u \in Units : rec[u] # "alive" => holds[u] = {}
    /\ \A c \in Cells :
        /\ cell[c] = "held" =>
              \E u \in Units : rec[u] = "alive" /\ CellT(c) \in holds[u]
        /\ claim[c] \in {"review", "decision"} =>
              \E u \in Units : rec[u] = "alive" /\ ClaimT(c) \in holds[u]

R12live == \A u \in Units : (proc[u] = "gone" /\ holds[u] # {}) ~> (holds[u] = {})

R13goal == status # "achieved"

R13must == <>(status = "achieved")

R14goal == ~ /\ status = "achieved"
             /\ gen = 2
             /\ spent = 1
             /\ \E c \in Cells : claim[c] = "confirmed"
=============================================================================
