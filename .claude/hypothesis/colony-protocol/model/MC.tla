--------------------------------- MODULE MC ---------------------------------
EXTENDS Colony, TLC

AllUnits == {"f1", "f2", "g1", "g2", "g3", "d1"}

CasteDef == [u \in AllUnits |->
    CASE u \in {"f1", "f2"} -> "forager"
      [] u \in {"g1", "g2", "g3"} -> "guard"
      [] OTHER -> "decider"]

HarnessDef == [u \in AllUnits |-> IF u \in {"f1", "g1", "d1"} THEN "a" ELSE "b"]

CostDef == [k \in {"forager", "guard", "decider"} |-> IF k = "decider" THEN 2 ELSE 1]

SpentCap == spent <= Eggs + 2
=============================================================================
