---------------------------- MODULE SwarmRules ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Tasks, Workers, Deps, PathsOf, MaxAttempt, None

VARIABLES
    board,
    attempt,
    awaiting,
    owner,
    report,
    jobsAt,
    wstate,
    asked,
    waitFor,
    who,
    bees

States   == {"absent", "waiting", "ready", "running", "blocked", "reported", "verified", "gap"}
Terminal(t) == board[t] \in {"verified", "gap"}
Present(t)  == board[t] # "absent"
Finished    == \A t \in Tasks : board[t] \in {"absent", "verified", "gap"}
Held(t)     == board[t] \in {"running", "blocked"}

RECURSIVE UserChain(_, _)
UserChain(t, depth) ==
    \/ board[t] = "blocked" /\ awaiting[t] = "user"
    \/ /\ depth > 0
       /\ board[t] = "waiting"
       /\ \E d \in Deps[t] : UserChain(d, depth - 1)
    \/ /\ depth > 0
       /\ board[t] = "ready"
       /\ waitFor[t] # None
       /\ UserChain(waitFor[t], depth - 1)
AwaitsUser(t) == UserChain(t, Cardinality(Tasks))

Touch(t, u) == t = u \/ PathsOf[t] \cap PathsOf[u] # {}
NoneAlive(t) == \A u \in Tasks : Touch(t, u) => bees[u].alive = 0

R1 == \A t \in Tasks : board[t] = "verified" => report[t] = "ev"

BoardVars == <<board, attempt, awaiting, owner, waitFor>>
R2 == [][BoardVars' # BoardVars => who' = "lead"]_<<BoardVars, who>>

R3 == \A t, u \in Tasks :
        (t # u /\ Held(t) /\ Held(u)) => PathsOf[t] \cap PathsOf[u] = {}

R4 == \A t \in Tasks :
        /\ board[t] = "blocked" => report[t] \in {"blockedLead", "blockedUser", "envFail"}
        /\ (board[t] = "blocked" /\ report[t] = "blockedUser") => awaiting[t] = "user"
        /\ (board[t] = "blocked" /\ report[t] \in {"blockedLead", "envFail"}) => awaiting[t] = "lead"
        /\ board[t] = "reported" => report[t] \in {"ev", "noev", "none"}
R4live == \A t \in Tasks :
        (board[t] = "running" /\ owner[t] # None /\ wstate[owner[t]] = "ended")
            ~> (board[t] # "running")

R5Body(systemCanMove) == (~Finished /\ ~systemCanMove) =>
        \A t \in Tasks :
            (Present(t) /\ ~Terminal(t)) =>
                /\ AwaitsUser(t)
                /\ \A u \in Tasks :
                     (board[u] = "blocked" /\ awaiting[u] = "user") => asked[u]

R6 == <>Finished

R7 == \A t \in Tasks :
        (board[t] = "waiting" /\ \E d \in Deps[t] : board[d] = "gap") ~> (board[t] = "gap")

R8 == <>[](\A t \in Tasks : (Present(t) /\ ~Terminal(t)) => AwaitsUser(t))

R9 == \A t \in Tasks : board[t] \in {"reported", "verified"} => ~jobsAt[t]

R10 == [][report' # report => who' \in {"worker", "lead"}]_<<report, who>>

SeatFree(w) == /\ wstate[w] \in {"idle", "ended"}
               /\ \A u \in Tasks : owner[u] = w => board[u] # "running"
Startable(t) == /\ board[t] = "ready"
                /\ attempt[t] < MaxAttempt
                /\ \A u \in Tasks : Held(u) => PathsOf[t] \cap PathsOf[u] = {}
                /\ NoneAlive(t)
R12 == [][who' = "wait" => ~(\E w \in Workers, t \in Tasks : SeatFree(w) /\ Startable(t))]_<<who>>

R11 == \A t \in Tasks : attempt[t] <= MaxAttempt

R13 == /\ \A t \in Tasks : bees[t].alive <= 1
       /\ \A t, u \in Tasks :
            (t # u /\ Touch(t, u)) => ~(bees[t].alive > 0 /\ bees[u].alive > 0)

TypeOK ==
    /\ board \in [Tasks -> States]
    /\ attempt \in [Tasks -> 0..(MaxAttempt + 1)]
    /\ awaiting \in [Tasks -> {"none", "lead", "user"}]
    /\ owner \in [Tasks -> Workers \cup {None}]
    /\ report \in [Tasks -> {"none", "ev", "noev", "partial", "blockedLead", "blockedUser", "envFail"}]
    /\ jobsAt \in [Tasks -> BOOLEAN]
    /\ wstate \in [Workers -> {"idle", "working", "jobs", "leaving", "ended"}]
    /\ bees \in [Tasks -> [alive : 0..2, listed : 0..2]]
    /\ asked \in [Tasks -> BOOLEAN]
    /\ waitFor \in [Tasks -> Tasks \cup {None}]
    /\ who \in {"lead", "worker", "user", "host", "wait", "none"}
=============================================================================
