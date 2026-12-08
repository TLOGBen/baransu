---- MODULE CodexHooks ----
EXTENDS Naturals, FiniteSets

CONSTANTS LockMode,
          Order,
          GiveUpDeny,
          GiveUpOn,
          MaxKills,
          Stalls,
          WriteGuard

Items == {"i1", "i2"}
Calls == {1, 2, 3}
Events == {"pre1", "pre2", "pre3", "post1", "post2", "post3", "stop", "prompt"}
Active == {"wait", "reap", "reapdrop", "read", "out", "write", "rel"}

PreOf(c) == CASE c = 1 -> "pre1" [] c = 2 -> "pre2" [] c = 3 -> "pre3"
PostOf(c) == CASE c = 1 -> "post1" [] c = 2 -> "post2" [] c = 3 -> "post3"
CallOf(e) == CASE e \in {"pre1", "post1"} -> 1 [] e \in {"pre2", "post2"} -> 2 [] OTHER -> 3
Resp(c) == IF c = 3 THEN 2 ELSE 1
IsPre(e) == e \in {"pre1", "pre2", "pre3"}
IsPost(e) == e \in {"post1", "post2", "post3"}

VARIABLES pc, holder, file, loc, rver, outI, ans, rel, answered, kills,
          delivered, extra, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen,
          reaper, stalled, stallsUsed

lockVars == <<reaper, stalled, stallsUsed>>
vars == <<pc, holder, file, loc, rver, outI, ans, rel, answered, kills,
          delivered, extra, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen,
          reaper, stalled, stallsUsed>>

NoPend == [c \in Calls |-> {}]
Init0 == [owed |-> {"i1"}, pend |-> NoPend, hasPend |-> {}, held |-> {}, ver |-> 0]

Finished(e) == pc[e] \in {"done", "dead"}
Eff(e) == IF answered[e] # "none" THEN answered[e] ELSE IF pc[e] = "dead" THEN "allow" ELSE "pending"
CallOver(c) == Finished(PreOf(c)) /\ (Eff(PreOf(c)) = "deny" \/ Finished(PostOf(c)) \/ pc[PostOf(c)] = "idle")
StaleL(x) == pc[x] = "dead" \/ x \in stalled
Skip(e) == LockMode = "code" /\ WriteGuard /\ holder # e

CanStart(e) ==
  CASE e \in {"pre1", "pre2"} -> pc["stop"] = "idle"
    [] e = "pre3" -> pc["stop"] = "idle" /\ CallOver(1) /\ CallOver(2)
                     /\ pc["post1"] \notin Active /\ pc["post2"] \notin Active
    [] IsPost(e) -> LET c == CallOf(e) IN
                      /\ pc["stop"] = "idle" /\ Finished(PreOf(c)) /\ Eff(PreOf(c)) = "allow"
                      /\ (c \in {1, 2} => pc["pre3"] = "idle")
    [] e = "stop" -> /\ \A c \in Calls : (pc[PreOf(c)] = "idle" \/ CallOver(c))
                     /\ \A x \in Events \ {"stop", "prompt"} : pc[x] \notin Active
    [] e = "prompt" -> Finished("stop")

Init ==
  /\ pc = [e \in Events |-> "idle"]
  /\ holder = "free"
  /\ file = Init0
  /\ loc = [e \in Events |-> Init0]
  /\ rver = [e \in Events |-> 0]
  /\ outI = [e \in Events |-> {}]
  /\ ans = [e \in Events |-> "none"]
  /\ rel = [e \in Events |-> FALSE]
  /\ answered = [e \in Events |-> "none"]
  /\ kills = 0
  /\ delivered = [i \in Items |-> 0]
  /\ extra = [i \in Items |-> 0]
  /\ lostG = FALSE
  /\ generated = {"i1"}
  /\ holdOut = {}
  /\ releaseOut = {}
  /\ failDeny = FALSE
  /\ gaveUpDead = FALSE
  /\ promptOk = FALSE
  /\ promptSeen = {}
  /\ reaper = "free"
  /\ stalled = {}
  /\ stallsUsed = 0

Start(e) ==
  /\ pc[e] = "idle" /\ CanStart(e)
  /\ pc' = [pc EXCEPT ![e] = "wait"]
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Acquire(e) ==
  /\ pc[e] = "wait"
  /\ \/ LockMode = "none"
     \/ holder = "free"
     \/ LockMode = "pid" /\ holder \in Events /\ pc[holder] = "dead"
     \/ LockMode = "timeout" /\ holder \in Events /\ holder # e
  /\ holder' = IF LockMode = "none" THEN holder ELSE e
  /\ pc' = [pc EXCEPT ![e] = "read"]
  /\ UNCHANGED <<file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

ReapTake(e) ==
  /\ LockMode = "code" /\ pc[e] = "wait"
  /\ holder \in Events /\ holder # e /\ StaleL(holder)
  /\ reaper = "free"
  /\ reaper' = e
  /\ pc' = [pc EXCEPT ![e] = "reap"]
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen, stalled, stallsUsed>>

ReapDo(e) ==
  /\ pc[e] = "reap"
  /\ LET breaks == holder \in Events /\ StaleL(holder)
         declared == breaks /\ pc[holder] # "dead" /\ WriteGuard /\ Order = "outfirst" /\ pc[holder] = "write"
     IN /\ holder' = IF breaks THEN "free" ELSE holder
        /\ extra' = IF declared THEN [i \in Items |-> IF i \in outI[holder] THEN extra[i] + 1 ELSE extra[i]] ELSE extra
  /\ pc' = [pc EXCEPT ![e] = "reapdrop"]
  /\ UNCHANGED <<file, loc, rver, outI, ans, rel, answered, kills, delivered, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

ReapDrop(e) ==
  /\ pc[e] = "reapdrop"
  /\ reaper' = IF reaper = e THEN "free" ELSE reaper
  /\ pc' = [pc EXCEPT ![e] = "wait"]
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen, stalled, stallsUsed>>

ReapBreak(e) ==
  /\ LockMode = "code" /\ pc[e] = "wait"
  /\ reaper \in Events /\ pc[reaper] = "dead"
  /\ reaper' = "free"
  /\ UNCHANGED <<pc, holder, file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen, stalled, stallsUsed>>

Stall(e) ==
  /\ LockMode = "code" /\ stallsUsed < Stalls
  /\ holder = e /\ pc[e] \in {"read", "out", "write", "rel"} /\ e \notin stalled
  /\ stalled' = stalled \cup {e}
  /\ stallsUsed' = stallsUsed + 1
  /\ UNCHANGED <<pc, holder, file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, failDeny, gaveUpDead, promptOk, promptSeen, reaper>>

GiveUp(e) ==
  /\ GiveUpOn
  /\ pc[e] = "wait" /\ LockMode # "none"
  /\ holder \in Events /\ holder # e
  /\ (LockMode = "pid" => pc[holder] # "dead")
  /\ (LockMode = "code" => ~StaleL(holder))
  /\ answered' = [answered EXCEPT ![e] = IF GiveUpDeny THEN "deny" ELSE "allow"]
  /\ failDeny' = (failDeny \/ GiveUpDeny)
  /\ gaveUpDead' = (gaveUpDead \/ pc[holder] = "dead")
  /\ pc' = [pc EXCEPT ![e] = "done"]
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, kills, delivered, extra, lostG, generated,
                 holdOut, releaseOut, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Orphans(L) == UNION {L.pend[c] : c \in L.hasPend}
Read(e) ==
  /\ pc[e] = "read"
  /\ LET L == file
         c == CallOf(e)
         release == \E r \in L.held : r < Resp(c)
     IN
     /\ rver' = [rver EXCEPT ![e] = L.ver]
     /\ CASE IsPre(e) /\ release ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.pend[c] = L.owed, !.hasPend = L.hasPend \cup {c}]]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ rel' = [rel EXCEPT ![e] = TRUE]
          [] IsPre(e) ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.held = L.held \cup {Resp(c)}]]
               /\ outI' = [outI EXCEPT ![e] = L.owed]
               /\ ans' = [ans EXCEPT ![e] = "deny"]
               /\ UNCHANGED rel
          [] IsPost(e) ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.pend[c] = {}, !.hasPend = L.hasPend \ {c}]]
               /\ outI' = [outI EXCEPT ![e] = IF c \in L.hasPend THEN L.pend[c] ELSE {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED rel
          [] e = "stop" ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {"i2"}, !.pend = NoPend, !.hasPend = {}]]
               /\ outI' = [outI EXCEPT ![e] = L.owed \cup Orphans(L)]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED rel
          [] e = "prompt" ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.pend = NoPend, !.hasPend = {}]]
               /\ outI' = [outI EXCEPT ![e] = L.owed \cup Orphans(L)]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED rel
  /\ pc' = [pc EXCEPT ![e] = IF Order = "outfirst" THEN "out" ELSE "write"]
  /\ UNCHANGED <<holder, file, answered, kills, delivered, extra, lostG, generated, holdOut, releaseOut,
                 failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Out(e) ==
  /\ pc[e] = "out"
  /\ IF Skip(e)
     THEN /\ answered' = [answered EXCEPT ![e] = "allow"]
          /\ pc' = [pc EXCEPT ![e] = "rel"]
          /\ UNCHANGED <<delivered, holdOut, releaseOut, promptOk, promptSeen>>
     ELSE /\ answered' = [answered EXCEPT ![e] = ans[e]]
          /\ delivered' = [i \in Items |-> IF i \in outI[e] THEN delivered[i] + 1 ELSE delivered[i]]
          /\ holdOut' = IF IsPre(e) /\ ans[e] = "deny" THEN holdOut \cup {Resp(CallOf(e))} ELSE holdOut
          /\ releaseOut' = IF IsPre(e) /\ rel[e] THEN releaseOut \cup {Resp(CallOf(e))} ELSE releaseOut
          /\ promptOk' = (promptOk \/ e = "prompt")
          /\ promptSeen' = IF e = "prompt" THEN {i \in Items : delivered'[i] >= 1} ELSE promptSeen
          /\ pc' = [pc EXCEPT ![e] = IF Order = "outfirst" THEN "write" ELSE "rel"]
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, kills, extra, lostG, generated, failDeny, gaveUpDead>>
  /\ UNCHANGED lockVars

Write(e) ==
  /\ pc[e] = "write"
  /\ IF Skip(e)
     THEN UNCHANGED <<file, generated, lostG>>
     ELSE /\ lostG' = (lostG \/ rver[e] # file.ver)
          /\ file' = [loc[e] EXCEPT !.ver = file.ver + 1]
          /\ generated' = IF e = "stop" THEN generated \cup {"i2"} ELSE generated
  /\ pc' = [pc EXCEPT ![e] = IF Order = "outfirst" THEN "rel" ELSE "out"]
  /\ UNCHANGED <<holder, loc, rver, outI, ans, rel, answered, kills, delivered, extra, holdOut,
                 releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Release(e) ==
  /\ pc[e] = "rel"
  /\ holder' = IF holder = e THEN "free" ELSE holder
  /\ pc' = [pc EXCEPT ![e] = "done"]
  /\ UNCHANGED <<file, loc, rver, outI, ans, rel, answered, kills, delivered, extra, lostG, generated, holdOut,
                 releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Kill(e) ==
  /\ pc[e] \in Active /\ kills < MaxKills
  /\ pc' = [pc EXCEPT ![e] = "dead"]
  /\ kills' = kills + 1
  /\ extra' = IF Order = "outfirst" /\ pc[e] = "write"
              THEN [i \in Items |-> IF i \in outI[e] THEN extra[i] + 1 ELSE extra[i]]
              ELSE extra
  /\ UNCHANGED <<holder, file, loc, rver, outI, ans, rel, answered, delivered, lostG, generated, holdOut,
                 releaseOut, failDeny, gaveUpDead, promptOk, promptSeen>>
  /\ UNCHANGED lockVars

Next == \E e \in Events :
          \/ Start(e) \/ Acquire(e) \/ GiveUp(e) \/ Read(e) \/ Out(e) \/ Write(e) \/ Release(e) \/ Kill(e)
          \/ ReapTake(e) \/ ReapDo(e) \/ ReapDrop(e) \/ ReapBreak(e) \/ Stall(e)

Spec == Init /\ [][Next]_vars

AllDoneDef == Finished("prompt") /\ \A e \in Events : pc[e] \notin Active
StrandedDef == \E i \in generated :
                 /\ delivered[i] = 0
                 /\ i \notin file.owed
                 /\ ~(\E c \in file.hasPend : i \in file.pend[c])

RanDef == {Resp(c) : c \in {x \in Calls : Finished(PreOf(x)) /\ Eff(PreOf(x)) = "allow"}}

J == INSTANCE CodexRules WITH allDone <- AllDoneDef, stranded <- StrandedDef, ranG <- RanDef

C1 == J!C1
C2 == J!C2
C3 == J!C3
C4 == J!C4
C5 == J!C5
C6 == J!C6
C2Strict == \A i \in Items : delivered[i] <= 1
====
