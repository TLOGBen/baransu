--------------------------------- MODULE MC ---------------------------------
EXTENDS Swarm, TLC

StateView == <<board, attempt, awaiting, owner, report, jobsAt, wstate, asked,
               waitFor, answered, resumed, blocks, envFixed, jobUsed, bees>>
WorkerSym == Permutations(Workers)

DepsDef  == [t \in {"t1", "t2", "t3"} |-> IF t = "t3" THEN {"t1"} ELSE {}]
PathsDef == [t \in {"t1", "t2", "t3"} |->
               CASE t = "t1" -> {"a"} [] t = "t2" -> {"a", "b"} [] t = "t3" -> {"b"}]
=============================================================================
