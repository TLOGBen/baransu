---- MODULE AgyHooks ----
EXTENDS Naturals, FiniteSets

CONSTANTS PostOrder,
          MainOrder,
          TurnBy,
          SharedOutbox,
          DropNotes,
          GiveUpDeny,
          GiveUpOn,
          MaxKills,
          Stalls,
          WriteGuard,
          SubCancel,
          HoldLimit,
          LockOn,
          Reclaim,
          Part,
          ReapStall,
          Late,
          Deadline,
          EndClears,
          SubOutlives

Items == {"i1", "i2", "n1", "n2", "n3", "ns"}
Calls == {1, 2, 3}
Convs == {"m", "s"}
Pres == {"pre1", "pre2", "pre3"}
Posts == {"post1", "post2", "post3"}
Invs == {"inv1", "inv2", "inv3", "inv4", "inv5"}
Stops == {"stop1", "stop2"}
MainEv == Pres \cup Posts \cup Invs \cup Stops
SubEv == {"spre", "spost", "sinv", "sstop"}
Events == MainEv \cup SubEv
Active == {"wait", "reap", "reapdel", "reapdrop", "read", "out", "write", "rel"}

PreOf(c) == CASE c = 1 -> "pre1" [] c = 2 -> "pre2" [] c = 3 -> "pre3"
PostOf(c) == CASE c = 1 -> "post1" [] c = 2 -> "post2" [] c = 3 -> "post3"
CallOf(e) == CASE e \in {"pre1", "post1"} -> 1 [] e \in {"pre2", "post2"} -> 2 [] OTHER -> 3
Note(c) == CASE c = 1 -> "n1" [] c = 2 -> "n2" [] c = 3 -> "n3"
Resp(c) == IF c = 3 THEN 2 ELSE 1
ConvOf(e) == IF e \in SubEv THEN "s" ELSE "m"
Home(i) == IF i = "ns" THEN "s" ELSE "m"
Delivers(e) == e \in Invs \/ e = "sinv"
PutsNotes(e) == e \in Posts \/ e = "spost"
OrderOf(e) == IF PutsNotes(e) THEN PostOrder ELSE MainOrder

VARIABLES pc, holder, file, loc, rver, outI, ans, rel, mk, answered, kills,
          delivered, extra, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
          reaper, stalled, stallsUsed, userTurn,
          committed, ansNotes, missedW, missedA, wrongConv, holdsAns, holdExtra, turnMissed,
          own, lates, reapSaw

procVars == <<loc, rver, outI, ans, rel, mk>>
judgeVars == <<delivered, extra, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
               committed, ansNotes, missedW, missedA, wrongConv, holdsAns, holdExtra, turnMissed>>
lockVars == <<reaper, stalled, stallsUsed>>
auxVars == <<own, lates, reapSaw>>
vars == <<pc, holder, file, answered, kills, userTurn, procVars, judgeVars, lockVars, auxVars>>

NoPend == [c \in Calls |-> {}]
NoBox == [v \in Convs |-> {}]
ToolPart == Pres \cup Posts \cup {"inv1", "inv2"}
SubPart == {"pre3", "post3", "inv2"} \cup SubEv
TurnPart == Stops \cup {"inv3", "inv4", "inv5"}
InPart(e) == CASE Part = "tools" -> e \in ToolPart [] Part = "turns" -> e \in TurnPart [] Part = "subs" -> e \in SubPart [] OTHER -> TRUE
LastEv == IF Part \in {"tools", "subs"} THEN "inv2" ELSE "inv5"
Init0 == IF Part = "turns"
         THEN [owed |-> {}, pend |-> [c \in Calls |-> IF c = 1 THEN {"i1"} ELSE {}], hasPend |-> {1}, held |-> {}, ver |-> 0,
               outbox |-> NoBox, holds |-> 0, turn |-> 1, prompted |-> 1, spend |-> FALSE]
         ELSE [owed |-> {"i1"}, pend |-> NoPend, hasPend |-> {}, held |-> IF Part = "subs" THEN {1} ELSE {}, ver |-> 0,
          outbox |-> NoBox, holds |-> 0, turn |-> 1, prompted |-> 1, spend |-> FALSE]

Finished(e) == pc[e] \in {"done", "dead"}
Eff(e) == IF answered[e] # "none" THEN answered[e] ELSE IF pc[e] = "dead" THEN "allow" ELSE "pending"
CallOver(c) == Finished(PreOf(c)) /\ (Eff(PreOf(c)) = "deny" \/ Finished(PostOf(c)) \/ pc[PostOf(c)] = "idle")
StaleL(x) == pc[x] = "dead" \/ x \in stalled
Skip(e) == LockOn /\ WriteGuard /\ holder # e
SkipW(e) == LockOn /\ WriteGuard /\ (IF ReapStall THEN ~own[e] ELSE holder # e)

CanStart(e) ==
  CASE e \in {"pre1", "pre2"} -> pc["inv1"] = "idle"
    [] e \in {"post1", "post2"} -> /\ Finished(PreOf(CallOf(e))) /\ Eff(PreOf(CallOf(e))) = "allow"
                                   /\ pc["inv1"] = "idle"
    [] e = "inv1" -> /\ CallOver(1) /\ CallOver(2)
                     /\ pc["post1"] \notin Active /\ pc["post2"] \notin Active
    [] e = "pre3" -> (Part = "subs" \/ Finished("inv1")) /\ pc["inv2"] = "idle"
    [] e = "post3" -> Finished("pre3") /\ Eff("pre3") = "allow" /\ pc["inv2"] = "idle"
    [] e = "inv2" -> /\ (Part = "subs" \/ Finished("inv1")) /\ (pc["pre3"] = "idle" \/ CallOver(3))
                     /\ pc["post3"] \notin Active
    [] e = "stop1" -> /\ (Part = "turns" \/ Finished("inv2"))
                      /\ (SubOutlives \/ pc["spre"] = "idle" \/ Finished("sstop"))
    [] e = "inv3" -> Finished("stop1") /\ Eff("stop1") = "hold"
    [] e = "stop2" -> Finished("inv3")
    [] e = "inv4" -> Finished("stop1") /\ (Eff("stop1") # "hold" \/ Finished("stop2"))
    [] e = "inv5" -> Finished("inv4")
    [] e = "spre" -> SubOutlives \/ pc["stop1"] = "idle"
    [] e = "spost" -> Finished("spre") /\ Eff("spre") = "allow" /\ pc["sinv"] = "idle"
    [] e = "sinv" -> /\ ~SubCancel /\ Finished("spre")
                     /\ (Finished("spost") \/ pc["spost"] = "idle") /\ pc["spost"] \notin Active
    [] e = "sstop" -> /\ Finished("spre") /\ (SubCancel \/ Finished("sinv"))
                      /\ pc["spost"] \notin Active /\ pc["sinv"] \notin Active

Init ==
  /\ pc = [e \in Events |-> "idle"]
  /\ holder = "free"
  /\ file = Init0
  /\ loc = [e \in Events |-> Init0]
  /\ rver = [e \in Events |-> 0]
  /\ outI = [e \in Events |-> {}]
  /\ ans = [e \in Events |-> "none"]
  /\ rel = [e \in Events |-> FALSE]
  /\ mk = [e \in Events |-> {}]
  /\ answered = [e \in Events |-> "none"]
  /\ kills = 0
  /\ userTurn = 1
  /\ delivered = [i \in Items |-> 0]
  /\ extra = [i \in Items |-> 0]
  /\ lostG = FALSE
  /\ generated = {"i1"}
  /\ holdOut = {}
  /\ releaseOut = {}
  /\ failDeny = FALSE
  /\ gaveUpDead = FALSE
  /\ promptOk = FALSE
  /\ reaper = "free"
  /\ stalled = {}
  /\ stallsUsed = 0
  /\ committed = {}
  /\ ansNotes = {}
  /\ missedW = {}
  /\ missedA = {}
  /\ wrongConv = FALSE
  /\ holdsAns = 0
  /\ holdExtra = 0
  /\ turnMissed = FALSE
  /\ own = [e \in Events |-> TRUE]
  /\ lates = 0
  /\ reapSaw = [e \in Events |-> "none"]

Start(e) ==
  /\ pc[e] = "idle" /\ InPart(e) /\ CanStart(e)
  /\ pc' = [pc EXCEPT ![e] = "wait"]
  /\ userTurn' = IF e = "inv4" THEN 2 ELSE userTurn
  /\ UNCHANGED <<holder, file, answered, kills, procVars, judgeVars, lockVars, auxVars>>

Acquire(e) ==
  /\ pc[e] = "wait"
  /\ (~LockOn \/ holder = "free")
  /\ holder' = IF LockOn THEN e ELSE holder
  /\ pc' = [pc EXCEPT ![e] = "read"]
  /\ UNCHANGED <<file, answered, kills, userTurn, procVars, judgeVars, lockVars, auxVars>>

ReapTake(e) ==
  /\ LockOn /\ Reclaim /\ pc[e] = "wait"
  /\ holder \in Events /\ holder # e /\ StaleL(holder)
  /\ reaper = "free"
  /\ reaper' = e
  /\ pc' = [pc EXCEPT ![e] = "reap"]
  /\ UNCHANGED <<holder, file, answered, kills, userTurn, procVars, judgeVars, stalled, stallsUsed, auxVars>>

LostAnswer(x) == OrderOf(x) = "outfirst" /\ pc[x] = "write"

ReapDo(e) ==
  /\ ~ReapStall /\ pc[e] = "reap"
  /\ LET breaks == holder \in Events /\ StaleL(holder)
         declared == breaks /\ pc[holder] # "dead" /\ WriteGuard /\ LostAnswer(holder)
     IN /\ holder' = IF breaks THEN "free" ELSE holder
        /\ extra' = IF declared THEN [i \in Items |-> IF i \in outI[holder] THEN extra[i] + 1 ELSE extra[i]] ELSE extra
        /\ holdExtra' = IF declared /\ holder \in Stops /\ ans[holder] = "hold" THEN holdExtra + 1 ELSE holdExtra
  /\ pc' = [pc EXCEPT ![e] = "reapdrop"]
  /\ UNCHANGED <<file, answered, kills, userTurn, procVars, lockVars, auxVars,
                 delivered, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
                 committed, ansNotes, missedW, missedA, wrongConv, holdsAns, turnMissed>>

ReapDrop(e) ==
  /\ pc[e] = "reapdrop"
  /\ reaper' = IF reaper = e THEN "free" ELSE reaper
  /\ pc' = [pc EXCEPT ![e] = "wait"]
  /\ UNCHANGED <<holder, file, answered, kills, userTurn, procVars, judgeVars, stalled, stallsUsed, auxVars>>

ReapBreak(e) ==
  /\ LockOn /\ Reclaim /\ pc[e] = "wait"
  /\ reaper \in Events /\ (pc[reaper] = "dead" \/ (ReapStall /\ pc[reaper] = "reapdel"))
  /\ reaper' = "free"
  /\ UNCHANGED <<pc, holder, file, answered, kills, userTurn, procVars, judgeVars, stalled, stallsUsed, auxVars>>

Stall(e) ==
  /\ LockOn /\ stallsUsed < Stalls
  /\ holder = e /\ pc[e] \in {"read", "out", "write", "rel"} /\ e \notin stalled
  /\ stalled' = stalled \cup {e}
  /\ stallsUsed' = stallsUsed + 1
  /\ UNCHANGED <<pc, holder, file, answered, kills, userTurn, procVars, judgeVars, reaper, auxVars>>

GiveUp(e) ==
  /\ GiveUpOn
  /\ pc[e] = "wait" /\ LockOn
  /\ holder \in Events /\ holder # e
  /\ (Reclaim => ~StaleL(holder))
  /\ answered' = [answered EXCEPT ![e] = IF GiveUpDeny THEN "deny" ELSE "allow"]
  /\ failDeny' = (failDeny \/ GiveUpDeny)
  /\ gaveUpDead' = (gaveUpDead \/ pc[holder] = "dead")
  /\ pc' = [pc EXCEPT ![e] = "done"]
  /\ UNCHANGED <<holder, file, kills, userTurn, procVars, lockVars, auxVars,
                 delivered, extra, lostG, generated, holdOut, releaseOut, promptOk,
                 committed, ansNotes, missedW, missedA, wrongConv, holdsAns, holdExtra, turnMissed>>

Orphans(L) == UNION {L.pend[c] : c \in L.hasPend}
Turned(e, L) ==
  IF e \in MainEv /\ userTurn > L.turn /\ (TurnBy = "invnum" => e = "inv4")
  THEN [L EXCEPT !.turn = userTurn, !.holds = 0, !.held = {}]
  ELSE IF TurnBy = "cont" /\ e = "inv3" THEN [L EXCEPT !.holds = 0] ELSE L
Box(e, L) == IF SharedOutbox THEN L.outbox["m"] \cup L.outbox["s"] ELSE L.outbox[ConvOf(e)]
Emptied(e, L) == IF SharedOutbox THEN NoBox ELSE [L.outbox EXCEPT ![ConvOf(e)] = {}]
Kept(add) == IF DropNotes THEN {} ELSE add
SubGone(L) == IF EndClears THEN [L EXCEPT !.outbox["s"] = {}, !.spend = FALSE] ELSE L

Read(e) ==
  /\ pc[e] = "read"
  /\ LET L == Turned(e, file)
         c == CallOf(e)
         release == \E r \in L.held : r < Resp(c)
         has == c \in L.hasPend
         add == IF has THEN L.pend[c] \cup {Note(c)} ELSE {}
         prompting == L.turn # L.prompted /\ (TurnBy = "invnum" => e = "inv4")
         things == L.owed \cup Orphans(L)
         hold == L.holds < HoldLimit
         sadd == IF L.spend THEN {"ns"} ELSE {}
     IN
     /\ rver' = [rver EXCEPT ![e] = file.ver]
     /\ CASE e \in Pres /\ release ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.pend[c] = L.owed, !.hasPend = L.hasPend \cup {c}]]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ rel' = [rel EXCEPT ![e] = TRUE]
               /\ UNCHANGED mk
          [] e \in Pres /\ ~release ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.held = L.held \cup {Resp(c)}]]
               /\ outI' = [outI EXCEPT ![e] = L.owed]
               /\ ans' = [ans EXCEPT ![e] = "deny"]
               /\ UNCHANGED <<rel, mk>>
          [] e \in Posts ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.pend[c] = {}, !.hasPend = L.hasPend \ {c},
                                                    !.outbox["m"] = L.outbox["m"] \cup Kept(add)]]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ mk' = [mk EXCEPT ![e] = IF has THEN {Note(c)} ELSE {}]
               /\ UNCHANGED rel
          [] e \in Invs /\ prompting ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.owed = {}, !.pend = NoPend, !.hasPend = {},
                                                    !.prompted = L.turn, !.outbox = Emptied(e, L)]]
               /\ outI' = [outI EXCEPT ![e] = things \cup Box(e, L)]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ rel' = [rel EXCEPT ![e] = TRUE]
               /\ UNCHANGED mk
          [] e \in Invs /\ ~prompting ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.outbox = Emptied(e, L)]]
               /\ outI' = [outI EXCEPT ![e] = Box(e, L)]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED <<rel, mk>>
          [] e \in Stops /\ hold ->
               /\ loc' = [loc EXCEPT ![e] = SubGone([L EXCEPT !.owed = {}, !.pend = NoPend, !.hasPend = {}, !.holds = L.holds + 1])]
               /\ outI' = [outI EXCEPT ![e] = things]
               /\ ans' = [ans EXCEPT ![e] = "hold"]
               /\ UNCHANGED <<rel, mk>>
          [] e \in Stops /\ ~hold ->
               /\ loc' = [loc EXCEPT ![e] = SubGone([L EXCEPT !.owed = things \cup {"i2"}, !.pend = NoPend, !.hasPend = {}])]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED <<rel, mk>>
          [] e = "spre" ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.spend = TRUE]]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED <<rel, mk>>
          [] e = "spost" ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.spend = FALSE, !.outbox["s"] = L.outbox["s"] \cup Kept(sadd)]]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ mk' = [mk EXCEPT ![e] = sadd]
               /\ UNCHANGED rel
          [] e = "sinv" ->
               /\ loc' = [loc EXCEPT ![e] = [L EXCEPT !.outbox = Emptied(e, L)]]
               /\ outI' = [outI EXCEPT ![e] = Box(e, L)]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED <<rel, mk>>
          [] e = "sstop" ->
               /\ loc' = [loc EXCEPT ![e] = SubGone(L)]
               /\ outI' = [outI EXCEPT ![e] = {}]
               /\ ans' = [ans EXCEPT ![e] = "allow"]
               /\ UNCHANGED <<rel, mk>>
  /\ pc' = [pc EXCEPT ![e] = IF OrderOf(e) = "outfirst" THEN "out" ELSE "write"]
  /\ own' = [own EXCEPT ![e] = holder = e]
  /\ UNCHANGED <<holder, file, answered, kills, userTurn, judgeVars, lockVars, lates, reapSaw>>

Out(e) ==
  /\ pc[e] = "out"
  /\ IF Skip(e)
     THEN /\ answered' = [answered EXCEPT ![e] = "allow"]
          /\ pc' = [pc EXCEPT ![e] = "rel"]
          /\ UNCHANGED <<delivered, holdOut, releaseOut, promptOk, ansNotes, missedW, missedA, wrongConv, holdsAns>>
     ELSE /\ answered' = [answered EXCEPT ![e] = ans[e]]
          /\ delivered' = [i \in Items |-> IF i \in outI[e] THEN delivered[i] + 1 ELSE delivered[i]]
          /\ holdOut' = IF e \in Pres /\ ans[e] = "deny" THEN holdOut \cup {Resp(CallOf(e))} ELSE holdOut
          /\ releaseOut' = IF e \in Pres /\ rel[e] THEN releaseOut \cup {Resp(CallOf(e))} ELSE releaseOut
          /\ promptOk' = (promptOk \/ (e \in Invs /\ rel[e]))
          /\ ansNotes' = IF PutsNotes(e) THEN ansNotes \cup mk[e] ELSE ansNotes
          /\ missedW' = IF Delivers(e)
                        THEN missedW \cup {n \in committed : Home(n) = ConvOf(e) /\ delivered'[n] = 0}
                        ELSE missedW
          /\ missedA' = IF Delivers(e)
                        THEN missedA \cup {n \in ansNotes : Home(n) = ConvOf(e) /\ delivered'[n] = 0}
                        ELSE missedA
          /\ wrongConv' = (wrongConv \/ \E i \in outI[e] : Home(i) # ConvOf(e))
          /\ holdsAns' = IF e \in Stops /\ ans[e] = "hold" THEN holdsAns + 1 ELSE holdsAns
          /\ pc' = [pc EXCEPT ![e] = IF OrderOf(e) = "outfirst" THEN "write" ELSE "rel"]
  /\ own' = [own EXCEPT ![e] = holder = e]
  /\ UNCHANGED <<holder, file, kills, userTurn, procVars, lockVars, lates, reapSaw,
                 extra, lostG, generated, failDeny, gaveUpDead, committed, holdExtra, turnMissed>>

Write(e) ==
  /\ pc[e] = "write"
  /\ IF SkipW(e)
     THEN UNCHANGED <<file, generated, lostG, committed, turnMissed>>
     ELSE /\ lostG' = (lostG \/ rver[e] # file.ver)
          /\ file' = [loc[e] EXCEPT !.ver = file.ver + 1]
          /\ generated' = IF e \in Stops /\ ans[e] = "allow" THEN generated \cup {"i2"} ELSE generated
          /\ committed' = committed \cup mk[e]
          /\ turnMissed' = (turnMissed \/ (e \in {"inv4", "inv5"} /\ (loc[e].turn # 2 \/ loc[e].prompted # 2)))
  /\ pc' = [pc EXCEPT ![e] = IF OrderOf(e) = "outfirst" THEN "rel" ELSE "out"]
  /\ UNCHANGED <<holder, answered, kills, userTurn, procVars, lockVars, auxVars,
                 delivered, extra, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
                 ansNotes, missedW, missedA, wrongConv, holdsAns, holdExtra>>

Release(e) ==
  /\ pc[e] = "rel"
  /\ holder' = IF holder = e THEN "free" ELSE holder
  /\ pc' = [pc EXCEPT ![e] = "done"]
  /\ UNCHANGED <<file, answered, kills, userTurn, procVars, judgeVars, lockVars, auxVars>>

Kill(e) ==
  /\ pc[e] \in Active /\ kills < MaxKills
  /\ pc' = [pc EXCEPT ![e] = "dead"]
  /\ kills' = kills + 1
  /\ extra' = IF LostAnswer(e)
              THEN [i \in Items |-> IF i \in outI[e] THEN extra[i] + 1 ELSE extra[i]]
              ELSE extra
  /\ holdExtra' = IF LostAnswer(e) /\ e \in Stops /\ ans[e] = "hold" THEN holdExtra + 1 ELSE holdExtra
  /\ UNCHANGED <<holder, file, answered, userTurn, procVars, lockVars, auxVars,
                 delivered, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
                 committed, ansNotes, missedW, missedA, wrongConv, holdsAns, turnMissed>>

ReapCheck(e) ==
  /\ ReapStall /\ pc[e] = "reap"
  /\ reapSaw' = [reapSaw EXCEPT ![e] = IF holder \in Events /\ StaleL(holder) THEN holder ELSE "none"]
  /\ pc' = [pc EXCEPT ![e] = "reapdel"]
  /\ UNCHANGED <<holder, file, answered, kills, userTurn, procVars, judgeVars, lockVars, own, lates>>

ReapDel(e) ==
  /\ pc[e] = "reapdel"
  /\ LET breaks == reapSaw[e] # "none"
         declared == breaks /\ holder \in Events /\ pc[holder] # "dead" /\ WriteGuard /\ LostAnswer(holder)
     IN /\ holder' = IF breaks THEN "free" ELSE holder
        /\ extra' = IF declared THEN [i \in Items |-> IF i \in outI[holder] THEN extra[i] + 1 ELSE extra[i]] ELSE extra
        /\ holdExtra' = IF declared /\ holder \in Stops /\ ans[holder] = "hold" THEN holdExtra + 1 ELSE holdExtra
  /\ pc' = [pc EXCEPT ![e] = "reapdrop"]
  /\ UNCHANGED <<file, answered, kills, userTurn, procVars, lockVars, auxVars,
                 delivered, lostG, generated, holdOut, releaseOut, failDeny, gaveUpDead, promptOk,
                 committed, ansNotes, missedW, missedA, wrongConv, holdsAns, turnMissed>>

LateOut(e) ==
  /\ lates < Late /\ pc[e] = "out"
  /\ lates' = lates + 1
  /\ answered' = [answered EXCEPT ![e] = "allow"]
  /\ own' = [own EXCEPT ![e] = holder = e]
  /\ pc' = [pc EXCEPT ![e] = IF ~Deadline /\ OrderOf(e) = "outfirst" THEN "write" ELSE "rel"]
  /\ UNCHANGED <<holder, file, kills, userTurn, procVars, judgeVars, lockVars, reapSaw>>

Next == \E e \in Events :
          \/ Start(e) \/ Acquire(e) \/ GiveUp(e) \/ Read(e) \/ Out(e) \/ Write(e) \/ Release(e) \/ Kill(e)
          \/ ReapTake(e) \/ ReapDo(e) \/ ReapDrop(e) \/ ReapBreak(e) \/ Stall(e)
          \/ ReapCheck(e) \/ ReapDel(e) \/ LateOut(e)

Spec == Init /\ [][Next]_vars

AllDoneDef == Finished(LastEv) /\ \A e \in Events : pc[e] \notin Active
StrandedDef == \E i \in generated :
                 /\ delivered[i] = 0
                 /\ i \notin file.owed
                 /\ i \notin file.outbox["m"]
                 /\ ~(\E c \in file.hasPend : i \in file.pend[c])

RanDef == {Resp(c) : c \in {x \in Calls : Finished(PreOf(x)) /\ Eff(PreOf(x)) = "allow"}}

SubLeftDef == pc["sstop"] = "done" /\ (file.outbox["s"] # {} \/ file.spend)

J == INSTANCE AgyRules WITH allDone <- AllDoneDef, stranded <- StrandedDef, ranG <- RanDef, subLeft <- SubLeftDef

A1 == J!A1
A2 == J!A2
A2Strict == J!A2Strict
A3 == J!A3
A4 == J!A4
A5 == J!A5
A6 == J!A6
O1w == J!O1w
O1a == J!O1a
O2 == J!O2
T1 == J!T1
T1Strict == J!T1Strict
T2 == J!T2
E1 == J!E1
====
