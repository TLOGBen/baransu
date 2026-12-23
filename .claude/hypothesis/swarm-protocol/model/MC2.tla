--------------------------------- MODULE MC2 --------------------------------
EXTENDS Swarm, TLC

StateView == <<board, attempt, awaiting, owner, report, jobsAt, wstate, asked,
               waitFor, answered, resumed, blocks, envFixed, jobUsed, bees>>
AllSym == Permutations(Workers) \cup Permutations(Tasks)

DepsDef  == [t \in Tasks |-> {}]
PathsDef == [t \in Tasks |-> {t}]
=============================================================================
